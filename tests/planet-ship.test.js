/* Copyright (c) JOSIDA. Parchar source attribution. */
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

test("travel ship is a detailed white twin-engine shuttle with a working comet exhaust", () => {
  const { createTravelShip } = loadModule("ship-model.js"),
    ship = createTravelShip(),
    meshes = [],
    flame = ship.getObjectByName("comet-fire-tail"),
    core = ship.getObjectByName("comet-fire-core");
  assert.equal(ship.name, "parchar-twin-engine-shuttle");
  ship.traverse((part) => {
    if (part.isMesh) meshes.push(part);
  });
  assert.ok(meshes.length > 40);
  assert.ok(ship.getObjectByName("spacecraft-main-fuselage").material.color.getHex() > 0xc0c0c0);
  assert.ok(ship.getObjectByName("spacecraft-cockpit-glass").material.color.getHex() < 0x203040);
  assert.ok(!ship.getObjectByName("spacecraft-reference-sprite"));
  for (const name of [
    "spacecraft-main-fuselage",
    "spacecraft-armored-belly",
    "spacecraft-cockpit-glass",
    "spacecraft-cockpit-titanium-rim",
    "spacecraft-wing-left",
    "spacecraft-wing-right",
    "spacecraft-engine-pod-left",
    "spacecraft-engine-pod-right",
    "spacecraft-rear-entry",
    "spacecraft-boarding-ramp",
    "spacecraft-engine-casing",
    "spacecraft-engine-nozzle",
    "spacecraft-landing-leg-left",
    "spacecraft-landing-leg-right",
    "spacecraft-landing-leg-rear",
  ])
    assert.ok(ship.getObjectByName(name), `missing 3D ship part ${name}`);
  assert.ok(flame?.isMesh && core?.isMesh);
  assert.ok(flame.geometry.getAttribute("color"));
  assert.ok(flame.geometry.index.count > 1000);
  assert.equal(ship.userData.enginePower, 0);
  assert.equal(flame.parent.visible, false);
  assert.equal(ship.getObjectByName("spacecraft-boarding-ramp").visible, true);
  assert.equal(ship.getObjectByName("spacecraft-landing-leg-left").visible, true);
  ship.userData.setEnginePower(1);
  assert.equal(ship.userData.enginePower, 1);
  assert.equal(flame.parent.visible, true);
  assert.ok(flame.parent.scale.z > 1);
  assert.equal(ship.getObjectByName("spacecraft-boarding-ramp").visible, false);
  assert.equal(ship.getObjectByName("spacecraft-landing-leg-left").visible, false);
  assert.ok(ship.getObjectByName("spacecraft-nozzle-igniter").material.opacity > 0);
});

test("takeoff leaves a bounded glowing trail along the ship path", () => {
  const THREE = require("three"),
    { createTakeoffTrail } = loadModule("takeoff-trail.js"),
    scene = new THREE.Scene(),
    trail = createTakeoffTrail(scene);
  assert.equal(trail.mesh.visible, false);
  assert.equal(trail.head.visible, false);
  for (let i = 0; i < 37; i++)
    trail.update(new THREE.Vector3(0, i * 3, 0), i * 100);
  assert.equal(trail.mesh.visible, true);
  assert.equal(trail.head.visible, true);
  assert.equal(trail.head.name, "ship-takeoff-comet-head");
  assert.equal(trail.mesh.count, 36);
  assert.equal(trail.mesh.frustumCulled, false);
  trail.clear();
  assert.equal(trail.mesh.visible, false);
  assert.equal(trail.head.visible, false);
  assert.equal(trail.mesh.count, 0);
});

test("planet avatars use the detailed orange astronaut suit from front and back", () => {
  const { makeExplorer } = loadModule("models.js"),
    avatar = makeExplorer(),
    names = [];
  avatar.group.traverse((item) => names.push(item.name));
  assert.equal(avatar.group.name, "parchar-astronaut");
  assert.ok(names.includes("astronaut-helmet"));
  assert.ok(names.includes("astronaut-visor"));
  assert.ok(names.includes("astronaut-backpack-shell"));
  assert.ok(names.includes("astronaut-backpack-panel"));
  assert.ok(names.includes("astronaut-antenna"));
  assert.ok(names.includes("parchar-uniform-patch-backing"));
  const patch = avatar.group.getObjectByName("parchar-uniform-patch");
  assert.ok(patch?.isMesh);
  assert.equal(patch.userData.textureUrl, "/assets/parchar-uniform-patch.webp");
  assert.equal(patch.rotation.y, Math.PI);
  assert.ok(patch.geometry.parameters.radius > 0.07);
  assert.ok(patch.position.x < 0 && patch.position.y > 0);
  const worker = fs.readFileSync(path.join(__dirname, "../public/service-worker.js"), "utf8");
  assert.match(worker, /parchar-uniform-patch\.webp/);
  assert.ok(names.includes("astronaut-elbow-left"));
  assert.ok(names.includes("astronaut-knee-right"));
  assert.ok(names.includes("astronaut-hand-right"));
  assert.ok(avatar.group.getObjectByName("astronaut-helmet").position.y > 1.7);
  assert.ok(avatar.group.getObjectByName("astronaut-backpack-shell").material.color.getHex() < 0x606060);
  assert.equal(avatar.toolAnchor.name, "astronaut-hand-right");
  assert.ok(avatar.group.children.length < 36);
});

