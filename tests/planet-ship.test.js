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
  const bytes = fs.readFileSync(path.join(__dirname, "../public/models/josidia03-forebody-v7.glb"));
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  return new GLTFLoader().parseAsync(buffer, "");
}

test("the exterior revision includes separate glazing, intake lips and panel joints", async () => {
  const { scene } = await loadJosidiaShip();
  const meshes = [];
  scene.traverse(part => { if (part.isMesh) meshes.push(part); });
  for (const name of ["Naranja | placas", "Juntas de blindaje", "Titanio claro | borde"]) {
    const part = meshes.find(mesh => mesh.material?.name === `Exterior v4 | ${name}`);
    assert.ok(part?.isMesh, name);
    assert.ok(part.geometry.getAttribute("position").count > 0);
  }
  assert.ok(meshes.some(mesh => /cristal ahumado/i.test(mesh.material?.name)));
});

test("the integrated forebody has framed glass, upper intakes and a closed nose", async () => {
  const THREE = require("three"), { scene } = await loadJosidiaShip();
  const cabin = scene.getObjectByName("Proa_|_superficie_integrada");
  assert.ok(cabin);
  const parts = [];
  cabin.traverse(part => { if (part.isMesh) parts.push(part); });
  assert.ok(parts.length >= 10);
  assert.ok(parts.some(part => /cristal ahumado/i.test(part.material.name)));
  assert.ok(parts.some(part => /marco metalico/i.test(part.material.name)));
  assert.ok(parts.some(part => /Entradas \| interior/i.test(part.material.name)));
  assert.ok(parts.some(part => /estructura inferior/i.test(part.material.name)));
  const bounds = new THREE.Box3().setFromObject(cabin, true);
  assert.ok(bounds.min.z < 4.9 && bounds.max.z > 9.0);
  assert.ok(bounds.min.y < -0.1, "the forebody extends below the cockpit");
});

test("industrial finish uses the reference palette on the detailed ship and flight LOD", async () => {
  const THREE = require("three");
  const palette = require("../lib/ship-palette.cjs");
  const { applyHullFinish } = loadModule("ship-finish.js");
  const asset = await loadJosidiaShip();
  applyHullFinish(asset.scene);
  const materials = new Map();
  asset.scene.traverse(part => {
    if (part.isMesh) for (const mat of [].concat(part.material)) materials.set(mat.name, mat);
  });
  const find = pattern => [...materials.values()].find(mat => pattern.test(mat.name));
  const hull = find(/Naranja \| blindaje ceramico/i);
  const joint = find(/Juntas de blindaje/i);
  const metal = find(/Titanio claro/i);
  assert.equal(hull.color.getHexString(), "d89648");
  assert.equal(hull.roughness, 0.40);
  assert.equal(joint.color.getHexString(), "262320");
  assert.equal(metal.color.getHexString(), "8e9399");
  const lod = JSON.parse(fs.readFileSync(path.join(__dirname, "../public/models/josidia03-flight-lod-forebody-v8.json"), "utf8"));
  const color = new THREE.Color(palette.hull);
  assert.ok(lod.colors.some((r, i) => i % 3 === 0 && Math.abs(r - color.r) < 0.0001 &&
    Math.abs(lod.colors[i + 1] - color.g) < 0.0001 && Math.abs(lod.colors[i + 2] - color.b) < 0.0001));
});

test("ship proportions stay close to the blueprint without stretching the cabin", async () => {
  const THREE = require("three");
  const proportions = require("../lib/ship-proportions.cjs");
  const asset = await loadJosidiaShip();
  const size = new THREE.Box3().setFromObject(asset.scene, true).getSize(new THREE.Vector3());
  assert.ok(Math.abs(size.x * proportions.width / size.z - 14.8 / 18.4) < 0.03);
  assert.ok(Math.abs(size.y * proportions.height / size.z - 5.6 / 18.4) < 0.02);
  assert.ok(Math.abs(proportions.width - proportions.height) < 0.001);
});

