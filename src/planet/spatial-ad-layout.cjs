/* Copyright (c) JOSIDIA. Parchar source attribution. */
const PANEL_WIDTH = 1.2;
const PANEL_HEIGHT = 0.68;

function spatialAdScale(distance, fov, aspect, maxScale) {
  if (![distance, fov, aspect, maxScale].every(Number.isFinite) || fov <= 0 || aspect <= 0 || maxScale <= 0)
    return maxScale;
  const viewHeight = 2 * Math.max(1, distance) * Math.tan((fov * Math.PI) / 360),
    heightLimit = (viewHeight * 0.42) / PANEL_HEIGHT,
    widthLimit = (viewHeight * aspect * 0.88) / PANEL_WIDTH;
  return Math.max(0.05, Math.min(maxScale, heightLimit, widthLimit));
}

module.exports = { PANEL_WIDTH, PANEL_HEIGHT, spatialAdScale };
