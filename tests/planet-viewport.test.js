/* Copyright (c) JOSIDIA. Parchar source attribution. */
const test = require("node:test"),
  assert = require("node:assert/strict"),
  { buildSync } = require("esbuild"),
  vm = require("node:vm"),
  path = require("node:path"),
  fs = require("node:fs");
const js = buildSync({
  entryPoints: [path.join(__dirname, "../src/planet/viewport.js")],
  bundle: true,
  platform: "node",
  format: "cjs",
  write: false,
}).outputFiles[0].text;
const context = { module: { exports: {} } };
vm.runInNewContext(js, context);
const { bindPlanetViewport } = context.module.exports;
function fixture(visual = true) {
  const windowEvents = new Map(),
    visualEvents = new Map(),
    properties = new Map(),
    frames = new Map();
  let next = 0,
    writes = 0;
  const style = {
    getPropertyValue: (k) => properties.get(k) || "",
    setProperty: (k, v) => {
      writes++;
      properties.set(k, v);
    },
    removeProperty: (k) => properties.delete(k),
  };
  const view = {
    innerHeight: 844,
    addEventListener: (k, f) => windowEvents.set(k, f),
    removeEventListener: (k) => windowEvents.delete(k),
    requestAnimationFrame: (f) => {
      frames.set(++next, f);
      return next;
    },
    cancelAnimationFrame: (id) => frames.delete(id),
  };
  if (visual)
    view.visualViewport = {
      height: 760.5,
      scale: 1,
      addEventListener: (k, f) => visualEvents.set(k, f),
      removeEventListener: (k) => visualEvents.delete(k),
    };
  return {
    view,
    target: { style },
    properties,
    windowEvents,
    visualEvents,
    frames,
    writes: () => writes,
    flush: () => {
      const f = [...frames.values()];
      frames.clear();
      f.forEach((fn) => fn());
    },
  };
}
test("planet layout follows visible height, coalesces resize events and resumes after returning", () => {
  const f = fixture(),
    dispose = bindPlanetViewport(f.target, f.view);
  assert.equal(f.properties.get("--pl-viewport-height"), "760px");
  f.view.visualViewport.height = 420;
  for (let i = 0; i < 100; i++) {
    f.windowEvents.get("resize")();
    f.visualEvents.get("resize")();
  }
  assert.equal(f.frames.size, 1);
  f.flush();
  assert.equal(f.properties.get("--pl-viewport-height"), "420px");
  assert.equal(f.writes(), 2);
  f.windowEvents.get("resize")();
  f.flush();
  assert.equal(f.writes(), 2);
  f.view.visualViewport.height = 844;
  f.windowEvents.get("pageshow")();
  f.flush();
  assert.equal(f.properties.get("--pl-viewport-height"), "844px");
  dispose();
  assert.equal(f.properties.size, 0);
  assert.equal(f.windowEvents.size, 0);
  assert.equal(f.visualEvents.size, 0);
});
test("native page zoom never shrinks the planet layout twice and cleanup cancels pending work", () => {
  const f = fixture();
  f.properties.set("--pl-viewport-height", "700px");
  const dispose = bindPlanetViewport(f.target, f.view);
  f.view.visualViewport.scale = 2;
  f.view.visualViewport.height = 380;
  f.visualEvents.get("resize")();
  f.flush();
  assert.equal(f.properties.get("--pl-viewport-height"), "760px");
  f.view.visualViewport.scale = 1;
  f.visualEvents.get("resize")();
  assert.equal(f.frames.size, 1);
  dispose();
  assert.equal(f.frames.size, 0);
  assert.equal(f.properties.get("--pl-viewport-height"), "700px");
});
test("legacy browsers use innerHeight when VisualViewport is missing", () => {
  const f = fixture(false),
    dispose = bindPlanetViewport(f.target, f.view);
  assert.equal(f.properties.get("--pl-viewport-height"), "844px");
  f.view.innerHeight = 390;
  f.windowEvents.get("resize")();
  f.flush();
  assert.equal(f.properties.get("--pl-viewport-height"), "390px");
  f.view.innerHeight = NaN;
  f.windowEvents.get("resize")();
  f.flush();
  assert.equal(f.properties.get("--pl-viewport-height"), "390px");
  dispose();
});
test("planet advertising stays fixed above the canvas and videos request inline playback", () => {
  const css = fs.readFileSync(
      path.join(__dirname, "../public/planeta.css"),
      "utf8",
    ),
    ads = fs.readFileSync(path.join(__dirname, "../public/ads.js"), "utf8");
  const banner = css.match(/\.planet-body > \.ad-banner\s*\{([^}]+)\}/)[1];
  assert.match(banner, /position: fixed !important/);
  assert.match(banner, /z-index: 1000/);
  assert.match(banner, /inset: auto 0 0/);
  assert.match(banner, /max-height: var\(--ad-height\)/);
  assert.match(banner, /overflow: hidden/);
  assert.match(ads, /video\.defaultMuted = true/);
  assert.match(ads, /setAttribute\("playsinline", ""\)/);
  assert.match(ads, /setAttribute\("webkit-playsinline", ""\)/);
  assert.match(ads, /nofullscreen noremoteplayback/);
  assert.match(ads, /video\.controls = false/);
});