test("the shared flight LOD preserves the ship and its four outlets within a bounded budget", () => {
  const lod = JSON.parse(fs.readFileSync(path.join(__dirname, "../public/models/josidia03-flight-lod-forebody-v8.json"), "utf8"));
  assert.equal(lod.positions.length, lod.normals.length);
  assert.equal(lod.positions.length, lod.colors.length);
  assert.ok(lod.indices.length / 3 < 10000);
  assert.equal(lod.outlets.length, 4);
  assert.ok(lod.indices.every(index => Number.isInteger(index) && index * 3 < lod.positions.length));
  assert.ok(lod.outlets.every(outlet => outlet.length === 5 && outlet.every(Number.isFinite)));
});

test("el escudo Parchar se proyecta en ambos costados sin duplicarse", async () => {
  const THREE = require("three");
  const { applyShipInsignia } = loadModule("ship-insignia.js");
  const { scene } = await loadJosidiaShip();
  const texture = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  applyShipInsignia(scene, texture);
  applyShipInsignia(scene, texture);
  const group = scene.getObjectByName("parchar-hull-insignia");
  assert.equal(group.children.length, 4);
  for (const sign of [-1, 1]) {
    const logo = scene.getObjectByName(`parchar-hull-logo-${sign}`);
    assert.ok(logo.geometry.getAttribute("position").count > 0);
    assert.ok(logo.geometry.getAttribute("uv").count > 0);
    assert.equal(logo.material.map, texture);
  }
});

test("the active JOSIDIA03 model loads with PBR glass, hull and retractable gear", async () => {
  const THREE = require("three");
  const { createTravelShip, SHIP_SURFACE_OFFSET } = loadModule("ship-model.js");
  const { RADIUS } = loadModule("spec.js");
  const asset = await loadJosidiaShip(), ship = createTravelShip(asset);
  const model = ship.getObjectByName("parchar-spacecraft-josidia03");
  const materials = [];
  model.traverse(part => { if (part.material) materials.push(part.material); });
  assert.ok(materials.some(m => /cristal ahumado/i.test(m.name) && m.roughness < 0.25));
  assert.ok(materials.some(m => /blindaje ceramico/i.test(m.name) && m.metalness > 0.2));
  const bounds = new THREE.Box3().setFromObject(model);
  const size = bounds.getSize(new THREE.Vector3());
  assert.ok(Math.abs(size.z - 12.8) < 0.03);
  const footprint = ship.userData.collisionFootprint;
  assert.ok(footprint.length > 0 && footprint.length < 200);
  assert.ok(Math.max(...footprint.map(r => r.z + r.halfZ)) >= bounds.max.z);
  assert.ok(Math.min(...footprint.map(r => r.z - r.halfZ)) <= bounds.min.z);
  assert.ok(Math.max(...footprint.map(r => r.x + r.halfX)) >= bounds.max.x);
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
  const exhaust = ship.getObjectByName("spacecraft-comet-exhaust");
  assert.ok(flame);
  assert.equal(exhaust.visible, false);
  assert.equal(exhaust.children.length, 4);
  assert.equal(new Set(exhaust.children.map(outlet => outlet.position.x)).size, 4);
  ship.userData.setEnginePower(1);
  assert.equal(exhaust.visible, true);
  assert.ok(exhaust.children.every(outlet => outlet.children[0].name.startsWith("ship-engine-glow-")));
  assert.ok(gear.every(part => !part.visible));
  ship.userData.setEnginePower(0);
  assert.equal(exhaust.visible, false);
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
  assert.match(source, /josidia03-forebody-v7\.glb/);
  assert.match(source, /createProceduralSpacecraft/);
  assert.match(fs.readFileSync(path.join(__dirname, "../src/planet/scene.js"), "utf8"), /loadTravelShipAsset\(renderer\)/);
});

