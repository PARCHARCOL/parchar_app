/* Copyright (c) JOSIDIA. Parchar source attribution. */
const test = require("node:test");
const assert = require("node:assert/strict");
const { buildSync } = require("esbuild");
const vm = require("node:vm");
const path = require("node:path");

test("compatible planet renders and walks without a WebGL context", () => {
  let nextFrame, removed = false, painted = 0;
  const gradient = { addColorStop() {} };
  const context2d = new Proxy({}, {
    get: (_, name) => name === "createLinearGradient" ? () => gradient : () => { painted++; },
    set: () => true,
  });
  const canvas = {
    style: {}, setAttribute() {}, addEventListener() {}, setPointerCapture() {},
    getContext(type) { assert.equal(type, "2d"); return context2d; },
    remove() { removed = true; },
  };
  const host = { dataset: {}, clientWidth: 390, clientHeight: 760, appendChild() {} };
  const sandbox = {
    module: { exports: {} }, require, console, performance, setTimeout, clearTimeout,
    document: { createElement: () => canvas },
    Image: class { constructor() { this.complete = false; this.naturalWidth = 0; } },
    window: { devicePixelRatio: 2, addEventListener() {}, removeEventListener() {} },
    ResizeObserver: class { observe() {} disconnect() {} },
    requestAnimationFrame: (fn) => { nextFrame = fn; return 1; }, cancelAnimationFrame() {},
  };
  const code = buildSync({ entryPoints: [path.join(__dirname, "../src/planet/canvas-planet.js")],
    bundle: true, platform: "node", format: "cjs", write: false }).outputFiles[0].text;
  vm.runInNewContext(code, sandbox);
  const modes = [];
  const planet = sandbox.module.exports.createCanvasPlanet(host, {
    world: { seed: 73, biome: "jardin" }, landed: false, onMode: (mode) => modes.push(mode),
  });
  nextFrame(100);
  assert.equal(host.dataset.graphicsMode, "canvas");
  assert.ok(painted > 0);
  planet.setMode("walk");
  assert.equal(modes[0], "walk");
  const before = planet.getPosition()[2];
  planet.setInput(0, 1);
  for (let i = 1; i <= 15; i++) nextFrame(100 + i * 50);
  assert.notEqual(planet.getPosition()[2], before);
  planet.dispose();
  assert.equal(removed, true);
});
