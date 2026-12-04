const MAX_TRAVEL_MS = 90000;
function travelDuration(distance, reduced = false) {
  if (reduced) return 800;
  const safe = Number.isFinite(distance) ? Math.max(0, distance) : 0;
  return Math.round(
    Math.min(MAX_TRAVEL_MS, 20000 + Math.log2(1 + safe / 400) * 7000),
  );
}
function travelEase(progress) {
  const p = Math.max(0, Math.min(1, progress));
  return p * p * p * (10 + p * (-15 + p * 6));
}
module.exports = { MAX_TRAVEL_MS, travelDuration, travelEase };