test("astronaut walk cycle uses measured human-like limb motion", () => {
  const { makeExplorer } = loadModule("models.js"),
    avatar = makeExplorer(),
    torso = avatar.group.getObjectByName("astronaut-torso"),
    left = avatar.group.getObjectByName("astronaut-knee-left"),
    right = avatar.group.getObjectByName("astronaut-knee-right"),
    leftLeg = avatar.group.getObjectByName("astronaut-leg-left"),
    leftArm = avatar.group.getObjectByName("astronaut-arm-left");
  assert.ok(left && right);
  avatar.animate(0.2, 3.2);
  assert.notEqual(left.parent.rotation.x, 0);
  assert.notEqual(torso.rotation.x, 0);
  assert.ok(Math.abs(torso.rotation.z) < 0.04);
  assert.ok(Math.abs(avatar.arms[0].rotation.x) < 0.2);
  assert.notEqual(Math.sign(leftLeg.rotation.x), Math.sign(leftArm.rotation.x));
});

test("landing controls keep the vessel visible and support board, disembark and takeoff", () => {
  const scene = fs.readFileSync(path.join(__dirname, "../src/planet/scene.js"), "utf8"),
    view = fs.readFileSync(path.join(__dirname, "../src/planet/PlanetView.jsx"), "utf8");
  assert.match(scene, /landed \? createTravelShip\(\) : null/);
  assert.match(scene, /function boardShip\(\)/);
  assert.match(scene, /function disembarkShip\(\)/);
  assert.match(scene, /function departShip\(onFinish\)/);
  assert.match(scene, /dockedShip\.visible = true/);
  assert.match(scene, /function departShip\(onFinish\)[\s\S]*?dockedShip\.visible = false/);
  assert.match(view, /aria-label="Nave aterrizada"/);
  assert.match(view, />\s*Subir\s*</);
  assert.match(view, />\s*Bajar\s*</);
  assert.match(view, />\s*Despegar\s*</);
  assert.match(scene, /chooseLandingNormal\(layout\)/);
  assert.match(scene, /dockedShip\.scale\.setScalar\(dockedShipScale\)/);
  assert.match(scene, /dockedShipScale = small \? 0\.72 : 0\.92/);
  assert.match(scene, /part\.isMesh \|\| part\.isSprite/);
  assert.match(scene, /let mode = landed \? "walk" : "orbit"/);
  assert.match(scene, /if \(landed && walker\.locate\(dockNormal\.toArray\(\)\)\)/);
  assert.match(scene, /if \(landed\) \{\s*orbit\.enabled = false;\s*walkCamera\(\);\s*camera\.position\.copy\(targetEye\)/);
  assert.match(scene, /liftBasis = new THREE\.Matrix4\(\)\.makeBasis\(liftRight, dockForward, shipNormal\)/);
  assert.match(scene, /walker\.addObstacle\(landingShipObstacle\(shipNormal, dockedShipScale\)\)/);
  assert.match(scene, /state\.normal\.distanceTo\(shipNormal\) \* RADIUS > 3\.5/);
  assert.match(scene, /shipApproach = true/);
  assert.match(scene, /approachDistance <= 3\.25/);
  assert.match(scene, /move\.x = THREE\.MathUtils\.clamp\(-angle/);
  assert.match(scene, /onShipPhase\("nearby"\)/);
  assert.match(view, /Caminando hacia la nave/);
  assert.match(scene, /walker\.locate\(shipNormal\.toArray\(\), 0\.46\)/);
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

test("walker can place the astronaut at a clear custom distance from the ship", () => {
  const THREE = require("three"),
    { createWalker } = loadModule("physics.js"),
    walker = createWalker(),
    shipNormal = new THREE.Vector3(0, 1, 0);
  assert.equal(walker.locate(shipNormal.toArray(), 0.46), true);
  const state = walker.step(1 / 60, { x: 0, y: 0 }, false),
    angle = Math.acos(THREE.MathUtils.clamp(state.normal.dot(shipNormal), -1, 1));
  assert.ok(Math.abs(angle - 0.46) < 0.02);
});
