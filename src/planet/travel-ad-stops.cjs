const MAX_TRAVEL_AD_STOPS = 3;
const DISTANCE_PER_STOP = 3500;

function travelAdProgresses(from, to) {
  const distance = Math.hypot(
      Number(to?.x) - Number(from?.x),
      Number(to?.z) - Number(from?.z),
    ),
    count = Number.isFinite(distance)
      ? Math.min(MAX_TRAVEL_AD_STOPS, Math.max(1, Math.ceil(distance / DISTANCE_PER_STOP)))
      : 0;
  return Array.from({ length: count }, (_, index) => (index + 1) / (count + 1));
}

module.exports = { MAX_TRAVEL_AD_STOPS, travelAdProgresses };
