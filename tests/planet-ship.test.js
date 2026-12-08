const test = require("node:test"),
  assert = require("node:assert/strict"),
  { buildSync } = require("esbuild"),
  fs = require("node:fs"),
  path = require("node:path"),
  vm = require("node:vm");

function loadShipModel() {
  const ctx = { module: { exports: {} }, console, require, performance, process };
  vm.runInNewContext(
    buildSync({
      entryPoints: [path.join(__dirname, "../src/planet/ship-model.js")],
      bundle: true,
      platform: "node",
      format: "cjs",
      write: false,
    }).outputFiles[0].text,
    ctx,
  );
  return ctx.module.exports;
}

test("travel ship is a reusable 3D capsule with a working engine effect", () => {
  const { createTravelShip } = loadShipModel();
  const ship = createTravelShip(),
    names = [];
  ship.traverse((item) => names.push(item.name));
  assert.equal(ship.name, "parchar-capsule-ship");
  assert.ok(names.includes("panoramic-canopy"));
  assert.ok(names.includes("left-wing"));
  assert.ok(names.includes("right-engine-light"));
  assert.doesNotThrow(() => ship.userData.setEnginePower(1));
  assert.ok(ship.getObjectByName("left-engine-light").material.opacity > 0.8);
});

test("landing controls keep the vessel visible and support board, disembark and takeoff", () => {
  const scene = fs.readFileSync(path.join(__dirname, "../src/planet/scene.js"), "utf8"),
    view = fs.readFileSync(path.join(__dirname, "../src/planet/PlanetView.jsx"), "utf8");
  assert.match(scene, /landed \? createTravelShip\(\) : null/);
  assert.match(scene, /function boardShip\(\)/);
  assert.match(scene, /function disembarkShip\(\)/);
  assert.match(scene, /function departShip\(onFinish\)/);
  assert.match(scene, /dockedShip\.visible = true/);
  assert.match(view, /aria-label="Nave aterrizada"/);
  assert.match(view, />\s*Subir\s*</);
  assert.match(view, />\s*Bajar\s*</);
  assert.match(view, />\s*Despegar\s*</);
});
