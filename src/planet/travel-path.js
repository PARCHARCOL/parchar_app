import { worldFromId } from "./worlds";
import { orbitalPosition } from "./orbits";
import rules from "../../lib/planet-travel-rules";
export function pointOnJourney(
  from,
  to,
  progress,
  out = {},
  orbitTime = null,
  scenic = false,
) {
  const fromRadius = from.radius || 18,
    toRadius = to.radius || 18;
  if (orbitTime != null || scenic) {
    from = orbitalPosition(from, orbitTime ?? Date.now(), {});
    to = orbitalPosition(to, orbitTime ?? Date.now(), {});
  }
  if (scenic) {
    const dx = to.x - from.x,
      dz = to.z - from.z,
      length = Math.hypot(dx, dz) || 1;
    from = {
      ...from,
      x: from.x + (dx / length) * (fromRadius + 12),
      z: from.z + (dz / length) * (fromRadius + 12),
      y: from.y + 12,
    };
    to = {
      ...to,
      x: to.x - (dx / length) * (toRadius + 16),
      z: to.z - (dz / length) * (toRadius + 16),
      y: to.y + 12,
    };
    progress = rules.travelEase(progress);
  }
  const p = Math.max(0, Math.min(1, progress));
  if (p === 0 || p === 1) {
    const endpoint = p === 0 ? from : to;
    out.x = endpoint.x;
    out.y = endpoint.y;
    out.z = endpoint.z;
    return out;
  }
  const distance = Math.hypot(to.x - from.x, to.z - from.z);
  out.x = from.x + (to.x - from.x) * p;
  out.z = from.z + (to.z - from.z) * p;
  out.y =
    from.y +
    (to.y - from.y) * p +
    Math.sin(Math.PI * p) * Math.min(160, Math.max(45, distance * 0.22));
  return out;
}
export function remoteJourney(row, serverNow, receivedAt, latency = 0) {
  if (
    !row ||
    typeof row.id !== "string" ||
    row.id.length > 36 ||
    !Number.isFinite(serverNow) ||
    !Number.isFinite(receivedAt)
  )
    return null;
  const from = worldFromId(row.fromId),
    to = worldFromId(row.toId);
  if (
    !from ||
    !to ||
    from.id === to.id ||
    !Number.isFinite(row.startedAt) ||
    !Number.isFinite(row.endsAt) ||
    row.endsAt <= row.startedAt ||
    row.endsAt - row.startedAt > rules.MAX_TRAVEL_MS
  )
    return null;
  return {
    id: row.id,
    from,
    to,
    started: receivedAt + row.startedAt - serverNow - latency,
    ends: receivedAt + row.endsAt - serverNow - latency,
  };
}
