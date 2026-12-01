const test = require("node:test"),
  assert = require("node:assert/strict"),
  { buildSync } = require("esbuild"),
  vm = require("node:vm"),
  path = require("node:path"),
  fs = require("node:fs"),
  zlib = require("node:zlib");
function load(file) {
  const js = buildSync({
      entryPoints: [path.join(__dirname, "../src/planet", file)],
      bundle: true,
      platform: "node",
      format: "cjs",
      write: false,
    }).outputFiles[0].text,
    context = { module: { exports: {} }, performance, console, require };
  vm.runInNewContext(js, context);
  return context.module.exports;
}
const { createWalker } = load("physics.js"),
  { createLayout, obstaclesFor } = load("layout.js");
test("radial gravity keeps a walking body on the surface through a complete revolution", () => {
  const walker = createWalker();
  let arc = 0,
    old,
    maximum = 0,
    minimum = 100;
  for (let i = 0; i < 2400; i++) {
    const state = walker.step(1 / 60, { x: 0, y: 1 });
    const r = state.position.length();
    minimum = Math.min(minimum, r);
    maximum = Math.max(maximum, r);
    if (old) arc += Math.acos(Math.max(-1, Math.min(1, state.normal.dot(old))));
    old = state.normal;
  }
  assert.ok(arc > Math.PI * 2, `arc=${arc}`);
  assert.ok(minimum > 18.4 && maximum < 18.55, `${minimum}..${maximum}`);
});
test("diagonal input is normalized and released controls stop movement", () => {
  const a = createWalker(),
    b = createWalker();
  let sa, sb;
  for (let i = 0; i < 120; i++) {
    sa = a.step(1 / 60, { x: 1, y: 1 });
    sb = b.step(1 / 60, { x: 0, y: 1 });
  }
  assert.ok(Math.abs(sa.speed - sb.speed) < 0.04);
  for (let i = 0; i < 180; i++) sa = a.step(1 / 60, { x: 0, y: 0 });
  assert.ok(sa.speed < 0.01);
});
test("solid obstacles cannot be crossed and reset restores the surface start", () => {
  const n = [0, Math.cos(0.25), -Math.sin(0.25)],
    walker = createWalker([{ normal: n, height: 1, half: [2, 1, 1] }]);
  let state;
  for (let i = 0; i < 500; i++) state = walker.step(1 / 60, { x: 0, y: 1 });
  assert.ok(state.position.z > -4.3, `z=${state.position.z}`);
  walker.reset();
  assert.equal(walker.body.position.x, 0);
  assert.ok(walker.body.position.y > 18.4);
});
test("a delayed tab frame cannot drop the player through the planet", () => {
  const w = createWalker();
  for (let i = 0; i < 30; i++) w.step(8, { x: 0, y: 1 });
  const s = w.step(1 / 60);
  assert.ok(s.position.length() > 18.4 && s.position.length() < 18.6);
});

test("walking speed is consistent between 30 and 60 updates per second", () => {
  const a = createWalker(),
    b = createWalker();
  let fast, slow;
  for (let i = 0; i < 480; i++) fast = a.step(1 / 60, { x: 0, y: 1 });
  for (let i = 0; i < 240; i++) slow = b.step(1 / 30, { x: 0, y: 1 });
  assert.ok(fast.position.distanceTo(slow.position) < 0.5);
  assert.ok(Math.abs(fast.position.length() - slow.position.length()) < 0.03);
});

test("horizon culling removes the hidden hemisphere and restores the other side", async () => {
  const THREE = await import("three"),
    { createHorizonCuller } = load("visibility.js"),
    mesh = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.1, 6, 4),
      new THREE.MeshBasicMaterial(),
      6,
    ),
    m = new THREE.Matrix4();
  for (const [i, v] of [
    [0, [0, 18, 0]],
    [1, [0, -18, 0]],
    [2, [18, 0, 0]],
    [3, [-18, 0, 0]],
    [4, [0, 0, 18]],
    [5, [0, 0, -18]],
  ])
    mesh.setMatrixAt(i, m.makeTranslation(...v));
  const cull = createHorizonCuller([mesh], new THREE.Group());
  cull(new THREE.Vector3(0, 90, 0));
  assert.equal(mesh.count, 5);
  cull(new THREE.Vector3(0, 22, 0));
  assert.equal(mesh.count, 1);
  mesh.getMatrixAt(0, m);
  assert.ok(m.elements[13] > 0);
  cull(new THREE.Vector3(0, -22, 0));
  assert.equal(mesh.count, 1);
  mesh.getMatrixAt(0, m);
  assert.ok(m.elements[13] < 0);
  mesh.geometry.dispose();
  mesh.material.dispose();
});
test("world layout is bounded, reproducible and keeps the main path clear", () => {
  const a = createLayout(),
    b = createLayout();
  assert.equal(a.trees.length, 30);
  assert.ok(
    a.trees.some((t) => t.normal.y < -0.7) &&
      a.trees.some((t) => t.normal.y > 0.7),
  );
  assert.equal(JSON.stringify(a), JSON.stringify(b));
  assert.ok(
    a.trees.every(
      (t) =>
        Math.abs(t.normal.length() - 1) < 1e-8 && Math.abs(t.normal.x) > 0.11,
    ),
  );
  assert.equal(obstaclesFor(a).length, 32);
});
test("the planet is a separate lazy module and does not claim ownership or send account data", () => {
  const sw = fs.readFileSync(
      path.join(__dirname, "../public/service-worker.js"),
      "utf8",
    ),
    html = fs.readFileSync(
      path.join(__dirname, "../public/planeta.html"),
      "utf8",
    ),
    app = fs.readFileSync(
      path.join(__dirname, "../src/planet/App.jsx"),
      "utf8",
    );
  const precache = sw.slice(0, sw.indexOf('self.addEventListener("install"'));
  assert.doesNotMatch(precache, /planet\.bundle/);
  assert.match(html, /planet\.bundle\.js\?v=1/);
  assert.doesNotMatch(app, /fetch\(|localStorage|adquirir|comprar/);
  const raw = fs.readFileSync(
    path.join(__dirname, "../public/planet.bundle.js"),
  );
  assert.deepEqual(
    zlib.brotliDecompressSync(
      fs.readFileSync(path.join(__dirname, "../public/planet.bundle.js.br")),
      { maxOutputLength: 2000000 },
    ),
    raw,
  );
  assert.ok(raw.length < 1100000);
});
