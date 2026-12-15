/* Copyright (c) JOSIDIA. Parchar source attribution. */
const test = require("node:test");
const assert = require("node:assert/strict");
const { buildSync } = require("esbuild");
const vm = require("node:vm");
const path = require("node:path");
const fs = require("node:fs");

const context = { module: { exports: {} } };
vm.runInNewContext(buildSync({
  entryPoints: [path.join(__dirname, "../src/planet/renderer.js")],
  bundle: true, platform: "node", format: "cjs", write: false,
}).outputFiles[0].text, context);
const { createCompatibleRenderer, GraphicsUnavailableError, graphicsErrorMessage } = context.module.exports;

test("universe startup does not require newer array indexing methods", () => {
  const scene = fs.readFileSync(path.join(__dirname, "../src/planet/universe-scene.js"), "utf8");
  assert.doesNotMatch(scene, /\.at\(/);
});

test("retries WebGL with a low power context when the first attempt fails", () => {
  const attempts = [], gl = {};
  const THREE = { WebGLRenderer: class { constructor(options) { this.options = options; } } };
  const renderer = createCompatibleRenderer(THREE, { antialias: true, powerPreference: "high-performance" }, () => ({
    getContext(type, options) {
      assert.equal(type, "webgl2");
      attempts.push(options);
      return attempts.length === 2 ? gl : null;
    },
  }));
  assert.equal(attempts.length, 2);
  assert.equal(attempts[1].powerPreference, "low-power");
  assert.equal(attempts[1].antialias, false);
  assert.equal(renderer.options.context, gl);
});

test("distinguishes unavailable graphics from other initialization errors", () => {
  assert.throws(() => createCompatibleRenderer({}, {}, () => ({
    getContext() { throw new Error("blocked"); },
  })), GraphicsUnavailableError);
  assert.match(graphicsErrorMessage(new GraphicsUnavailableError(), "el universo"), /WebGL 2/);
  assert.doesNotMatch(graphicsErrorMessage(new Error("other"), "el universo"), /WebGL/);
  const failure = new Error("renderer failed");
  assert.throws(() => createCompatibleRenderer({ WebGLRenderer: class { constructor() { throw failure; } } }, {}, () => ({
    getContext() { return {}; },
  })), (error) => error === failure);
});
