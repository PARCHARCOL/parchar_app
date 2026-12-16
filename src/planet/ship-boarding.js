/* Copyright (c) JOSIDIA. Parchar source attribution. */
import { Vector3 } from "three";
import { PLAYER_RADIUS, RADIUS } from "./spec";
import { HATCH_Z, RAMP_FOOT_Z, BAY_END_Z, HATCH_FLOOR, shipGroundY } from "./ship-hatch";

export function boardingFrame(elapsed, duration) {
  const openMs = 1600, closeMs = 1500;
  const clamp = v => Math.max(0, Math.min(1, v));
  const smooth = v => v * v * v * (v * (v * 6 - 15) + 10);
  const travel = clamp((elapsed - openMs) / duration);
  const opening = clamp(elapsed / openMs);
  const closing = clamp((elapsed - openMs - duration) / closeMs);
  // Integrate a smooth acceleration curve, retaining steady speed in the middle.
  const edge = 0.12;
  const integral = u => u * u * u - 0.5 * u * u * u * u;
  const distance = travel < edge ? edge * integral(travel / edge)
    : travel > 1 - edge ? 1 - edge - edge * integral((1 - travel) / edge)
    : travel - edge / 2;
  return { progress: distance / (1 - edge), hatch: smooth(opening) * (1 - smooth(closing)), done: closing >= 1 };
}

// Find a ground route around the hull rather than sending the avatar through it.
export function routeToRamp(start, footprint, scale = 1) {
  const margin = 0.43 / scale, step = 0.5 / scale;
  const goal = { x: 0, z: RAMP_FOOT_Z };
  const blocked = (p) => footprint.some((r) =>
    Math.abs(p.x - r.x) < r.halfX + margin && Math.abs(p.z - r.z) < r.halfZ + margin);
  const contains = (r, p) => Math.abs(p.x - r.x) < r.halfX + margin &&
    Math.abs(p.z - r.z) < r.halfZ + margin;
  function clear(a, b) {
    return !footprint.some((r) => {
      // Physics can leave the player just inside the conservative hull bounds.
      // Permit the first segment to leave those bounds, not cross other solids.
      if (a === start && contains(r, start) && !contains(r, b)) return false;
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
  if (blocked(start)) {
    const parent = open[0];
    for (const radius of [step, step * 2, step * 4, step * 8, step * 16]) {
      for (let i = 0; i < 16; i++) {
        const angle = i * Math.PI / 8;
        const next = { x: start.x + Math.cos(angle) * radius, z: start.z + Math.sin(angle) * radius };
        if (blocked(next) || !clear(start, next)) continue;
        const id = key(Math.round(next.x / step), Math.round(next.z / step));
        const score = radius + Math.hypot(next.x - goal.x, next.z - goal.z);
        open.push({ ...next, id, cost: radius, score, parent });
        best.set(id, radius);
      }
    }
  }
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

// Long approaches follow great-circle arcs. A small visibility graph routes
// around trees, buildings and the ship before the local hull route takes over.
function sphericalRoute(start, goal, caps) {
  const angle = (a, b) => Math.acos(Math.max(-1, Math.min(1, a.dot(b))));
  function clear(a, b) {
    const axis = new Vector3().crossVectors(a, b);
    if (axis.lengthSq() < 1e-12) return angle(a, b) < 1e-5;
    axis.normalize();
    for (const cap of caps) {
      let closest = Math.max(a.dot(cap.normal), b.dot(cap.normal));
      const p = cap.normal.clone().addScaledVector(axis, -cap.normal.dot(axis));
      if (p.lengthSq() > 1e-12) {
        p.normalize();
        if (new Vector3().crossVectors(a, p).dot(axis) >= -1e-8 &&
            new Vector3().crossVectors(p, b).dot(axis) >= -1e-8) {
          closest = Math.max(closest, p.dot(cap.normal));
        }
      }
      if (closest > Math.cos(cap.angle) + 1e-8) return false;
    }
    return true;
  }
  if (clear(start, goal)) return [start, goal];
  const nodes = [start, goal];
  for (const cap of caps) {
    const tangent = new Vector3(1, 0, 0).projectOnPlane(cap.normal);
    if (tangent.lengthSq() < 0.01) tangent.set(0, 0, 1).projectOnPlane(cap.normal);
    tangent.normalize();
    const radius = cap.angle * 1.2 + 0.015;
    for (let i = 0; i < 12; i++) {
      const side = tangent.clone().applyAxisAngle(cap.normal, i * Math.PI / 6);
      nodes.push(cap.normal.clone().multiplyScalar(Math.cos(radius)).addScaledVector(side, Math.sin(radius)));
    }
  }
  const costs = new Array(nodes.length).fill(Infinity), parents = new Array(nodes.length).fill(-1);
  const visited = new Set();
  costs[0] = 0;
  while (visited.size < nodes.length) {
    let current = -1, best = Infinity;
    for (let i = 0; i < nodes.length; i++) {
      const score = costs[i] + angle(nodes[i], goal);
      if (!visited.has(i) && score < best) { best = score; current = i; }
    }
    if (current < 0) return null;
    if (current === 1) {
      const route = [];
      for (let i = current; i >= 0; i = parents[i]) route.push(nodes[i]);
      return route.reverse();
    }
    visited.add(current);
    for (let i = 0; i < nodes.length; i++) {
      if (visited.has(i)) continue;
      const cost = costs[current] + angle(nodes[current], nodes[i]);
      if (cost < costs[i] && clear(nodes[current], nodes[i])) {
        costs[i] = cost;
        parents[i] = current;
      }
    }
  }
  return null;
}

function groundApproach(ship, position, footprint, scale, obstacles) {
  const local = ship.worldToLocal(position.clone());
  const shipNormal = ship.getWorldPosition(new Vector3()).normalize();
  const start = position.clone().normalize();
  const circles = obstacles.map(o => ({
    normal: new Vector3(...o.normal).normalize(),
    radius: o.radius || Math.hypot(o.half?.[0] || 0, o.half?.[2] || 0),
  }));
  const nearby = circles.filter(c => c.normal.dot(shipNormal) > 0.5).map(c => {
    const p = ship.worldToLocal(c.normal.clone().multiplyScalar(RADIUS));
    return { x: p.x, z: p.z, halfX: c.radius / scale, halfZ: c.radius / scale };
  });
  function localNormals(route) {
    const normals = [];
    for (let i = 0; i < route.length; i++) {
      const a = route[Math.max(0, i - 1)], b = route[i];
      const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) * scale / 0.5));
      for (let j = 1; j <= steps; j++) {
        const t = j / steps, x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
        normals.push(ship.localToWorld(new Vector3(x, shipGroundY(x, z, scale), z)).normalize());
      }
    }
    return normals;
  }
  if (start.dot(shipNormal) > 0.72) {
    const route = routeToRamp({ x: local.x, z: local.z }, [...footprint, ...nearby], scale);
    if (route) {
      const normals = localNormals(route);
      normals[0] = start;
      return normals;
    }
  }
  const hullRadius = Math.max(0, ...footprint.map(r =>
    Math.hypot(Math.abs(r.x) + r.halfX, Math.abs(r.z) + r.halfZ))) * scale + 0.6;
  const caps = circles.map(c => ({
    normal: c.normal, angle: 2 * Math.asin(Math.min(0.99, (c.radius + 0.7) / (2 * RADIUS))),
  }));
  caps.push({ normal: shipNormal, angle: Math.asin(Math.min(0.98, hullRadius / RADIUS)) });
  // The short ramp can lie inside the conservative hull circle. Route to a
  // point outside that circle first, then follow the precise local footprint.
  const stagingZ = -Math.max(-RAMP_FOOT_Z, hullRadius / scale + 1);
  const staging = ship.localToWorld(new Vector3(0, shipGroundY(0, stagingZ, scale), stagingZ)).normalize();
  const finalRoute = routeToRamp({ x: 0, z: stagingZ }, [...footprint, ...nearby], scale);
  if (!finalRoute) return null;
  const route = sphericalRoute(start, staging, caps);
  if (!route) return null;
  const normals = [start];
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1], b = route[i], theta = a.angleTo(b);
    const steps = Math.max(1, Math.ceil(theta * RADIUS / 0.5));
    for (let j = 1; j <= steps; j++) {
      const t = j / steps;
      const p = a.clone().multiplyScalar(Math.sin((1 - t) * theta))
        .addScaledVector(b, Math.sin(t * theta)).normalize();
      normals.push(p);
    }
  }
  return [...normals, ...localNormals(finalRoute).slice(1)];
}

