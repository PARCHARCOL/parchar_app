/* Copyright (c) JOSIDIA. Parchar source attribution. */
import { Box3, Vector3 } from "three";
import { RADIUS } from "./spec";

// Rasterize solid mesh bounds in ship-local space, then merge adjacent cells.
// The result is a conservative footprint, including the wings and nose.
export function shipFootprint(ship, cell = 0.65) {
  ship.updateMatrixWorld(true);
  const bounds = new Box3(), rows = new Map();
  ship.traverse((part) => {
    if (!part.isMesh || !part.geometry?.attributes.position) return;
    if (!part.geometry.boundingBox) part.geometry.computeBoundingBox();
    bounds.copy(part.geometry.boundingBox).applyMatrix4(part.matrixWorld);
    if (bounds.isEmpty()) return;
    for (let z = Math.floor(bounds.min.z / cell); z < Math.ceil(bounds.max.z / cell); z++) {
      if (!rows.has(z)) rows.set(z, new Set());
      for (let x = Math.floor(bounds.min.x / cell); x < Math.ceil(bounds.max.x / cell); x++)
        rows.get(z).add(x);
    }
  });
  const rectangles = [], active = new Map();
  for (const [z, cells] of [...rows].sort((a, b) => a[0] - b[0])) {
    const xs = [...cells].sort((a, b) => a - b);
    for (let i = 0; i < xs.length;) {
      const first = xs[i];
      let end = first + 1;
      while (++i < xs.length && xs[i] === end) end++;
      const key = `${first}:${end}`, previous = active.get(key);
      if (previous && previous.endZ === z) previous.endZ++;
      else {
        const rectangle = { startX: first, endX: end, startZ: z, endZ: z + 1 };
        rectangles.push(rectangle);
        active.set(key, rectangle);
      }
    }
  }
  return rectangles.map(({ startX, endX, startZ, endZ }) => ({
    x: (startX + endX) * cell / 2,
    z: (startZ + endZ) * cell / 2,
    halfX: (endX - startX) * cell / 2,
    halfZ: (endZ - startZ) * cell / 2,
  }));
}

export function distanceToShip(position, normal, forward, footprint, scale = 1) {
  const delta = position.clone().addScaledVector(normal, -RADIUS);
  if (!footprint?.length || position.dot(normal) <= 0) return delta.length();
  const right = new Vector3().crossVectors(normal, forward).normalize();
  const x = delta.dot(right) / scale, z = delta.dot(forward) / scale;
  let distance = Infinity;
  for (const rect of footprint) {
    const dx = Math.max(0, Math.abs(x - rect.x) - rect.halfX);
    const dz = Math.max(0, Math.abs(z - rect.z) - rect.halfZ);
    distance = Math.min(distance, Math.hypot(dx, dz) * scale);
  }
  return distance;
}
