const test = require("node:test"),
  assert = require("node:assert/strict"),
  { buildSync } = require("esbuild"),
  vm = require("node:vm"),
  path = require("node:path"),
  fs = require("node:fs"),
  THREE = require("three");
const context = { module: { exports: {} }, require, console };
vm.runInNewContext(
  buildSync({
    entryPoints: [path.join(__dirname, "../src/planet/space-navigation.js")],
    bundle: true,
    platform: "node",
    format: "cjs",
    write: false,
  }).outputFiles[0].text,
  context,
);
const { createSpaceControls, createSpaceMovement, SPACE_KEYS } =
  context.module.exports;
function setup() {
  const camera = new THREE.PerspectiveCamera(),
    target = new THREE.Vector3();
  camera.position.set(0, 0, 500);
  camera.lookAt(target);
  return { camera, target, move: createSpaceMovement(camera, target) };
}
test("space controls permit complete rotation and touch roll with no fixed polar axis", () => {
  const { camera } = setup(),
    controls = createSpaceControls(camera, null);
  assert.equal(controls.noRotate, false);
  assert.equal(controls.noPan, false);
  assert.equal(controls.multiTouchRoll, true);
  assert.equal(controls.staticMoving, true);
  assert.equal(controls.keys.length, 0);
  assert.equal(controls.minPolarAngle, undefined);
  assert.equal(controls.minDistance, 70);
  assert.equal(controls.maxDistance, 6500);
});
test("all six movement directions follow the camera and move the target equally", () => {
  for (const [key, expected] of [
    ["w", [0, 0, -1]],
    ["s", [0, 0, 1]],
    ["a", [-1, 0, 0]],
    ["d", [1, 0, 0]],
    ["q", [0, -1, 0]],
    ["e", [0, 1, 0]],
  ]) {
    const { camera, target, move } = setup(),
      before = camera.position.clone();
    assert.equal(move(new Set([key]), 0.05), true);
    assert.ok(
      target
        .clone()
        .normalize()
        .distanceTo(new THREE.Vector3(...expected)) < 1e-8,
    );
    assert.ok(camera.position.clone().sub(before).distanceTo(target) < 1e-8);
  }
  const { camera, target, move } = setup();
  camera.up.set(1, 0, 0);
  camera.lookAt(target);
  move(new Set(["e"]), 0.05);
  assert.ok(target.x > 0);
  assert.ok(Math.abs(target.y) < 1e-8);
});
test("diagonal keys do not accelerate, cancelled keys stop, long tab frames are bounded", () => {
  const a = setup(),
    b = setup();
  a.move(new Set(["w"]), 0.1);
  b.move(new Set(["w", "d", "e"]), 0.1);
  assert.ok(Math.abs(a.target.length() - b.target.length()) < 1e-8);
  assert.equal(a.move(new Set(["q", "e", "w", "s"]), 0.1), false);
  assert.equal(a.move(new Set(), 0.1), false);
  assert.equal(a.move(new Set(["w"]), -1), false);
  const c = setup();
  c.move(new Set(["w"]), 100);
  assert.ok(Math.abs(a.target.length() - c.target.length()) < 1e-8);
});
test("camera roll can invert and return without snapping to world up", () => {
  const { camera, move } = setup(),
    initial = camera.up.clone();
  for (let i = 0; i < 35; i++) move(new Set(["z"]), 0.1);
  assert.ok(camera.up.dot(initial) < -0.99);
  for (let i = 0; i < 35; i++) move(new Set(["x"]), 0.1);
  assert.ok(camera.up.dot(initial) > 0.99999);
  assert.ok(Math.abs(camera.up.length() - 1) < 1e-8);
});
test("view-relative movement behaves the same at different update rates", () => {
  const a = setup(),
    b = setup();
  for (let i = 0; i < 30; i++) a.move(new Set(["w", "e"]), 1 / 30);
  for (let i = 0; i < 60; i++) b.move(new Set(["w", "e"]), 1 / 60);
  assert.ok(a.target.distanceTo(b.target) < 1e-7);
  for (const key of ["w", "a", "s", "d", "q", "e", "z", "x"])
    assert.ok(SPACE_KEYS.has(key));
});
test("orientation is preserved across planet visits and restored after scenic trips", () => {
  const source = fs.readFileSync(
    path.join(__dirname, "../src/planet/universe-scene.js"),
    "utf8",
  );
  assert.doesNotMatch(
    source,
    /MapControls|enableRotate\s*=\s*false|dest\.y\s*=\s*0/,
  );
  assert.match(source, /up: camera\.up\.toArray\(\)/);
  assert.match(source, /camera\.up\.fromArray\(memory\.up/);
  assert.match(source, /camera\.up\.fromArray\(saved\.up/);
  assert.match(source, /controls\.handleResize\(\)/);
});
