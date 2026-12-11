/* Copyright (c) JOSIDA. Parchar source attribution. */
import * as THREE from "three";
import { SECTOR_SIZE } from "./worlds";
import { assignJourneyLanes, pointOnJourney } from "./travel-path";

const LIMIT = 33,
  SEGMENTS = 56,
  RIBBON_SIDES = 5,
  RIBBON_VERTICES = (SEGMENTS + 1) * RIBBON_SIDES,
  RIBBON_INDICES = SEGMENTS * (RIBBON_SIDES - 1) * 6;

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
    new THREE.SphereGeometry(1, 14, 10),
    new THREE.MeshBasicMaterial({ color: "#ffffff", toneMapped: false }),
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
      toneMapped: false,
    }),
    LIMIT,
  );

  const positions = new Float32Array(LIMIT * RIBBON_VERTICES * 3),
    colors = new Float32Array(LIMIT * RIBBON_VERTICES * 3),
    indices = new Uint16Array(LIMIT * RIBBON_INDICES),
    positionAttribute = new THREE.BufferAttribute(positions, 3),
    colorAttribute = new THREE.BufferAttribute(colors, 3);
  positionAttribute.setUsage(THREE.DynamicDrawUsage);
  colorAttribute.setUsage(THREE.DynamicDrawUsage);
  let indexOffset = 0;
  for (let comet = 0; comet < LIMIT; comet++) {
    const base = comet * RIBBON_VERTICES;
    for (let segment = 0; segment < SEGMENTS; segment++) {
      for (let side = 0; side < RIBBON_SIDES - 1; side++) {
        const a = base + segment * RIBBON_SIDES + side,
          b = a + RIBBON_SIDES;
        indices[indexOffset++] = a;
        indices[indexOffset++] = b;
        indices[indexOffset++] = a + 1;
        indices[indexOffset++] = a + 1;
        indices[indexOffset++] = b;
        indices[indexOffset++] = b + 1;
      }
    }
  }
  const ribbonGeometry = new THREE.BufferGeometry();
  ribbonGeometry.setAttribute("position", positionAttribute);
  ribbonGeometry.setAttribute("color", colorAttribute);
  ribbonGeometry.setIndex(new THREE.BufferAttribute(indices, 1));
  ribbonGeometry.setDrawRange(0, 0);
  const ribbon = new THREE.Mesh(
    ribbonGeometry,
    new THREE.MeshBasicMaterial({
      color: "#ffffff",
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false,
    }),
  );
  ribbon.name = "parchar-comet-ribbon";
  ribbon.frustumCulled = false;
  ribbon.renderOrder = 2;
  scene.add(ribbon);

  const temp = new THREE.Object3D(),
    pos = new THREE.Vector3(),
    direction = new THREE.Vector3(),
    towardCamera = new THREE.Vector3(),
    right = new THREE.Vector3(),
    scratch = {},
    samples = Array.from({ length: SEGMENTS + 1 }, () => new THREE.Vector3()),
    palette = ["#89e9ff", "#ffd795", "#b9aaff", "#9cf1c4"],
    tint = new THREE.Color(),
    ribbonTint = new THREE.Color(),
    centerTint = new THREE.Color(),
    whiteCore = new THREE.Color("#fff5df"),
    fireTint = new THREE.Color("#ff681c"),
    lateral = [-1, -0.34, 0, 0.34, 1],
    edgePower = [0.015, 0.62, 1, 0.62, 0.015];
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
      const ownJourney = items.some(
        (journey) =>
          journey.id === ownId && now >= journey.started && now < journey.ends,
      );
      const remoteLimit = LIMIT - Number(ownJourney);
      let count = 0,
        remoteCount = 0,
        ribbonCount = 0;

      for (const journey of items) {
        if (now < journey.started || now >= journey.ends) continue;
        const progress =
            (now - journey.started) / (journey.ends - journey.started),
          own = journey.id === ownId;
        if (!own && remoteCount >= remoteLimit) continue;
        local(journey, progress, sx, sz, pos);
        if (!own && pos.distanceToSquared(camera.position) > 2800 * 2800)
          continue;

        const hash = own
          ? 0
          : [...journey.id].reduce((h, c) => h + c.charCodeAt(0), 0);
        tint.set(own ? "#fff2d1" : palette[hash % palette.length]);
        const fade = Math.max(
          0,
          Math.min(1, progress / 0.025, (1 - progress) / 0.07),
        );
        tint.multiplyScalar(fade);
        const radius = own ? 5.4 : 2.8;
        temp.position.copy(pos);
        temp.quaternion.identity();
        temp.scale.setScalar(radius);
        temp.updateMatrix();
        core.setMatrixAt(count, temp.matrix);
        core.setColorAt(count, tint);
        temp.quaternion.copy(camera.quaternion);
        temp.scale.setScalar(radius * 9.5);
        temp.updateMatrix();
        glow.setMatrixAt(count, temp.matrix);
        glow.setColorAt(count, tint);
        count++;
        if (!own) remoteCount++;

        const span = own ? 0.28 : 0.2,
          vertexBase = ribbonCount * RIBBON_VERTICES,
          colorTint = ribbonTint.copy(fireTint).lerp(tint, 0.16);
        for (let i = 0; i <= SEGMENTS; i++) {
          local(
            journey,
            Math.max(0, progress - (span * i) / SEGMENTS),
            sx,
            sz,
            samples[i],
          );
        }

        for (let i = 0; i <= SEGMENTS; i++) {
          const point = samples[i],
            previous = samples[Math.max(0, i - 1)],
            next = samples[Math.min(SEGMENTS, i + 1)],
            age = i / SEGMENTS,
            width = radius * 1.25 * Math.pow(1 - age, 1.45) + 0.002;
          direction.copy(previous).sub(next);
          if (direction.lengthSq() < 1e-8) direction.set(0, 1, 0);
          else direction.normalize();
          towardCamera.copy(camera.position).sub(point).normalize();
          right.crossVectors(direction, towardCamera);
          if (right.lengthSq() < 1e-6)
            right.crossVectors(direction, camera.up);
          right.normalize();
          centerTint.copy(whiteCore).lerp(colorTint, Math.min(1, age * 1.1));
          const tailFade = Math.pow(1 - age, 1.45) * fade;
          for (let side = 0; side < RIBBON_SIDES; side++) {
            const vertex = vertexBase + i * RIBBON_SIDES + side,
              offset = vertex * 3;
            positions[offset] = point.x + right.x * width * lateral[side];
            positions[offset + 1] = point.y + right.y * width * lateral[side];
            positions[offset + 2] = point.z + right.z * width * lateral[side];
            const shade = edgePower[side] * tailFade,
              color = side === 2 ? centerTint : colorTint;
            colors[offset] = color.r * shade;
            colors[offset + 1] = color.g * shade;
            colors[offset + 2] = color.b * shade;
          }
        }
        ribbonCount++;
      }

      for (const [mesh, n] of [
        [core, count],
        [glow, count],
      ]) {
        mesh.count = n;
        mesh.visible = n > 0;
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
      ribbonGeometry.setDrawRange(0, ribbonCount * RIBBON_INDICES);
      ribbon.visible = ribbonCount > 0;
      positionAttribute.needsUpdate = true;
      colorAttribute.needsUpdate = true;
      return count;
    },
  };
}
