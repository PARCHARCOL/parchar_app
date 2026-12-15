/* Copyright (c) JOSIDIA. Parchar source attribution. */
import * as THREE from "three";
import { SECTOR_SIZE } from "./worlds";
import { assignJourneyLanes, pointOnJourney } from "./travel-path";

// Rendering stays fixed per viewer, regardless of how many trips are active.
export const MAX_VISIBLE_COMETS = 24;
const LIMIT = MAX_VISIBLE_COMETS,
  DUST_PER_COMET = 10,
  SEGMENTS = 56,
  // Fixed world-space caps keep tails short on long interstellar routes.
  LOCAL_TAIL_LENGTH = 90,
  REMOTE_TAIL_LENGTH = 55,
  RIBBON_SIDES = 9,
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
  const dustPositions = new Float32Array(LIMIT * DUST_PER_COMET * 3),
    dustColors = new Float32Array(LIMIT * DUST_PER_COMET * 3),
    dustGeometry = new THREE.BufferGeometry(),
    dustPositionAttribute = new THREE.BufferAttribute(dustPositions, 3),
    dustColorAttribute = new THREE.BufferAttribute(dustColors, 3);
  dustPositionAttribute.setUsage(THREE.DynamicDrawUsage);
  dustColorAttribute.setUsage(THREE.DynamicDrawUsage);
  dustGeometry.setAttribute("position", dustPositionAttribute);
  dustGeometry.setAttribute("color", dustColorAttribute);
  dustGeometry.setDrawRange(0, 0);
  const dust = new THREE.Points(
    dustGeometry,
    new THREE.PointsMaterial({
      color: "#ffffff",
      map: halo,
      vertexColors: true,
      transparent: true,
      opacity: 0.82,
      size: 4,
      sizeAttenuation: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    }),
  );
  dust.name = "parchar-comet-dust";
  dust.frustumCulled = false;
  dust.renderOrder = 3;
  scene.add(dust);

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
      opacity: 0.82,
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

  const noise = (seed) => {
      const value = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
      return value - Math.floor(value);
    },
    stableHash = (value) => {
      let hash = 2166136261;
      for (const char of String(value)) {
        hash ^= char.charCodeAt(0);
        hash = Math.imul(hash, 16777619);
      }
      return hash >>> 0;
    },
    temp = new THREE.Object3D(),
    pos = new THREE.Vector3(),
    routeStart = new THREE.Vector3(),
    previousPos = new THREE.Vector3(),
    direction = new THREE.Vector3(),
    towardCamera = new THREE.Vector3(),
    right = new THREE.Vector3(),
    dustPosition = new THREE.Vector3(),
    dustNear = new THREE.Vector3(),
    dustFar = new THREE.Vector3(),
    dustRight = new THREE.Vector3(),
    dustUp = new THREE.Vector3(),
    dustShade = new THREE.Color(),
    scratch = {},
    samples = Array.from({ length: SEGMENTS + 1 }, () => new THREE.Vector3()),
    pathSamples = Array.from({ length: 5 }, () => new THREE.Vector3()),
    palette = ["#89e9ff", "#ffd795", "#b9aaff", "#9cf1c4"],
    tint = new THREE.Color(),
    ribbonTint = new THREE.Color(),
    centerTint = new THREE.Color(),
    whiteCore = new THREE.Color("#fff5df"),
    fireTint = new THREE.Color("#ff8734"),
    dustPalette = ["#fff0cf", "#ffd28e", "#ff9a58", "#e96c47"].map(
      (color) => new THREE.Color(color),
    ),
    lateral = [-1, -0.72, -0.45, -0.2, 0, 0.2, 0.45, 0.72, 1],
    edgePower = [0.008, 0.035, 0.12, 0.42, 0.9, 0.42, 0.12, 0.035, 0.008];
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
    journeyLanes = new Map(),
    ranked = [], rankAt = -Infinity, rankSource = null, rankZone = "";
  return {
    update(items, now, sx, sz, camera, ownId, sharedTime = null, placeShip = null) {
      orbitTime = sharedTime;
      if (items !== laneSource) {
        laneSource = items;
        journeyLanes = assignJourneyLanes(items);
      }
      const zone = `${sx}:${sz}:${ownId}`;
      if (rankSource !== items || rankZone !== zone || now - rankAt > 350) {
        rankSource = items;
        rankZone = zone;
        rankAt = now;
        ranked = [];
        for (const journey of items) {
          if (now < journey.started || now >= journey.ends) continue;
          local(journey, (now - journey.started) / (journey.ends - journey.started), sx, sz, pos);
          const distance = pos.distanceToSquared(camera.position), own = journey.id === ownId;
          if (own || distance <= 2800 * 2800) ranked.push({ journey, distance, own });
        }
        ranked.sort((a, b) => Number(b.own) - Number(a.own) || a.distance - b.distance ||
          String(a.journey.id).localeCompare(String(b.journey.id)));
      }
      let count = 0,
        ribbonCount = 0,
        dustCount = 0;

      for (const { journey } of ranked) {
        if (count >= LIMIT) break;
        if (now < journey.started || now >= journey.ends) continue;
        const progress =
            (now - journey.started) / (journey.ends - journey.started),
          own = journey.id === ownId;
        local(journey, progress, sx, sz, pos);
        if (!own && pos.distanceToSquared(camera.position) > 2800 * 2800)
          continue;

        local(journey, 0, sx, sz, routeStart);
        local(journey, Math.max(0, progress - 0.003), sx, sz, previousPos);

        const hash = stableHash(journey.id);
        tint.set(own ? "#fff2d1" : palette[hash % palette.length]);
        const fade = Math.max(
          0,
          Math.min(1, progress / 0.025, (1 - progress) / 0.07),
        );
        tint.multiplyScalar(fade);
        const radius = own ? 6.8 : 2.8;
        const shipVisible = placeShip?.(count, pos, previousPos) || false;
        temp.position.copy(pos);
        temp.quaternion.identity();
        temp.scale.setScalar(shipVisible ? 0 : radius);
        temp.updateMatrix();
        core.setMatrixAt(count, temp.matrix);
        core.setColorAt(count, tint);
        temp.quaternion.copy(camera.quaternion);
        temp.scale.setScalar(shipVisible ? 0 : radius * 9.5);
        temp.updateMatrix();
        glow.setMatrixAt(count, temp.matrix);
        glow.setColorAt(count, tint);
        count++;

        // The visible ship has four nozzle-aligned plumes. Do not overlay a
        // second, detached ribbon behind it; keep ribbons for distant heads.
        if (shipVisible) continue;
        // Only the nearest heads get trails. Other travelers remain visible
        // without accumulating overlapping ribbons across a busy sector.
        if (!own && ribbonCount >= 8) continue;

        const plumeRadius = radius;
        const tailLength = Math.min(
            own ? LOCAL_TAIL_LENGTH : REMOTE_TAIL_LENGTH,
            pos.distanceTo(routeStart),
          ),
          vertexBase = ribbonCount * RIBBON_VERTICES,
          colorTint = ribbonTint.copy(fireTint).lerp(tint, 0.06);
        // Sample only the recent part of the curved route. Nothing remains
        // attached to the departure planet or persists after the journey.
        const step = pos.distanceTo(previousPos);
        const span = step > 1e-6
          ? Math.min(progress, tailLength * Math.min(progress, 0.003) / step)
          : 0;
        for (let i = 0; i < pathSamples.length; i++) {
          local(journey, Math.max(0, progress - span * i / 4), sx, sz, pathSamples[i]);
        }
        const actualLength = pathSamples[0].distanceTo(pathSamples[4]);
        const lengthScale = actualLength > tailLength ? tailLength / actualLength : 1;
        for (let i = 0; i <= SEGMENTS; i++) {
          const t = (i / SEGMENTS) * 4;
          const segment = Math.min(3, Math.floor(t));
          samples[i].copy(pathSamples[segment])
            .lerp(pathSamples[segment + 1], t - segment)
            .sub(pos).multiplyScalar(lengthScale).add(pos);
        }
        for (let i = 0; i <= SEGMENTS; i++) {
          const point = samples[i],
            previous = samples[Math.max(0, i - 1)],
            next = samples[Math.min(SEGMENTS, i + 1)],
            age = i / SEGMENTS,
            flare = (1 - Math.exp(-age * 18)) * Math.pow(1 - age, 1.15),
            width =
              plumeRadius * (0.035 + 2.8 * flare) +
              0.002,
            turbulence =
              (Math.sin(age * 13 + hash * 0.00001 + now * 0.0025) * 0.3 +
                Math.sin(age * 27 + hash * 0.00003 - now * 0.0018) * 0.11) *
              plumeRadius *
              Math.pow(age, 0.72);
          direction.copy(previous).sub(next);
          if (direction.lengthSq() < 1e-8) direction.set(0, 1, 0);
          else direction.normalize();
          towardCamera.copy(camera.position).sub(point).normalize();
          right.crossVectors(direction, towardCamera);
          if (right.lengthSq() < 1e-6)
            right.crossVectors(direction, camera.up);
          right.normalize();
          centerTint
            .copy(colorTint)
            .lerp(whiteCore, Math.max(0, 1 - age / 0.12));
          const tailFade = Math.pow(1 - age, 0.56) * fade;
          for (let side = 0; side < RIBBON_SIDES; side++) {
            const vertex = vertexBase + i * RIBBON_SIDES + side,
              offset = vertex * 3,
              edgeFlutter =
                1 +
                Math.sin(age * 31 + hash * 0.00002 + side * 1.7) *
                  0.14 *
                  Math.sin(Math.PI * age);
            positions[offset] =
              point.x +
              right.x * (width * lateral[side] * edgeFlutter + turbulence);
            positions[offset + 1] =
              point.y +
              right.y * (width * lateral[side] * edgeFlutter + turbulence);
            positions[offset + 2] =
              point.z +
              right.z * (width * lateral[side] * edgeFlutter + turbulence);
            const shade = edgePower[side] * tailFade,
              color = side === 4 ? centerTint : colorTint;
            colors[offset] = color.r * shade;
            colors[offset + 1] = color.g * shade;
            colors[offset + 2] = color.b * shade;
          }
        }

        for (let particle = 0; particle < DUST_PER_COMET; particle++) {
          const age = (particle + 0.5) / DUST_PER_COMET,
            particleSeed = hash + particle * 19.19,
            angle = noise(particleSeed) * Math.PI * 2,
            spread =
              plumeRadius *
              (0.07 + age * 0.48) *
              (0.35 + noise(particleSeed + 4.7) * 0.7);
          const sampleIndex = Math.round(age * SEGMENTS);
          dustPosition.copy(samples[sampleIndex]);
          dustNear.copy(samples[Math.max(0, sampleIndex - 1)]);
          dustFar.copy(samples[Math.min(SEGMENTS, sampleIndex + 1)]);
          direction.copy(dustNear).sub(dustFar).normalize();
          towardCamera.copy(camera.position).sub(dustPosition).normalize();
          dustRight.crossVectors(direction, towardCamera);
          if (dustRight.lengthSq() < 1e-6)
            dustRight.crossVectors(direction, camera.up);
          dustRight.normalize();
          dustUp.crossVectors(dustRight, direction).normalize();
          dustPosition
            .addScaledVector(dustRight, Math.cos(angle) * spread)
            .addScaledVector(dustUp, Math.sin(angle) * spread * 0.72);
          temp.position.copy(dustPosition);
          temp.quaternion.copy(camera.quaternion);
          const dustOffset = dustCount * 3;
          dustShade
            .copy(dustPalette[Math.floor(noise(particleSeed + 2.1) * dustPalette.length)])
            .lerp(tint, 0.12)
            .multiplyScalar(fade * (1 - age * 0.42));
          dustPositions[dustOffset] = dustPosition.x;
          dustPositions[dustOffset + 1] = dustPosition.y;
          dustPositions[dustOffset + 2] = dustPosition.z;
          dustColors[dustOffset] = dustShade.r;
          dustColors[dustOffset + 1] = dustShade.g;
          dustColors[dustOffset + 2] = dustShade.b;
          dustCount++;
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
      dustGeometry.setDrawRange(0, dustCount);
      dust.visible = dustCount > 0;
      dustPositionAttribute.needsUpdate = true;
      dustColorAttribute.needsUpdate = true;
      ribbonGeometry.setDrawRange(0, ribbonCount * RIBBON_INDICES);
      ribbon.visible = ribbonCount > 0;
      positionAttribute.needsUpdate = true;
      colorAttribute.needsUpdate = true;
      return count;
    },
  };
}
