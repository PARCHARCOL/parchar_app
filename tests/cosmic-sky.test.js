/* Copyright (c) JOSIDIA. Parchar source attribution. */
const test = require("node:test"),
  assert = require("node:assert/strict"),
  path = require("node:path"),
  fs = require("node:fs"),
  vm = require("node:vm"),
  { buildSync } = require("esbuild"),
  THREE = require("three");

function load(file) {
  const context = { module: { exports: {} }, require };
  vm.runInNewContext(
    buildSync({
      entryPoints: [path.join(__dirname, "../src/planet", file)],
      bundle: true,
      platform: "node",
      format: "cjs",
      external: ["three"],
      write: false,
    }).outputFiles[0].text,
    context,
  );
  return context.module.exports;
}

const { createCosmicField, SKY_RADIUS } = load("cosmic-field.js"),
  { createCosmicSky } = load("cosmic-sky.js");

test("cosmic stars are reproducible and bounded for mobile and desktop", () => {
  for (const small of [true, false]) {
    const a = createCosmicField(small),
      b = createCosmicField(small);
    assert.equal(a.starCount, small ? 16000 : 26000);
    let bytes = 0;
    for (const [name, values] of Object.entries(a.stars)) {
      assert.deepEqual(values, b.stars[name]);
      assert.equal(
        values.length,
        a.starCount * (/positions|colors/.test(name) ? 3 : 1),
      );
      assert.ok(values.every(Number.isFinite));
      bytes += values.byteLength;
    }
    assert.ok(bytes < 1000000);
    for (let i = 0; i < a.stars.positions.length; i += 3)
      assert.ok(
        Math.abs(
          Math.hypot(...a.stars.positions.slice(i, i + 3)) - SKY_RADIUS,
        ) < 0.002,
      );
    assert.equal(a.galaxies, undefined);
  }
});

test("star sizes and colors vary, with sparse bright diffraction flares", () => {
  const { stars, starCount } = createCosmicField(true);
  assert.ok(Math.max(...stars.sizes) >= 14);
  const flares = stars.flares.filter(Boolean).length;
  assert.ok(flares > 100 && flares < starCount * 0.02);
  assert.ok(new Set(stars.colors).size >= 10);
  assert.ok(stars.phases.every((p) => p >= 0 && p <= 6.28));
  for (const axis of [0, 1, 2]) {
    const positive = stars.positions.filter(
      (v, i) => i % 3 === axis && v > 0,
    ).length;
    assert.ok(positive > starCount * 0.47 && positive < starCount * 0.53);
  }
});

test("sky uses one reusable star draw call, no fixed galaxy or image, and disposes GPU resources", () => {
  const scene = new THREE.Scene(),
    camera = new THREE.PerspectiveCamera();
  const sky = createCosmicSky(scene, { small: true, pixelRatio: 0.65 });
  const group = scene.children[0],
    points = group.children[0];
  assert.equal(scene.children.length, 1);
  assert.equal(group.children.length, 1);
  assert.equal(points.isPoints, true);
  assert.equal(points.geometry.attributes.position.count, 16000);
  assert.equal(points.material.uniforms.pixelRatio.value, 0.65);
  assert.equal(points.material.depthWrite, false);
  let geometryDisposed = false,
    materialDisposed = false;
  points.geometry.addEventListener("dispose", () => (geometryDisposed = true));
  points.material.addEventListener("dispose", () => (materialDisposed = true));
  camera.position.set(700, 300, -900);
  for (let t = 0; t < 100; t++) sky.update(camera, t * 1000);
  assert.ok(group.position.equals(camera.position));
  assert.equal(group.children.length, 1);
  assert.equal(points.material.uniforms.time.value, 99);
  assert.equal(points.material.map, undefined);
  sky.dispose();
  assert.equal(scene.children.length, 0);
  assert.ok(geometryDisposed && materialDisposed);
});

test("reduced motion freezes twinkle without hiding stars", () => {
  const scene = new THREE.Scene(),
    sky = createCosmicSky(scene, { reduced: true, small: true });
  sky.update(new THREE.PerspectiveCamera(), 99999);
  assert.equal(scene.children[0].children[0].material.uniforms.time.value, 0);
  assert.equal(sky.starCount, 16000);
  sky.dispose();
});

test("universe starfield is separate from the approved planetary night sky", () => {
  const read = (file) =>
    fs.readFileSync(path.join(__dirname, "../src/planet", file), "utf8");
  assert.match(
    read("scene.js"),
    /import \{ createSpaceSky \} from "\.\/space-sky"/,
  );
  assert.doesNotMatch(read("scene.js"), /createCosmicSky/);
  assert.match(read("space-sky.js"), /planet-sky-milkyway\.jpg/);
  assert.match(read("universe-scene.js"), /createCosmicSky/);
  assert.doesNotMatch(read("universe-scene.js"), /createGalaxyHorizon/);
  for (const file of ["cosmic-field.js", "cosmic-sky.js"])
    assert.doesNotMatch(
      read(file),
      /TextureLoader|fetch\(|PlaneGeometry|GALAXY_VIEWS|\.jpg|\.webp/,
    );
});
