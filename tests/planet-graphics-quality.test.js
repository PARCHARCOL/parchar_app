/* Copyright (c) JOSIDIA. Parchar source attribution. */
const test = require("node:test");
const assert = require("node:assert/strict");
const { pixelRatio } = require("../src/planet/graphics-quality.cjs");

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
