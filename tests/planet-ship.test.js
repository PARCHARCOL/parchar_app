const test = require("node:test"),
  assert = require("node:assert/strict"),
  { buildSync } = require("esbuild"),
  fs = require("node:fs"),
  path = require("node:path"),
  vm = require("node:vm");

function loadModule(file) {
  const ctx = { module: { exports: {} }, console, require, performance, process };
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

test("travel ship matches the segmented white saucer reference and leaves a comet trail", () => {
  const { createTravelShip } = loadModule("ship-model.js");
  const ship = createTravelShip(),
    names = [];
  ship.traverse((item) => names.push(item.name));
  assert.equal(ship.name, "parchar-rocket-ship");
  assert.ok(names.includes("saucer-core"));
  assert.ok(names.includes("cockpit-rim"));
  assert.equal(names.filter((name) => name.startsWith("white-armor-panel-")).length, 8);
  assert.ok(names.includes("blue-cockpit-light-1"));
  assert.ok(names.includes("blue-cockpit-light-2"));
  assert.ok(!names.includes("blue-nose-cone"));
  assert.ok(!names.includes("left-blue-fin"));
  assert.ok(names.includes("main-engine-nozzle"));
  assert.ok(names.includes("main-engine-flame"));
  assert.equal(ship.getObjectByName("main-engine-flame").visible, false);
  assert.doesNotThrow(() => ship.userData.setEnginePower(1));
  assert.equal(ship.getObjectByName("main-engine-flame").visible, true);
  assert.ok(ship.getObjectByName("main-engine-flame").scale.z > 2.5);
  assert.ok(ship.getObjectByName("main-engine-core").material.opacity > 0.8);
});

test("planet avatars use a chibi astronaut suit with visor, chest insignia and bounded geometry", () => {
  const { makeExplorer } = loadModule("models.js"),
    avatar = makeExplorer(),
    names = [];
  avatar.group.traverse((item) => names.push(item.name));
  assert.ok(names.includes("astronaut-helmet"));
  assert.ok(names.includes("helmet-visor"));
  assert.ok(names.includes("helmet-reflection"));
  assert.ok(names.includes("life-support-pack"));
  assert.ok(names.includes("oxygen-tank-left"));
  assert.ok(names.includes("suit-control-panel"));
  assert.ok(names.includes("chest-blue-insignia"));
  assert.ok(avatar.group.getObjectByName("astronaut-helmet").scale.x > 0.9);
  assert.ok(avatar.group.getObjectByName("helmet-visor").material.color.getHex() < 0x302040);
  assert.ok(avatar.group.children.length < 20);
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
  assert.match(scene, /chooseLandingNormal\(layout\)/);
  assert.match(scene, /dockedShip\.scale\.setScalar\(1\.12\)/);
  assert.match(scene, /let mode = landed \? "walk" : "orbit"/);
  assert.match(scene, /if \(landed && walker\.locate\(dockNormal\.toArray\(\)\)\)/);
  assert.match(scene, /if \(landed\) \{\s*orbit\.enabled = false;\s*walkCamera\(\);\s*camera\.position\.copy\(targetEye\)/);
  assert.match(scene, /liftBasis = new THREE\.Matrix4\(\)\.makeBasis\(liftRight, dockForward, dockNormal\)/);
});
