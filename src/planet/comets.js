import * as THREE from "three";
import { SECTOR_SIZE } from "./worlds";
import { assignJourneyLanes, pointOnJourney } from "./travel-path";
import { createTravelShip } from "./ship-model.js";
const LIMIT = 33,
  SEGMENTS = 18;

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
  const ship = createTravelShip();
  ship.scale.setScalar(5.5);
  ship.visible = false;
  scene.add(ship);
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
      journey.lane || journeyLanes.get(journey.id),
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
      const ownJourney = items.some(
        (journey) =>
          journey.id === ownId && now >= journey.started && now < journey.ends,
      );
      if (!ownJourney) ship.userData.setEnginePower(0);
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
  };
}
