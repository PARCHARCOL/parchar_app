/* Copyright (c) JOSIDIA. Parchar source attribution. */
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

test("JOSIDIA attribution keeps the pre-commit interpreter line first", () => {
  const root = path.resolve(__dirname, ".."),
    hook = fs.readFileSync(path.join(root, ".githooks/pre-commit"), "utf8"),
    governance = fs.readFileSync(path.join(root, "scripts/project-governance.js"), "utf8");
  assert.match(hook, /^#!\/bin\/sh\r?\n# Copyright \(c\) JOSIDIA/);
  assert.match(governance, /file === "\.githooks\/pre-commit"/);
});

test("the active ship is procedural, detailed, and no longer loads the blurry GLB", async () => {
  const THREE = require("three"),
    { createTravelShip, loadTravelShipAsset, SHIP_SURFACE_OFFSET, SHIP_NOSE_PITCH } =
      loadModule("ship-model.js"),
    asset = await loadTravelShipAsset(),
    ship = createTravelShip(asset),
    model = ship.getObjectByName("parchar-spacecraft-procedural-model"),
    names = [];
  ship.traverse((part) => names.push(part.name));
  assert.equal(asset.scene.name, "pg0847-procedural-metal-spacecraft");
  assert.equal(ship.userData.procedural, true);
  assert.ok(model && model !== asset.scene);
  assert.ok(names.includes("pressure-hull"));
  assert.ok(names.includes("starboard-swept-wing"));
  assert.ok(names.includes("port-swept-wing"));
  assert.ok(names.includes("cockpit-blue-glass"));
  assert.ok(names.includes("cockpit-side-frame--0.955"));
  assert.ok(names.includes("nose-viewport-glass"));
  assert.ok(names.includes("wing-panel-seam-1-0"));
  assert.ok(names.includes("nacelle-nozzle-inner-1"));
  assert.ok(names.includes("landing-foot-delantera"));
  assert.ok(names.filter((name) => name.startsWith("Tobera trasera ")).length === 4);

  const canopy = ship.getObjectByName("cockpit-blue-glass"),
    hull = ship.getObjectByName("pressure-hull"),
    bounds = new THREE.Box3().setFromObject(model),
    size = bounds.getSize(new THREE.Vector3()),
    flame = ship.getObjectByName("comet-fire-tail"),
    gear = ship.getObjectByName("Pata delantera"),
    exhaust = ship.getObjectByName("spacecraft-comet-exhaust");
  assert.equal(canopy.material.isMeshPhysicalMaterial, true);
  assert.equal(canopy.material.clearcoat, 1);
  assert.equal(canopy.material.color.getHexString(), "39788b");
  assert.ok(canopy.geometry.getAttribute("position").count > 500);
  assert.ok(hull.geometry.getAttribute("normal").count > 7000);
  assert.equal(hull.castShadow, true);
  assert.ok(size.z > size.x);
  assert.ok(Math.abs(size.z - 12.8) < 0.02);
  assert.ok(Math.abs(size.x - 12.8 / 1.35) < 0.03);
  assert.ok(size.y > 2.08 * 1.45);
  assert.ok(Math.abs(bounds.min.y + SHIP_SURFACE_OFFSET) < 0.02);
  assert.ok(Math.abs(ship.userData.nosePitch - SHIP_NOSE_PITCH) < 1e-6);
  assert.ok(exhaust.position.z < -4);
  assert.equal(flame.parent.visible, false);
  assert.equal(ship.userData.enginePower, 0);
  assert.ok(gear?.isGroup && gear.visible);
  ship.userData.setEnginePower(1);
  assert.equal(ship.userData.enginePower, 1);
  assert.equal(flame.parent.visible, true);
  assert.ok(flame.parent.scale.z > 1);
  assert.equal(gear.visible, false);
  ship.userData.setEnginePower(0);
  assert.equal(gear.visible, true);

  const modelSource = fs.readFileSync(path.join(__dirname, "../src/planet/ship-model.js"), "utf8"),
    proceduralSource = fs.readFileSync(path.join(__dirname, "../src/planet/procedural-ship.js"), "utf8");
  assert.match(modelSource, /createProceduralSpacecraft\(\)/);
  assert.doesNotMatch(modelSource, /GLTFLoader|parchar-spacecraft-trellis\.glb/);
  assert.match(proceduralSource, /MeshPhysicalMaterial/);
  assert.match(proceduralSource, /createCanopyGeometry/);
});

test("the spacecraft model keeps a balanced hull span, readable glazing, and native panel seams", async () => {
  const THREE = require("three"),
    { createTravelShip, loadTravelShipAsset, SHIP_MODEL_LENGTH } = loadModule("ship-model.js"),
    { SHIP_LENGTH_TO_WINGSPAN } = loadModule("spec.js"),
    ship = createTravelShip(await loadTravelShipAsset()),
    model = ship.getObjectByName("parchar-spacecraft-procedural-model"),
    size = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3()),
    wingSeams = [];
  ship.traverse((part) => {
    if (part.name.startsWith("wing-panel-seam")) wingSeams.push(part);
  });
  assert.equal(SHIP_MODEL_LENGTH, 12.8);
  assert.equal(SHIP_LENGTH_TO_WINGSPAN, 1.35);
  assert.ok(Math.abs(size.z / size.x - 1.35) < 0.01);
  assert.ok(wingSeams.length >= 8);
  assert.ok(wingSeams.every((line) => line.geometry.getAttribute("position").count >= 40));
  assert.match(fs.readFileSync(path.join(__dirname, "../src/planet/scene.js"), "utf8"), /loadTravelShipAsset\(renderer\)/);
});

