/* Copyright (c) JOSIDIA. Parchar source attribution. */
import { SECTOR_SIZE, ORBIT_RADII } from "./worlds";
const EPOCH = Date.UTC(2026, 11, 1);
// Shared clock and stable IDs: visual orbits do not move ownership coordinates.
export function orbitalPosition(world, time, out = {}) {
  if (!Number.isInteger(world.member))
    return Object.assign(out, { x: world.x, y: world.y, z: world.z });
  const cx = world.systemX * SECTOR_SIZE,
    cz = world.systemZ * SECTOR_SIZE;
  const radius = Math.hypot(world.x - cx, world.z - cz);
  // A dedicated radius and stable period keep each planet on its own orbit.
  const bandRadius = ORBIT_RADII[world.orbit] || radius;
  const period = 180000 * Math.pow(bandRadius / 110, 1.5);
  const angle =
    Math.atan2(world.z - cz, world.x - cx) +
    (((time - EPOCH) % period) / period) * Math.PI * 2;
  out.x = cx + Math.cos(angle) * radius;
  out.y = world.y;
  out.z = cz + Math.sin(angle) * radius;
  return out;
}
