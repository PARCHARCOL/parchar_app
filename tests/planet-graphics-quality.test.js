/* Copyright (c) JOSIDIA. Parchar source attribution. */
const test = require("node:test");
const assert = require("node:assert/strict");
const { isMobileGraphics, pixelRatio } = require("../src/planet/graphics-quality.cjs");

test("touch tablets keep the mobile graphics budget in landscape", () => {
  assert.equal(isMobileGraphics({ width: 1366, coarsePointer: true, touchPoints: 5 }), true);
  assert.equal(isMobileGraphics({ width: 1024, anyCoarsePointer: true, touchPoints: 5 }), true);
  assert.equal(isMobileGraphics({ width: 1440, touchPoints: 10 }), false);
  assert.equal(isMobileGraphics({ width: 390 }), true);
  const ratio = pixelRatio({ width: 1200, height: 800, deviceRatio: 3, small: false, mobile: true });
  assert.ok(1200 * 800 * ratio ** 2 <= 2400001);
});

test("mobile rendering uses available resolution within a framebuffer budget", () => {
  const phone = { deviceRatio: 3, width: 390, height: 760, small: true };
  assert.equal(pixelRatio(phone), 2);
  assert.equal(pixelRatio({ ...phone, adaptive: 1.5 }), 1.5);
  assert.equal(pixelRatio({ ...phone, safe: true }), 1);
  assert.equal(pixelRatio({ ...phone, software: true }), 1);
  assert.equal(pixelRatio({ ...phone, quality: "low" }), 1.25);
  const large = { ...phone, width: 600, height: 1100 };
  assert.ok(large.width * large.height * pixelRatio(large) ** 2 <= 2400001);
  assert.equal(pixelRatio({ ...phone, deviceRatio: 1 }), 1);
});
