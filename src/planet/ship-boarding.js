/* Copyright (c) JOSIDIA. Parchar source attribution. */
import { Vector3 } from "three";
import { PLAYER_RADIUS } from "./spec";
import { HATCH_Z, RAMP_FOOT_Z, BAY_END_Z, HATCH_FLOOR, shipGroundY } from "./ship-hatch";

// Find a ground route around the hull rather than sending the avatar through it.
export function routeToRamp(start, footprint, scale = 1) {
  const margin = 0.43 / scale, step = 0.5 / scale;
  const goal = { x: 0, z: RAMP_FOOT_Z };
  const blocked = (p) => footprint.some((r) =>
    Math.abs(p.x - r.x) < r.halfX + margin && Math.abs(p.z - r.z) < r.halfZ + margin);
  function clear(a, b) {
    return !footprint.some((r) => {
      let lo = 0, hi = 1;
      for (const [axis, center, half] of [["x", r.x, r.halfX], ["z", r.z, r.halfZ]]) {
        const d = b[axis] - a[axis], min = center - half - margin, max = center + half + margin;
        if (Math.abs(d) < 1e-8) { if (a[axis] < min || a[axis] > max) return false; }
        else {
          const u = (min - a[axis]) / d, v = (max - a[axis]) / d;
          lo = Math.max(lo, Math.min(u, v)); hi = Math.min(hi, Math.max(u, v));
          if (lo > hi) return false;
        }
      }
      return true;
    });
  }
  if (clear(start, goal)) return [start, goal];
  const key = (x, z) => x + ":" + z;
  const open = [{ ...start, id: "start", cost: 0, score: 0, parent: null }];
  const best = new Map([["start", 0]]);
  const limit = Math.max(12 / scale, Math.abs(start.x) + 2, Math.abs(start.z) + 2);
  while (open.length) {
    open.sort((a, b) => b.score - a.score);
    const node = open.pop();
    if (clear(node, goal)) {
      const route = [goal];
      for (let p = node; p; p = p.parent) route.push({ x: p.x, z: p.z });
      return route.reverse();
    }
    const ix = Math.round(node.x / step), iz = Math.round(node.z / step);
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      if (!dx && !dz) continue;
      const x = (ix + dx) * step, z = (iz + dz) * step, id = key(ix + dx, iz + dz);
      const next = { x, z }, cost = node.cost + Math.hypot(x - node.x, z - node.z);
      if (Math.abs(x) > limit || Math.abs(z) > limit || blocked(next) || !clear(node, next) ||
        cost >= (best.get(id) ?? Infinity)) continue;
      best.set(id, cost);
      open.push({ ...next, id, cost, score: cost + Math.hypot(x - goal.x, z - goal.z), parent: node });
    }
  }
  return null;
}

export function boardingPath(ship, position, footprint, scale = 1, exiting = false) {
  ship.updateMatrixWorld(true);
  const local = ship.worldToLocal(position.clone());
  const ground = exiting ? [{ x: 0, z: RAMP_FOOT_Z }] :
    routeToRamp({ x: local.x, z: local.z }, footprint, scale);
  if (!ground) return null;
  const sampled = [ground[0]];
  for (let i = 1; i < ground.length; i++) {
    const a = ground[i - 1], b = ground[i];
    const count = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) * scale / 0.6));
    for (let j = 1; j <= count; j++) {
      const t = j / count;
      sampled.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
    }
  }
  const points = sampled.map(({ x, z }) => {
    const p = ship.localToWorld(new Vector3(x, shipGroundY(x, z, scale), z));
    return { point: p, normal: p.clone().normalize() };
  });
  const up = new Vector3(0, 1, 0).transformDirection(ship.matrixWorld);
  for (const z of [HATCH_Z, BAY_END_Z]) {
    const p = ship.localToWorld(new Vector3(0, HATCH_FLOOR + 0.07, z));
    points.push({ point: p, normal: up.clone() });
  }
  if (exiting) points.reverse();
  const lengths = [0];
  for (let i = 1; i < points.length; i++)
    lengths.push(lengths[i - 1] + points[i].point.distanceTo(points[i - 1].point));
  return { points, lengths, length: lengths.at(-1) };
}

export function sampleBoardingPath(path, progress) {
  const d = Math.max(0, Math.min(1, progress)) * path.length;
  let i = 1;
  while (i < path.lengths.length - 1 && path.lengths[i] < d) i++;
  const a = path.points[i - 1], b = path.points[i];
  const t = (d - path.lengths[i - 1]) / Math.max(1e-6, path.lengths[i] - path.lengths[i - 1]);
  const normal = a.normal.clone().lerp(b.normal, t).normalize();
  const position = a.point.clone().lerp(b.point, t).addScaledVector(normal, PLAYER_RADIUS + 0.08);
  const forward = b.point.clone().sub(a.point).projectOnPlane(normal).normalize();
  return { position, normal, forward, speed: 2.8 };
}
