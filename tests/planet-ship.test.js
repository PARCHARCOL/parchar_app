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

async function loadJosidiaShip() {
  const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
  const bytes = fs.readFileSync(path.join(__dirname, "../public/models/josidia03-exploracion-v1.glb"));
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  return new GLTFLoader().parseAsync(buffer, "");
}

test("the active JOSIDIA03 model loads with PBR glass, hull and retractable gear", async () => {
  const THREE = require("three");
  const { createTravelShip, SHIP_SURFACE_OFFSET } = loadModule("ship-model.js");
  const { RADIUS } = loadModule("spec.js");
  const asset = await loadJosidiaShip(), ship = createTravelShip(asset);
  const model = ship.getObjectByName("parchar-spacecraft-josidia03");
  const materials = [];
  model.traverse(part => { if (part.material) materials.push(part.material); });
  assert.ok(materials.some(m => /vidrio blindado oliva/i.test(m.name) && m.roughness < 0.2));
  assert.ok(materials.some(m => /blindaje ceramico/i.test(m.name) && m.metalness > 0.2));
  const bounds = new THREE.Box3().setFromObject(model);
  const size = bounds.getSize(new THREE.Vector3());
  assert.ok(Math.abs(size.z - 12.8) < 0.03);
  const gear = [];
  model.traverse(part => { if (part.isMesh && /^Pata/i.test(part.name)) gear.push(part); });
  assert.ok(gear.length > 0);
  model.updateWorldMatrix(true, true);
  const gaps = { front: Infinity, rear: Infinity };
  const point = new THREE.Vector3();
  for (const part of gear) {
    const positions = part.geometry.getAttribute("position");
    for (let i = 0; i < positions.count; i++) {
      point.fromBufferAttribute(positions, i).applyMatrix4(part.matrixWorld);
      const gap = Math.hypot(point.x, RADIUS + SHIP_SURFACE_OFFSET + point.y, point.z) - RADIUS;
      const end = point.z > 4 ? "front" : "rear";
      gaps[end] = Math.min(gaps[end], gap);
    }
  }
  assert.ok(Math.abs(gaps.front) < 0.03, "front foot touches the planet");
  assert.ok(Math.abs(gaps.rear) < 0.03, "rear feet touch the planet");
  const flame = ship.getObjectByName("comet-fire-tail");
  assert.equal(flame.parent.visible, false);
  ship.userData.setEnginePower(1);
  assert.equal(flame.parent.visible, true);
  assert.ok(gear.every(part => !part.visible));
  ship.userData.setEnginePower(0);
  assert.ok(gear.every(part => part.visible));
});

test("the active ship uses the versioned model and preserves its proportions", async () => {
  const THREE = require("three");
  const { createTravelShip, SHIP_MODEL_LENGTH } = loadModule("ship-model.js");
  const asset = await loadJosidiaShip();
  const original = new THREE.Box3().setFromObject(asset.scene).getSize(new THREE.Vector3());
  const ship = createTravelShip(asset);
  const model = ship.getObjectByName("parchar-spacecraft-josidia03");
  assert.equal(SHIP_MODEL_LENGTH, 12.8);
  assert.ok(Math.abs(model.scale.x - model.scale.y) < 1e-8);
  assert.ok(Math.abs(model.scale.z - model.scale.y) < 1e-8);
  assert.ok(original.z > original.x);
  const source = fs.readFileSync(path.join(__dirname, "../src/planet/ship-model.js"), "utf8");
  assert.match(source, /GLTFLoader/);
  assert.match(source, /josidia03-exploracion-v1\.glb/);
  assert.match(source, /createProceduralSpacecraft/);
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
