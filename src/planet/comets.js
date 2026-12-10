import * as THREE from "three";
import { SECTOR_SIZE } from "./worlds";
import { assignJourneyLanes, pointOnJourney } from "./travel-path";
import { createTravelShip } from "./ship-model.js";
const LIMIT = 33,
  SEGMENTS = 18;

function createFlameTexture() {
  const width = 128,
    height = 256,
    data = new Uint8Array(width * height * 4),
    hot = [255, 248, 207],
    gold = [255, 178, 44],
    orange = [255, 91, 18],
    red = [210, 27, 7],
    smooth = (a, b, x) => {
      const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1);
      return t * t * (3 - 2 * t);
    };
  for (let y = 0; y < height; y++) {
    const t = 1 - y / (height - 1),
      flicker = Math.sin(y * 0.19) * 0.035 + Math.sin(y * 0.071 + 1.3) * 0.025,
      halfWidth = (0.045 + 0.43 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.78)), 0.62))
        * Math.pow(1 - t, 0.46) * (1 + flicker),
      center = Math.sin(t * 5.2) * t * 0.11 + Math.sin(y * 0.11) * 0.018,
      along = t < 0.27
        ? hot.map((value, i) => value + (gold[i] - value) * (t / 0.27))
        : t < 0.68
          ? gold.map((value, i) => value + (orange[i] - value) * ((t - 0.27) / 0.41))
          : orange.map((value, i) => value + (red[i] - value) * ((t - 0.68) / 0.32));
    for (let x = 0; x < width; x++) {
      const u = (x / (width - 1) - 0.5) * 2,
        edge = 1 - smooth(0.55, 1, Math.abs(u - center) / Math.max(0.002, halfWidth)),
        core = 1 - smooth(0.12, 0.62, Math.abs(u - center) / Math.max(0.002, halfWidth)),
        alpha = edge * (1 - smooth(0.86, 1, t)) * (0.85 - 0.3 * t),
        index = (y * width + x) * 4;
      for (let channel = 0; channel < 3; channel++)
        data[index + channel] = Math.round(
          along[channel] * (1 - core * 0.7) + hot[channel] * core * 0.7,
        );
      data[index + 3] = Math.round(alpha * 255);
    }
  }
  const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