export function boardingPath(ship, position, footprint, scale = 1, exiting = false, obstacles = []) {
  ship.updateMatrixWorld(true);
  const goal = ship.localToWorld(new Vector3(0, shipGroundY(0, RAMP_FOOT_Z, scale), RAMP_FOOT_Z)).normalize();
  const ground = exiting ? [goal] : groundApproach(ship, position, footprint, scale, obstacles);
  if (!ground) return null;
  const points = ground.map(normal => ({ point: normal.clone().multiplyScalar(RADIUS), normal: normal.clone() }));
  const footY = shipGroundY(0, RAMP_FOOT_Z, scale) + 0.03;
  const up = new Vector3(0, 1, 0).transformDirection(ship.matrixWorld);
  const rampSteps = Math.max(2, Math.ceil(Math.abs(RAMP_FOOT_Z - HATCH_Z) * scale / 0.45));
  for (let i = 1; i <= rampSteps; i++) {
    const t = i / rampSteps;
    const z = RAMP_FOOT_Z + (HATCH_Z - RAMP_FOOT_Z) * t;
    const y = footY + (HATCH_FLOOR - footY) * t;
    const p = ship.localToWorld(new Vector3(0, y, z));
    points.push({ point: p, normal: up.clone() });
  }
  const threshold = ship.localToWorld(new Vector3(0, HATCH_FLOOR, HATCH_Z + 0.28));
  points.push({ point: threshold, normal: up.clone(), boundary: true });
  const inside = ship.localToWorld(new Vector3(0, HATCH_FLOOR, BAY_END_Z));
  points.push({ point: inside, normal: up });
  if (exiting) points.reverse();
  const lengths = [0];
  for (let i = 1; i < points.length; i++)
    lengths.push(lengths[i - 1] + points[i].point.distanceTo(points[i - 1].point));
  const boundary = lengths[points.findIndex(p => p.boundary)];
  return { points, lengths, length: lengths.at(-1), boundary, exiting };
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
  return { position, normal, forward, speed: 2.8,
    inside: path.exiting ? d <= path.boundary : d >= path.boundary };
}
