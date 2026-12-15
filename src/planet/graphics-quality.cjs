/* Copyright (c) JOSIDIA. Parchar source attribution. */

function isMobileGraphics({ width, coarsePointer = false, anyCoarsePointer = false, touchPoints = 0 }) {
  return width < 700 || coarsePointer || (touchPoints > 0 && anyCoarsePointer);
}

function detectMobileGraphics(width) {
  const matches = (query) => typeof matchMedia === "function" && matchMedia(query).matches;
  return isMobileGraphics({
    width,
    coarsePointer: matches("(pointer: coarse)"),
    anyCoarsePointer: matches("(any-pointer: coarse)"),
    touchPoints: typeof navigator === "undefined" ? 0 : navigator.maxTouchPoints || 0,
  });
}

function pixelRatio({ deviceRatio = 1, width, height, small, mobile = small, software = false,
  safe = false, quality = "auto", adaptive = Infinity }) {
  const ceiling = safe || software ? 1 : quality === "low" ? 1.25 :
    quality === "high" ? (mobile ? 2.25 : 2) : (mobile ? 2 : 1.75);
  // Bound framebuffer cost independently of the device's advertised DPR.
  const budget = mobile ? 2400000 : 4000000;
  const budgetRatio = Math.sqrt(budget / Math.max(1, width * height));
  return Math.max(0.75, Math.min(deviceRatio || 1, ceiling, adaptive, budgetRatio));
}

module.exports = { isMobileGraphics, detectMobileGraphics, pixelRatio };
