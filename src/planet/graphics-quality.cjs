/* Copyright (c) JOSIDIA. Parchar source attribution. */

function pixelRatio({ deviceRatio = 1, width, height, small, software = false,
  safe = false, quality = "auto", adaptive = Infinity }) {
  const ceiling = safe || software ? 1 : quality === "low" ? 1.25 :
    quality === "high" ? (small ? 2.25 : 2) : (small ? 2 : 1.75);
  // Bound framebuffer cost independently of the phone's advertised DPR.
  const budget = small ? 2400000 : 4000000;
  const budgetRatio = Math.sqrt(budget / Math.max(1, width * height));
  return Math.max(0.75, Math.min(deviceRatio || 1, ceiling, adaptive, budgetRatio));
}

module.exports = { pixelRatio };
