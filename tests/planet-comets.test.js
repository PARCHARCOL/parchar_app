const test = require("node:test"),
  assert = require("node:assert/strict"),
  { buildSync } = require("esbuild"),
  vm = require("node:vm"),
  fs = require("node:fs"),
  path = require("node:path");
function load(file) {
  const ctx = { module: { exports: {} }, console, require, performance };
  vm.runInNewContext(
    buildSync({
      entryPoints: [path.join(__dirname, "../src/planet", file)],
      bundle: true,
      platform: "node",
      format: "cjs",
      write: false,
    }).outputFiles[0].text,
    ctx,
  );
  return ctx.module.exports;
}
const { pointOnJourney, remoteJourney } = load("travel-path.js"),
  { worldFromId } = load("worlds.js");
test("comet paths are bounded, anchored to their planets and stable at distant negative coordinates", () => {
  for (const [a, b] of [
    ["0:0:0", "1:0:0"],
    ["-3000000000:-1000000000:0", "3000000002:1000000000:3"],
  ]) {
    const from = worldFromId(a),
      to = worldFromId(b),
      start = pointOnJourney(from, to, 0),
      end = pointOnJourney(from, to, 1);
    assert.equal(start.x, from.x);
    assert.equal(start.z, from.z);
    assert.ok(Math.abs(start.y - from.y) < 1e-6);
    assert.equal(end.x, to.x);
    assert.equal(end.z, to.z);
    assert.ok(Math.abs(end.y - to.y) < 1e-6);
    for (let i = 0; i <= 100; i++) {
      const p = pointOnJourney(from, to, i / 100);
      assert.ok([p.x, p.y, p.z].every(Number.isFinite));
      assert.ok(p.y <= Math.max(from.y, to.y) + 161);
    }
  }
});
test("remote clocks use server timestamps, not the viewer's timezone or wall clock", () => {
  const row = {
    id: "trip",
    fromId: "0:0:0",
    toId: "1:0:0",
    startedAt: 100000,
    endsAt: 106000,
  };
  const trip = remoteJourney(row, 102000, 500, 100);
  assert.equal(trip.started, -1600);
  assert.equal(trip.ends, 4400);
  assert.equal(remoteJourney({ ...row, endsAt: 100000 }, 102000, 500), null);
  assert.equal(remoteJourney({ ...row, toId: "evil" }, 102000, 500), null);
});
test("comets share three bounded instanced draws and disappear when the trip ends", async () => {
  const THREE = await import("three"),
    { createComets } = load("comets.js"),
    scene = new THREE.Scene(),
    camera = new THREE.PerspectiveCamera(55, 1, 1, 10000);
  camera.position.set(0, 500, 500);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const comets = createComets(scene, null),
    from = worldFromId("0:0:0"),
    to = worldFromId("1:0:0");
  const items = Array.from({ length: 100 }, (_, i) => ({
    id: String(i),
    from,
    to,
    started: 0,
    ends: 6000,
  }));
  assert.equal(comets.update(items, 3000, 0, 0, camera, "0"), 33);
  assert.equal(scene.children.length, 3);
  assert.ok(scene.children.every((m) => m.isInstancedMesh && m.count <= 297));
  assert.equal(comets.update(items, 7000, 0, 0, camera, "0"), 0);
  assert.ok(scene.children.every((m) => !m.visible && m.count === 0));
  for (const m of scene.children) {
    m.geometry.dispose();
    m.material.dispose();
    m.dispose();
  }
});
test("the old fixed galaxy overlays are absent from both world views", () => {
  for (const name of ["celestial.js", "scene.js", "universe-scene.js"])
    assert.doesNotMatch(
      fs.readFileSync(path.join(__dirname, "../src/planet", name), "utf8"),
      /createGalaxyHorizon|galaxyHorizon|horizon\.group/,
    );
});
