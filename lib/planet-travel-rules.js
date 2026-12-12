/* Copyright (c) JOSIDIA. Parchar source attribution. */
const MAX_TRAVEL_MS = 110000,
  MAX_TRAVEL_AD_STOPS = 3,
  TRAVEL_AD_DISTANCE = 3500,
  TRAVEL_AD_VIEW_MS = 5000;
function travelAdStopCount(distance) {
  const safe = Number.isFinite(distance) ? Math.max(0, distance) : 0;
  return Math.min(
    MAX_TRAVEL_AD_STOPS,
    Math.max(1, Math.ceil(safe / TRAVEL_AD_DISTANCE)),
  );
}
function travelDuration(distance, reduced = false) {
  if (reduced) return 800;
  const safe = Number.isFinite(distance) ? Math.max(0, distance) : 0;
  return Math.round(
    Math.min(
      MAX_TRAVEL_MS,
      20000 +
        Math.log2(1 + safe / 400) * 7000 +
        travelAdStopCount(safe) * TRAVEL_AD_VIEW_MS,
    ),
  );
}
function travelEase(progress) {
  const p = Math.max(0, Math.min(1, progress));
  return p * p * p * (10 + p * (-15 + p * 6));
}
module.exports = {
  MAX_TRAVEL_MS,
  MAX_TRAVEL_AD_STOPS,
  TRAVEL_AD_DISTANCE,
  TRAVEL_AD_VIEW_MS,
  travelAdStopCount,
  travelDuration,
  travelEase,
};