export function createComets(scene, halo) {
  const pool = (geometry, material, count) => {
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.count = 0;
    mesh.visible = false;
    scene.add(mesh);
    return mesh;
  };
  const core = pool(
    new THREE.SphereGeometry(1, 8, 6),
    new THREE.MeshBasicMaterial({ color: "#ffffff" }),
    LIMIT,
  );
  const glow = pool(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({
      color: "#ffffff",
      map: halo,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
    LIMIT,
  );
  const trail = pool(
    new THREE.CylinderGeometry(1, 0.82, 1, 6, 1, true),
    new THREE.MeshBasicMaterial({
      color: "#ffffff",
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
    LIMIT * SEGMENTS,
  );
  const ship = createTravelShip(),
    flameTexture = createFlameTexture();
  ship.scale.setScalar(5.5);
  ship.visible = false;
  scene.add(ship);
  const craftSprite = ship.getObjectByName("spacecraft-reference-sprite");
  if (craftSprite) craftSprite.renderOrder = 5;
  const flame = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: flameTexture,
      color: "#ffffff",
      transparent: true,
      opacity: 0.92,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    }),
  );
  flame.name = "comet-fire-tail";
  flame.scale.set(15.5, 24, 1);
  flame.visible = false;
  flame.frustumCulled = false;
  flame.renderOrder = 4;
  scene.add(flame);
  const flameCore = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: flameTexture,
      color: "#ffe8a2",
      transparent: true,
      opacity: 0.94,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    }),
  );
  flameCore.name = "comet-fire-core";
  flameCore.scale.set(7.4, 16, 1);
  flameCore.visible = false;
  flameCore.frustumCulled = false;
  flameCore.renderOrder = 4.5;
  scene.add(flameCore);
  const temp = new THREE.Object3D(),
    pos = new THREE.Vector3(),
    older = new THREE.Vector3(),
    newer = new THREE.Vector3(),
    direction = new THREE.Vector3(),
    up = new THREE.Vector3(0, 1, 0),
    shipForward = new THREE.Vector3(),
    shipRight = new THREE.Vector3(),
    shipUp = new THREE.Vector3(),
    shipBasis = new THREE.Matrix4(),
    shipOlder = new THREE.Vector3(),
    shipNewer = new THREE.Vector3(),
    cameraRight = new THREE.Vector3(),
    cameraUp = new THREE.Vector3(),
    tailDirection = new THREE.Vector3(),
    screenTravel = new THREE.Vector2(),
    scratch = {};
  const palette = ["#89e9ff", "#ffd795", "#b9aaff", "#9cf1c4"],
    tint = new THREE.Color(),
    trailTint = new THREE.Color(),
    whiteCore = new THREE.Color("#fff2d1");
  const local = (journey, p, sx, sz, out) => {
    pointOnJourney(
      journey.from,
      journey.to,
      p,
      scratch,
      orbitTime,
      true,
      journeyLanes.get(journey.id),
    );
    return out.set(
      scratch.x - sx * SECTOR_SIZE,
      scratch.y,
      scratch.z - sz * SECTOR_SIZE,
    );
  };
  let orbitTime = null,
    laneSource = null,
    journeyLanes = new Map();
  return {
    update(items, now, sx, sz, camera, ownId, sharedTime = null) {
      orbitTime = sharedTime;
      if (items !== laneSource) {
        laneSource = items;
        journeyLanes = assignJourneyLanes(items);
      }
      ship.visible = false;
      flame.visible = false;
      flameCore.visible = false;
      const ownJourney = items.some(
        (journey) =>
          journey.id === ownId && now >= journey.started && now < journey.ends,
      );
      const remoteLimit = LIMIT - Number(ownJourney);
      let count = 0,
        tails = 0;
      for (const journey of items) {
        if (now < journey.started || now >= journey.ends)
          continue;
        const progress =
            (now - journey.started) / (journey.ends - journey.started),
          own = journey.id === ownId;
        if (!own && count >= remoteLimit) continue;
        local(journey, progress, sx, sz, pos);
        if (own) {
          local(journey, Math.max(0, progress - 0.003), sx, sz, shipOlder);
          local(journey, Math.min(1, progress + 0.003), sx, sz, shipNewer);
          shipForward.copy(shipNewer).sub(shipOlder).normalize();
          shipUp.set(0, 1, 0);
          if (Math.abs(shipForward.dot(shipUp)) > 0.94)
            shipUp.set(1, 0, 0);
          shipRight.crossVectors(shipUp, shipForward).normalize();
          shipUp.crossVectors(shipForward, shipRight).normalize();
          shipBasis.makeBasis(
            shipRight,
            shipUp,
            shipForward,
          );
          ship.position.copy(pos).addScaledVector(shipUp, 0.72);
          ship.quaternion.setFromRotationMatrix(shipBasis);
          ship.userData.setEnginePower(0.7 + Math.sin(now * 0.025) * 0.18);
          ship.visible = true;
          cameraRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
          cameraUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
          screenTravel.set(
            shipForward.dot(cameraRight),
            shipForward.dot(cameraUp),
          );
          if (screenTravel.lengthSq() < 0.0025) screenTravel.set(0, 1);
          screenTravel.normalize();
          tailDirection
            .copy(cameraRight)
            .multiplyScalar(-screenTravel.x)
            .addScaledVector(cameraUp, -screenTravel.y)
            .normalize();
          const pulse = 0.94 + Math.sin(now * 0.055) * 0.055,
            tailLength = 24 * pulse,
            tailAngle = Math.atan2(tailDirection.y, tailDirection.x),
            craftRadius = (craftSprite?.scale.x || 3.9) * ship.scale.x * 0.5,
            coreLength = tailLength * 0.66;
          flame.position
            .copy(ship.position)
            .addScaledVector(tailDirection, craftRadius - 5.5 + tailLength * 0.5);
          const flicker = Math.sin(now * 0.037) * 0.045;
          flame.scale.set(15.5 * pulse, tailLength, 1);
          flame.material.rotation = tailAngle + Math.PI / 2 + flicker;
          flame.material.opacity = 0.9 + pulse * 0.08;
          flame.visible = true;
          flameCore.position
            .copy(ship.position)
            .addScaledVector(tailDirection, craftRadius - 5.5 + coreLength * 0.5);
          flameCore.scale.set(7.4 * pulse, coreLength, 1);
          flameCore.material.rotation = flame.material.rotation;
          flameCore.material.opacity = 0.9 + pulse * 0.08;
          flameCore.visible = true;
        }
        if (!own && pos.distanceToSquared(camera.position) > 2800 * 2800)
          continue;
        const hash = own ? 0 : [...journey.id].reduce((h, c) => h + c.charCodeAt(0), 0);
        tint.set(own ? "#fff2d1" : palette[hash % palette.length]);
        const fade = Math.min(1, progress / 0.025, (1 - progress) / 0.07);
        tint.multiplyScalar(Math.max(0, fade));
        const radius = own ? 7.2 : 3.2;
        if (!own) {
          temp.position.copy(pos);
          temp.quaternion.identity();
          temp.scale.setScalar(radius);
          temp.updateMatrix();
          core.setMatrixAt(count, temp.matrix);
          core.setColorAt(count, tint);
          temp.quaternion.copy(camera.quaternion);
          temp.scale.setScalar(radius * 8);
          temp.updateMatrix();
          glow.setMatrixAt(count, temp.matrix);
          glow.setColorAt(count, tint);
          count++;
        }
        const distance = Math.hypot(
          journey.to.x - journey.from.x,
          journey.to.z - journey.from.z,
        );
        const span = own
          ? Math.min(0.32, 260 / Math.max(1, distance))
          : Math.min(0.22, 130 / Math.max(1, distance));
        local(journey, progress, sx, sz, newer);
        if (!own) {
          for (let i = 0; i < SEGMENTS; i++) {
            local(
              journey,
              Math.max(0, progress - (span * (i + 1)) / SEGMENTS),
              sx,
              sz,
              older,
            );
            direction.copy(newer).sub(older);
            const length = direction.length();
            if (length > 0.001) {
              temp.position.copy(newer).add(older).multiplyScalar(0.5);
              temp.quaternion.setFromUnitVectors(
                up,
                direction.multiplyScalar(1 / length),
              );
              const age = i / SEGMENTS,
                width = radius * Math.pow(1 - age, 1.2) * 0.72;
              temp.scale.set(width, length, width);
              temp.updateMatrix();
              trail.setMatrixAt(tails, temp.matrix);
              trailTint.copy(tint).lerp(whiteCore, age * 0.12);
              trail.setColorAt(tails, trailTint.multiplyScalar(1 - age * 0.72));
              tails++;
            }
            newer.copy(older);
          }
        }
      }
      for (const [mesh, n] of [
        [core, count],
        [glow, count],
        [trail, tails],
      ]) {
        mesh.count = n;
        mesh.visible = n > 0;
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
      return count + Number(ownJourney);
    },
    dispose() {
      flameTexture.dispose();
    },
  };
}