test("takeoff keeps a short-lived comet instead of a persistent route line", () => {
  const THREE = require("three"),
    { createTakeoffTrail } = loadModule("takeoff-trail.js"),
    source = fs.readFileSync(path.join(__dirname, "../src/planet/takeoff-trail.js"), "utf8"),
    scene = new THREE.Scene(),
    trail = createTakeoffTrail(scene);
  assert.equal(trail.mesh.visible, false);
  assert.equal(trail.head.visible, false);
  trail.update(new THREE.Vector3(0, 0, 0));
  for (let i = 1; i < 37; i++)
    trail.update(new THREE.Vector3(0, i * 3, 0));
  assert.equal(trail.mesh.visible, true);
  assert.equal(trail.head.visible, true);
  assert.equal(trail.mesh.scale.y, 108);
  assert.equal(trail.mesh.children.length, 2);
  assert.equal(trail.mesh.children[0].geometry.type, "CylinderGeometry");
  assert.match(source, /new THREE\.CylinderGeometry\(0\.52, 0\.006, 1, 24, 1, true\)/);
  assert.doesNotMatch(source, /InstancedMesh|SAMPLE_INTERVAL_MS/);
  trail.clear();
  assert.equal(trail.mesh.visible, false);
  assert.equal(trail.head.visible, false);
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
  assert.equal(avatar.toolAnchor.name, "astronaut-hand-right");
});

test("astronaut walk cycle uses measured human-like limb motion", () => {
  const { makeExplorer } = loadModule("models.js"),
    avatar = makeExplorer(),
    torso = avatar.group.getObjectByName("astronaut-torso"),
    left = avatar.group.getObjectByName("astronaut-knee-left"),
    leftLeg = avatar.group.getObjectByName("astronaut-leg-left"),
    leftArm = avatar.group.getObjectByName("astronaut-arm-left");
  avatar.animate(0.2, 3.2);
  assert.notEqual(left.parent.rotation.x, 0);
  assert.notEqual(torso.rotation.x, 0);
  assert.ok(Math.abs(torso.rotation.z) < 0.04);
  assert.notEqual(Math.sign(leftLeg.rotation.x), Math.sign(leftArm.rotation.x));
});

test("landing controls keep the vessel visible and support board, disembark and takeoff", () => {
  const scene = fs.readFileSync(path.join(__dirname, "../src/planet/scene.js"), "utf8"),
    view = fs.readFileSync(path.join(__dirname, "../src/planet/PlanetView.jsx"), "utf8");
  assert.match(scene, /landed && shipAsset \? createTravelShip\(shipAsset\) : null/);
  assert.match(scene, /loadTravelShipAsset\(renderer\)/);
  assert.match(scene, /inspectionShip = true/);
  assert.match(scene, /viewLook\.copy\(shipNormal\)\.multiplyScalar\(RADIUS \+ 1\.3\)/);
  assert.match(scene, /applyAxisAngle\(shipNormal, Math\.PI \* 0\.2\)/);
  assert.match(scene, /function boardShip\(\)/);
  assert.match(scene, /function disembarkShip\(\)/);
  assert.match(scene, /function departShip\(onFinish\)/);
  assert.match(scene, /function departShip\(onFinish\)[\s\S]*dockedShip\.visible = true/);
  assert.match(scene, /dockedShipScale = 1/);
  assert.match(view, /aria-label="Subir a la nave"/);
  assert.match(view, /aria-label="Bajar de la nave"/);
  assert.match(view, /aria-label="Despegar"/);
  assert.match(scene, /takeoffTrail\?\.update\(dockedShip\.position\)/);
  assert.match(scene, /takeoffTrail\?\.clear\(\)/);
  const takeoffTrail = fs.readFileSync(path.join(__dirname, "../src/planet/takeoff-trail.js"), "utf8");
  assert.match(
    takeoffTrail,
    /new THREE\.CylinderGeometry\(0\.52, 0\.006, 1, 24, 1, true\)/,
  );
  assert.doesNotMatch(takeoffTrail, /InstancedMesh|SAMPLE_INTERVAL_MS/);
});

test("walker can place the astronaut at a clear custom distance from the ship", () => {
  const THREE = require("three"),
    { createWalker } = loadModule("physics.js"),
    { landingShipObstacle } = loadModule("layout.js"),
    walker = createWalker(),
    shipNormal = new THREE.Vector3(0, 1, 0);
  walker.addObstacle(landingShipObstacle(shipNormal));
  assert.equal(walker.locate(shipNormal.toArray(), 0.55), true);
  const state = walker.step(1 / 60, { x: 0, y: 0 }, false),
    angle = Math.acos(THREE.MathUtils.clamp(state.normal.dot(shipNormal), -1, 1));
  assert.ok(Math.abs(angle - 0.55) < 0.02);
  assert.ok(state.normal.distanceTo(shipNormal) * 18 > 4.01);
});