test("flight comets stay near each traveler and disappear on arrival", () => {
  const THREE = require("three"),
    { createComets } = loadModule("comets.js"),
    scene = new THREE.Scene(),
    camera = new THREE.PerspectiveCamera(),
    comets = createComets(scene, new THREE.Texture()),
    journey = { id: "traveler", from: { id: "a", x: 0, y: 0, z: 0 },
      to: { id: "b", x: 1500, y: 0, z: 0 }, started: 0, ends: 10000 },
    ribbon = scene.getObjectByName("parchar-comet-ribbon"),
    core = scene.children.find((item) => item.isInstancedMesh),
    matrix = new THREE.Matrix4(), head = new THREE.Vector3(), vertex = new THREE.Vector3();
  for (const ownId of ["traveler", "another"]) {
    assert.equal(comets.update([journey], 5000, 0, 0, camera, ownId), 1);
    core.getMatrixAt(0, matrix);
    head.setFromMatrixPosition(matrix);
    const positions = ribbon.geometry.getAttribute("position");
    for (let i = 0; i < 57 * 9; i++) {
      vertex.fromBufferAttribute(positions, i);
      assert.ok(vertex.distanceTo(head) < (ownId === "traveler" ? 115 : 70));
    }
  }
  assert.equal(comets.update([journey], 5000, 0, 0, camera, "traveler", null, () => true), 1);
  assert.equal(ribbon.visible, false, "visible ships do not get a detached second tail");
  assert.equal(comets.update([journey], 10000, 0, 0, camera, "traveler"), 0);
  assert.equal(ribbon.visible, false);
  assert.equal(ribbon.geometry.drawRange.count, 0);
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
  assert.ok(patch.position.x > 0 && patch.position.y > 0);
  const worker = fs.readFileSync(path.join(__dirname, "../public/service-worker.js"), "utf8");
  assert.match(worker, /parchar-uniform-patch\.webp/);
  assert.ok(names.includes("astronaut-elbow-left"));
  assert.ok(names.includes("astronaut-knee-right"));
  assert.ok(names.includes("astronaut-hand-right"));
  assert.ok(avatar.group.getObjectByName("astronaut-helmet").position.y > 1.7);
  assert.equal(avatar.toolAnchor.name, "astronaut-hand-right");
});

test("avatar options include male, female and original models and follow the player", () => {
  const scene = fs.readFileSync(path.join(__dirname, "../src/planet/scene.js"), "utf8"),
    view = fs.readFileSync(path.join(__dirname, "../src/planet/PlanetView.jsx"), "utf8"),
    runtime = fs.readFileSync(path.join(__dirname, "../src/planet/astronaut-runtime.js"), "utf8"),
    canvas = fs.readFileSync(path.join(__dirname, "../src/planet/canvas-planet.js"), "utf8");
  for (const [kind, label] of [
    ["man", "Astronauta hombre"],
    ["woman", "Astronauta mujer"],
    ["classic", "Avatar original"],
  ]) {
    assert.match(view, new RegExp(`\\["${kind}", "${label}"`));
    assert.match(scene, new RegExp(`"${kind}"`));
  }
  assert.match(view, /JSON\.stringify\(\{ avatar: kind \}\)/);
  assert.match(view, /mode: "walk", \.\.\.pose/);
  assert.doesNotMatch(view, /mode: "walk", \.\.\.pose, avatar:/);
  assert.match(scene, /record\.model\.setKind\(avatarKind\)/);
  assert.match(runtime, /variant === "woman"/);
  assert.match(canvas, /setAvatarKind: \(kind\)/);
  assert.match(canvas, /avatarColor\(p\.avatar\)/);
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
  assert.match(scene, /landed && shipAsset \? createTravelShip\(shipAsset, dockedShipScale\) : null/);
  assert.match(scene, /loadTravelShipAsset\(renderer\)/);
  assert.match(scene, /inspectionShip = true/);
  assert.match(scene, /viewLook\.copy\(shipNormal\)\.multiplyScalar\(RADIUS \+ 1\.3\)/);
  assert.match(scene, /applyAxisAngle\(shipNormal, Math\.PI \* 0\.2\)/);
  assert.match(scene, /function boardShip\(\)/);
  assert.match(scene, /function disembarkShip\(\)/);
  assert.match(scene, /function departShip\(onFinish\)/);
  assert.match(scene, /function departShip\(onFinish\)[\s\S]*dockedShip\.visible = true/);
  assert.match(scene, /dockedShipScale = DOCKED_SHIP_SCALE/);
  assert.match(view, /aria-label="Subir a la nave"/);
  assert.match(view, /aria-label="Bajar de la nave"/);
  assert.match(view, /aria-label="Despegar"/);
  assert.doesNotMatch(scene, /createTakeoffTrail|takeoffTrail/);
  assert.match(scene, /dockedShip\.userData\.setEnginePower\(/);
  assert.match(scene, /showFront = frontView/);
  assert.match(view, /Vista frontal del astronauta/);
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
