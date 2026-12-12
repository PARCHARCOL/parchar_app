/* Copyright (c) JOSIDIA. Parchar source attribution. */
const {
  MAX_TRAVEL_AD_STOPS,
  travelAdStopCount,
} = require("../../lib/planet-travel-rules");

function travelAdProgresses(from, to) {
  const distance = Math.hypot(
      Number(to?.x) - Number(from?.x),
      Number(to?.z) - Number(from?.z),
    ),
    count = Number.isFinite(distance) ? travelAdStopCount(distance) : 0;
  return Array.from({ length: count }, (_, index) => (index + 1) / (count + 1));
}

module.exports = { MAX_TRAVEL_AD_STOPS, travelAdProgresses };
