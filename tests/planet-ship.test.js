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

test("travel ship uses the approved orange spherical craft artwork", () => {
  const { createTravelShip } = loadModule("ship-model.js"),
    ship = createTravelShip(),
    sprite = ship.getObjectByName("spacecraft-reference-sprite");
  assert.equal(ship.name, "parchar-rocket-ship");
  assert.ok(sprite?.isSprite);
  assert.equal(sprite.name, "spacecraft-reference-sprite");
  assert.ok(sprite.material.map);
  assert.equal(sprite.material.transparent, true);
  assert.equal(sprite.material.depthWrite, false);
  assert.equal(sprite.frustumCulled, false);
  assert.equal(sprite.scale.x, 3.9);
  assert.equal(sprite.scale.y, 3.9);
  assert.doesNotThrow(() => ship.userData.setEnginePower(1));
  assert.equal(ship.userData.enginePower, 1);
});

test("approved ship artwork is cached and keeps its transparent cutout", async () => {
  const sharp = require("sharp"),
    file = path.join(__dirname, "../public/assets/spacecraft-orange-spherical.webp"),
    model = fs.readFileSync(path.join(__dirname, "../src/planet/ship-model.js"), "utf8"),
    metadata = await sharp(file).metadata(),
    alpha = (await sharp(file).extractChannel("alpha").stats()).channels[0];
  assert.match(model, /\/assets\/spacecraft-orange-spherical\.webp/);
  assert.equal(metadata.format, "webp");
  assert.equal(metadata.width, 512);
  assert.equal(metadata.height, 512);
  assert.equal(metadata.hasAlpha, true);
  assert.equal(alpha.min, 0);
  assert.equal(alpha.max, 255);
});

test("takeoff leaves a bounded glowing trail along the ship path", () => {
  const THREE = require("three"),
    { createTakeoffTrail } = loadModule("takeoff-trail.js"),
    scene = new THREE.Scene(),
    trail = createTakeoffTrail(scene);
  assert.equal(trail.mesh.visible, false);
  for (let i = 0; i < 33; i++)
    trail.update(new THREE.Vector3(0, i * 3, 0), i * 100);
  assert.equal(trail.mesh.visible, true);
  assert.equal(trail.mesh.count, 28);
  assert.equal(trail.mesh.frustumCulled, false);
  trail.clear();
  assert.equal(trail.mesh.visible, false);
  assert.equal(trail.mesh.count, 0);
});

test("planet avatars use a terrestrial white astronaut suit with a clear dark visor", () => {
  const { makeExplorer } = loadModule("models.js"),
    avatar = makeExplorer(),
    names = [];
  avatar.group.traverse((item) => names.push(item.name));
  assert.ok(names.includes("astronaut-helmet"));
  assert.ok(names.includes("helmet-visor"));
  assert.ok(names.includes("helmet-reflection"));
  assert.ok(names.includes("helmet-neck-seal"));
  assert.ok(names.includes("life-support-pack"));
  assert.ok(names.includes("oxygen-tank-left"));
  assert.ok(names.includes("suit-control-panel"));
  assert.ok(names.includes("chest-blue-insignia"));
  assert.ok(avatar.group.getObjectByName("astronaut-helmet").scale.x > 0.9);
  assert.ok(avatar.group.getObjectByName("helmet-visor").material.color.getHex() < 0x302040);
  assert.ok(avatar.group.getObjectByName("astronaut-helmet").material.color.getHex() > 0xd0d0d0);
  assert.ok(avatar.group.getObjectByName("helmet-visor").position.z < 0);
  assert.ok(avatar.group.children.length < 32);
});

test("lightweight astronaut gait bends the knees and moves at a softer cadence", () => {
  const { makeExplorer } = loadModule("models.js"),
    avatar = makeExplorer(),
    torso = avatar.group.getObjectByName("astronaut-suit"),
    left = avatar.group.getObjectByName("astronaut-knee-left"),
    right = avatar.group.getObjectByName("astronaut-knee-right");
  assert.ok(left && right);
  avatar.animate(0.2, 3.2);
  assert.notEqual(left.rotation.x, 0);
  assert.notEqual(torso.rotation.z, 0);
  assert.ok(Math.abs(torso.rotation.z) < 0.04);
  assert.ok(Math.abs(avatar.arms[0].rotation.x) < 0.2);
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
  assert.match(scene, /dockedShip\.scale\.setScalar\(small \? 0\.46 : 0\.92\)/);
  assert.match(scene, /part\.isMesh \|\| part\.isSprite/);
  assert.match(scene, /let mode = landed \? "walk" : "orbit"/);
  assert.match(scene, /if \(landed && walker\.locate\(dockNormal\.toArray\(\)\)\)/);
  assert.match(scene, /if \(landed\) \{\s*orbit\.enabled = false;\s*walkCamera\(\);\s*camera\.position\.copy\(targetEye\)/);
  assert.match(scene, /liftBasis = new THREE\.Matrix4\(\)\.makeBasis\(liftRight, dockForward, shipNormal\)/);
  assert.match(scene, /walker\.addObstacle\(landingShipObstacle\(shipNormal\)\)/);
  assert.match(scene, /state\.normal\.distanceTo\(shipNormal\) \* RADIUS > 3\.5/);
  assert.match(scene, /duration: 2800/);
  assert.match(scene, /eased \* 56/);
  assert.match(scene, /takeoffTrail\?\.update\(dockedShip\.position, now\)/);
  assert.match(scene, /takeoffTrail\?\.clear\(\)/);
  assert.match(scene, /setEnginePower\(0\.1 \+ eased \* 0\.9\)/);
  const app = fs.readFileSync(path.join(__dirname, "../src/planet/App.jsx"), "utf8");
  assert.match(app, /setLandedWorldId\(next\.id\)/);
  assert.match(app, /useState\(\(\) => fromHash\(\)\?\.id \|\| null\)/);
  const css = fs.readFileSync(path.join(__dirname, "../public/planeta.css"), "utf8");
  assert.match(css, /@media \(max-width: 700px\) \{[\s\S]*?\.pl-modes \{\s*left: auto;\s*right: 10px;\s*top: 50%;\s*transform: translateY\(-50%\);\s*flex-direction: column;/);
});
