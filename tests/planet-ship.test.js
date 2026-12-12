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

test("travel ship uses the supplied spacecraft model unchanged with a comet exhaust", () => {
  const THREE = require("three"),
    { createTravelShip, SHIP_SURFACE_OFFSET } = loadModule("ship-model.js"),
    source = new THREE.Group(),
    sourceMaterial = new THREE.MeshStandardMaterial({ color: "#cc5522", roughness: 0.35 }),
    hull = new THREE.Mesh(new THREE.BoxGeometry(8, 2, 10), sourceMaterial),
    landingGear = new THREE.Group();
  hull.name = "Fuselaje_Principal";
  source.add(hull);
  landingGear.name = "Tren_Aterrizaje_Trasero_Izquierdo";
  landingGear.add(new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.6, 0.2), sourceMaterial));
  source.add(landingGear);

  const ship = createTravelShip({ scene: source }),
    model = ship.getObjectByName("parchar-spacecraft-glb"),
    flame = ship.getObjectByName("comet-fire-tail"),
    core = ship.getObjectByName("comet-fire-core"),
    head = ship.getObjectByName("comet-fire-head");
  assert.equal(ship.name, "parchar-user-spacecraft");
  assert.ok(model && model !== source);
  assert.ok(ship.getObjectByName("Fuselaje_Principal"));
  assert.notEqual(ship.getObjectByName("Fuselaje_Principal").material.color.getHex(), 0xffffff);
  assert.ok(flame?.isMesh && core?.isMesh && head?.isMesh);
  assert.ok(flame.geometry.getAttribute("color"));
  assert.ok(flame.geometry.index.count > 1000);
  assert.equal(ship.userData.enginePower, 0);
  assert.equal(flame.parent.visible, false);
  assert.ok(Math.abs(ship.position.y) < 1e-6);
  assert.ok(Math.abs(SHIP_SURFACE_OFFSET - 1.3) < 1e-6);
  assert.ok(ship.userData.modelScale > 0);
  ship.updateMatrixWorld(true);
  assert.ok(new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3()).z >= 8.5);
  ship.userData.setEnginePower(1);
  assert.equal(ship.userData.enginePower, 1);
  assert.equal(flame.parent.visible, true);
  assert.ok(flame.parent.scale.z > 1);
  assert.equal(ship.getObjectByName("Tren_Aterrizaje_Trasero_Izquierdo").visible, false);
  ship.userData.setEnginePower(0);
  assert.equal(ship.getObjectByName("Tren_Aterrizaje_Trasero_Izquierdo").visible, true);
});

test("approved spacecraft GLB keeps its geometry, materials and cached model name", () => {
  const root = path.resolve(__dirname, ".."),
    model = fs.readFileSync(path.join(root, "public/models/parchar-spacecraft.glb")),
    worker = fs.readFileSync(path.join(root, "public/service-worker.js"), "utf8"),
    hash = require("node:crypto").createHash("sha256").update(model).digest("hex");
  assert.equal(model.toString("utf8", 0, 4), "glTF");
  assert.equal(model.readUInt32LE(4), 2);
  assert.equal(model.readUInt32LE(8), model.length);
  assert.equal(hash, "c30dcb844f1ea0a108a1d1cee483e4934aff95d513d6e8fea6a58c54b3d44d9e");
  const jsonLength = model.readUInt32LE(12),
    asset = JSON.parse(model.toString("utf8", 20, 20 + jsonLength)),
    names = asset.nodes.map(({ name }) => name);
  for (const name of [
    "Caza_Estelar_Root",
    "Fuselaje_Principal",
    "Cupula_Cabina_Marco",
    "Cupula_Cabina_Cristal",
    "Motor_Izquierdo",
    "Motor_Derecho",
    "Ala_Izquierda",
    "Ala_Derecha",
    "Tren_Aterrizaje_Delantero",
  ])
    assert.ok(names.includes(name), `missing imported spacecraft node ${name}`);
  assert.ok(asset.materials.length >= 2);
  assert.ok(asset.materials[0].pbrMetallicRoughness.baseColorTexture);
  assert.equal((asset.animations || []).length, 0);
  assert.match(worker, /parchar-shell-v278/);
  assert.match(worker, /models\/parchar-spacecraft\.glb/);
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
  assert.match(scene, /landed && shipAsset \? createTravelShip\(shipAsset\) : null/);
  assert.match(scene, /loadTravelShipAsset\(\)/);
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
  assert.match(scene, /dockedShipScale = small \? 0\.86 : 1/);
  assert.match(scene, /distance = landed \? 6\.5 : 5\.4/);
  assert.match(scene, /part\.isMesh \|\| part\.isSprite/);
  assert.match(scene, /let mode = landed \? "walk" : "orbit"/);
  assert.match(scene, /if \(landed && dockedShip && walker\.locate\(dockNormal\.toArray\(\)\)\)/);
  assert.match(scene, /if \(landed\) \{\s*orbit\.enabled = false;\s*walkCamera\(\);\s*camera\.position\.copy\(targetEye\)/);
  assert.match(scene, /liftBasis = new THREE\.Matrix4\(\)\.makeBasis\(liftRight, dockForward, shipNormal\)/);
  assert.match(scene, /walker\.addObstacle\(landingShipObstacle\(shipNormal, dockedShipScale\)\)/);
  assert.match(scene, /state\.normal\.distanceTo\(shipNormal\) \* RADIUS > 4\.2/);
  assert.match(scene, /shipApproach = true/);
  assert.match(scene, /approachDistance <= 3\.9/);
  assert.match(scene, /move\.x = THREE\.MathUtils\.clamp\(-angle/);
  assert.match(scene, /onShipPhase\("nearby"\)/);
  assert.match(view, /Caminando hacia la nave/);
  assert.match(scene, /shipNormal\.copy\(dockNormal\)/);
  assert.match(scene, /walker\.locate\(shipNormal\.toArray\(\), 0\.46\)/);
  assert.match(scene, /duration: 2800/);
  assert.match(scene, /SHIP_SURFACE_OFFSET \* dockedShipScale \+ eased \* 56/);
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
