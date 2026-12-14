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

test("travel ship aligns reconstructed X-axis geometry with exhaust and retractable gear", () => {
  const THREE = require("three"),
    {
      createTravelShip,
      SHIP_SURFACE_OFFSET,
      SHIP_NOSE_PITCH,
      SHIP_VERTICAL_SCALE,
    } = loadModule("ship-model.js"),
    source = new THREE.Group(),
    sourceMaterial = new THREE.MeshStandardMaterial({ color: "#cc5522", roughness: 0.35 }),
    hull = new THREE.Mesh(new THREE.BoxGeometry(10, 3, 4), sourceMaterial),
    landingGear = new THREE.Group(),
    leftNozzle = new THREE.Object3D(),
    rightNozzle = new THREE.Object3D();
  hull.name = "fuselaje principal";
  source.add(hull);
  landingGear.name = "pata trasera -1";
  landingGear.add(new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.6, 0.2), sourceMaterial));
  source.add(landingGear);
  leftNozzle.name = "tobera trasera -1";
  leftNozzle.position.set(4.8, -0.5, 1.2);
  rightNozzle.name = "tobera trasera 1";
  rightNozzle.position.set(4.8, 0.5, 1.2);
  source.add(leftNozzle, rightNozzle);

  const ship = createTravelShip({ scene: source }),
    model = ship.getObjectByName("parchar-spacecraft-glb"),
    flame = ship.getObjectByName("comet-fire-tail"),
    core = ship.getObjectByName("comet-fire-core"),
    head = ship.getObjectByName("comet-fire-head");
  assert.equal(ship.name, "parchar-user-spacecraft");
  assert.ok(model && model !== source);
  assert.ok(ship.getObjectByName("fuselaje principal"));
  assert.notEqual(ship.getObjectByName("fuselaje principal").material.color.getHex(), 0xffffff);
  assert.equal(ship.getObjectByName("fuselaje principal").castShadow, false);
  assert.equal(ship.getObjectByName("fuselaje principal").receiveShadow, false);
  assert.ok(flame?.isMesh && core?.isMesh && head?.isMesh);
  assert.ok(flame.geometry.getAttribute("color"));
  assert.ok(flame.geometry.index.count > 1000);
  assert.equal(ship.userData.enginePower, 0);
  assert.equal(flame.parent.visible, false);
  assert.ok(Math.abs(ship.position.y) < 1e-6);
  assert.ok(Math.abs(SHIP_SURFACE_OFFSET - 1.3) < 1e-6);
  assert.ok(Math.abs(ship.userData.nosePitch - SHIP_NOSE_PITCH) < 1e-6);
  assert.equal(ship.userData.verticalScale, 1);
  assert.equal(SHIP_VERTICAL_SCALE, 1);
  assert.ok(new THREE.Vector3(-1, 0, 0).applyQuaternion(model.quaternion).y > 0);
  assert.ok(Math.abs(flame.parent.rotation.x + SHIP_NOSE_PITCH) < 1e-6);
  assert.ok(ship.userData.modelScale > 0);
  ship.updateMatrixWorld(true);
  const modelSize = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
  assert.ok(modelSize.z >= 8.5);
  assert.ok(modelSize.z > modelSize.x);
  assert.ok(Math.abs(modelSize.z - 12.8) < 0.01);
  assert.ok(Math.abs(modelSize.x - 12.8 / 1.35) < 0.01);
  assert.ok(Math.abs(modelSize.z / modelSize.x - 1.35) < 0.08);
  assert.ok(modelSize.y > modelSize.z * 0.2);
  assert.ok(modelSize.y < modelSize.z * 0.45);
  assert.ok(Math.abs(model.parent.scale.y - 1) < 1e-6);
  assert.ok(Math.abs(new THREE.Box3().setFromObject(model).min.y + SHIP_SURFACE_OFFSET) < 1e-5);
  const noseDeck = ship.getObjectByName("pg0847-armored-nose-deck"),
    hullPanelLines = ship.getObjectByName("pg0847-hull-panel-seams"),
    hullPanelEdges = ship.getObjectByName("pg0847-hull-panel-edge-highlights"),
    forwardPanelLines = ship.getObjectByName("pg0847-hull-forward-panel-seams"),
    forwardPanelEdges = ship.getObjectByName("pg0847-hull-forward-panel-edges"),
    undersidePanelLines = ship.getObjectByName("pg0847-hull-underside-panel-seams"),
    undersidePanelEdges = ship.getObjectByName("pg0847-hull-underside-panel-edges"),
    cockpitRoof = ship.getObjectByName("pg0847-sealed-cockpit-armored-roof"),
    cockpitCenter = ship.getObjectByName("pg0847-sealed-cockpit-center-armor"),
    cockpitSideLeft = ship.getObjectByName("pg0847-sealed-cockpit-side-window-left"),
    cockpitSideRight = ship.getObjectByName("pg0847-sealed-cockpit-side-window-right"),
    cockpitRimLeft = ship.getObjectByName("pg0847-sealed-cockpit-window-rim-left"),
    cockpitGasketLeft = ship.getObjectByName("pg0847-sealed-cockpit-window-gasket-left"),
    cockpitFront = ship.getObjectByName("pg0847-sealed-cockpit-front-armor"),
    cockpitFrontBounds = new THREE.Box3().setFromObject(
      ship.getObjectByName("pg0847-sealed-cockpit-front-frame"),
    ),
    cockpitViewport = ship.getObjectByName("pg0847-sealed-cockpit-front-viewport-left"),
    cockpitFastener = ship.getObjectByName("pg0847-cockpit-edge-fastener-1"),
    cockpitBounds = new THREE.Box3().setFromObject(
      ship.getObjectByName("pg0847-sealed-cockpit-orange-shell"),
    );
  assert.ok(noseDeck?.isMesh && noseDeck.geometry.getAttribute("position").count >= 180);
  assert.ok(hullPanelLines?.isMesh && hullPanelLines.geometry.getAttribute("position").count > 300);
  assert.ok(hullPanelEdges?.isMesh && hullPanelEdges.geometry.getIndex().count > 300);
  assert.ok(forwardPanelLines?.isMesh && forwardPanelLines.geometry.getIndex().count > 100);
  assert.ok(forwardPanelEdges?.isMesh && forwardPanelEdges.geometry.getIndex().count > 100);
  assert.ok(undersidePanelLines?.isMesh && undersidePanelLines.geometry.getIndex().count > 100);
  assert.ok(undersidePanelEdges?.isMesh && undersidePanelEdges.geometry.getIndex().count > 100);
  assert.equal(hullPanelLines.castShadow, false);
  assert.equal(hullPanelEdges.receiveShadow, false);
  assert.ok(cockpitRoof?.isMesh && cockpitCenter?.isMesh && cockpitFront?.isMesh);
  assert.ok(cockpitSideLeft?.isMesh && cockpitSideRight?.isMesh && cockpitViewport?.isMesh);
  assert.ok(cockpitRimLeft?.isMesh && cockpitGasketLeft?.isMesh && cockpitFastener?.isMesh);
  assert.ok(cockpitBounds.getSize(new THREE.Vector3()).x > 3.3);
  assert.ok(
    new THREE.Box3().setFromObject(cockpitSideLeft).getSize(new THREE.Vector3()).x > 0.3,
  );
  assert.ok(new THREE.Box3().setFromObject(cockpitFront).min.z > 0);
  assert.ok(cockpitFrontBounds.min.y > 1.1 && cockpitFrontBounds.max.y < 2.05);
  assert.equal(cockpitRoof.material.transparent, false);
  assert.equal(cockpitCenter.material.transparent, false);
  assert.equal(cockpitFront.material.transparent, false);
  assert.equal(cockpitSideLeft.material.isMeshPhysicalMaterial, true);
  assert.equal(cockpitSideLeft.material.transparent, false);
  assert.equal(cockpitSideLeft.material.clearcoat, 1);
  assert.equal(cockpitSideLeft.material.opacity, 1);
  assert.equal(cockpitViewport.material.opacity, 1);
  assert.equal(ship.getObjectByName("pg0847-raised-canopy-frame"), undefined);
  assert.equal(ship.getObjectByName("pg0847-smoked-canopy-glass"), undefined);
  assert.equal(ship.getObjectByName("pg0847-cockpit-seat-back"), undefined);
  assert.equal(ship.getObjectByName("pg0847-cockpit-flight-console"), undefined);
  assert.equal(ship.getObjectByName("pg0847-forward-cockpit-glass"), undefined);
  assert.equal(ship.getObjectByName("pg0847-forward-cockpit-monitor"), undefined);
  assert.equal(ship.getObjectByName("pg0847-vector-core-left"), undefined);
  assert.equal(ship.getObjectByName("pg0847-intake-left-armored-rim"), undefined);
  assert.equal(ship.getObjectByName("pg0847-intake-right-armored-rim"), undefined);
  const exhaust = ship.getObjectByName("spacecraft-comet-exhaust");
  assert.ok(exhaust.position.z < -4);
  ship.userData.setEnginePower(1);
  assert.equal(ship.userData.enginePower, 1);
  assert.equal(flame.parent.visible, true);
  assert.ok(flame.parent.scale.z > 1);
  assert.equal(ship.getObjectByName("pata trasera -1").visible, false);
  ship.userData.setEnginePower(0);
  assert.equal(ship.getObjectByName("pata trasera -1").visible, true);
});

test("the source GLB keeps its high-resolution maps while the original PG-0847 stays preserved", async () => {
  const root = path.resolve(__dirname, ".."),
    model = fs.readFileSync(path.join(root, "public/models/parchar-spacecraft-trellis.glb")),
    original = fs.readFileSync(path.join(root, "public/models/parchar-spacecraft.glb")),
    worker = fs.readFileSync(path.join(root, "public/service-worker.js"), "utf8"),
    planetPage = fs.readFileSync(path.join(root, "public/planeta.html"), "utf8"),
    creativePage = fs.readFileSync(path.join(root, "public/creative.html"), "utf8"),
    precache = worker.slice(0, worker.indexOf('self.addEventListener("install"')),
    originalHash = require("node:crypto").createHash("sha256").update(original).digest("hex");
  assert.equal(model.toString("utf8", 0, 4), "glTF");
  assert.equal(model.readUInt32LE(4), 2);
  assert.equal(model.readUInt32LE(8), model.length);
  const jsonLength = model.readUInt32LE(12),
    asset = JSON.parse(model.toString("utf8", 20, 20 + jsonLength)),
    primitive = asset.meshes[0].primitives[0],
    positionBounds = asset.accessors[primitive.attributes.POSITION];
  assert.equal(originalHash, "779b8942bc56142739be0cb5366359cb1e851ed7d11c7ebf9655cd6b1d78f6d6");
  assert.equal(asset.meshes.length, 1);
  assert.equal(asset.accessors[primitive.indices].count / 3, 189259);
  assert.equal(positionBounds.count, 152985);
  assert.ok(positionBounds.max[0] - positionBounds.min[0] > positionBounds.max[2] - positionBounds.min[2]);
  assert.deepEqual(asset.images.map(({ mimeType }) => mimeType), ["image/webp", "image/webp"]);
  assert.deepEqual(asset.extensionsUsed, ["EXT_texture_webp"]);
  assert.deepEqual(asset.extensionsRequired, ["EXT_texture_webp"]);
  assert.equal(asset.asset.extras.parcharSurfaceFinishVersion, 1);
  const binary = model.subarray(20 + jsonLength + 8),
    imageSizes = await Promise.all(
      asset.images.map(async (image) => {
        const view = asset.bufferViews[image.bufferView],
          data = binary.subarray(view.byteOffset, view.byteOffset + view.byteLength),
          metadata = await require("sharp")(data).metadata();
        return [metadata.width, metadata.height];
      }),
    );
  assert.deepEqual(imageSizes, [[2048, 2048], [2048, 2048]]);
  assert.match(worker, /parchar-shell-v298/);
  assert.match(planetPage, /planet\.bundle\.js\?v=73/);
  assert.match(creativePage, /planet\.bundle\.js\?v=73/);
  assert.match(planetPage, /planeta\.css\?v=21/);
  assert.match(creativePage, /planeta\.css\?v=21/);
  assert.doesNotMatch(precache, /parchar-spacecraft-trellis\.glb/);
  assert.doesNotMatch(precache, /parchar-spacecraft\.glb/);
  assert.match(worker, /cache\.put\(request, responseCopy\)/);
});

test("runtime ship finish applies a clean sandy orange metal coat without baked shading", () => {
  const THREE = require("three"),
    { finishTravelShipAsset, SHIP_HULL_COLOR } = loadModule("ship-model.js"),
    texture = new THREE.Texture(),
    material = new THREE.MeshStandardMaterial({
      map: texture,
      metalnessMap: texture,
      roughnessMap: texture,
      normalMap: texture,
      emissiveMap: texture,
    }),
    mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material),
    asset = { scene: new THREE.Group() };
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  asset.scene.add(mesh);
  assert.equal(finishTravelShipAsset(asset), asset);
  assert.equal(material.color.getHexString(), SHIP_HULL_COLOR.slice(1));
  assert.equal(material.emissive.getHexString(), SHIP_HULL_COLOR.slice(1));
  assert.equal(material.emissiveIntensity, 0.18);
  assert.equal(material.metalness, 0.48);
  assert.equal(material.roughness, 0.42);
  assert.equal(material.map, null);
  assert.equal(material.metalnessMap, null);
  assert.equal(material.roughnessMap, null);
  assert.equal(material.normalMap, null);
  assert.equal(material.emissiveMap, null);
  assert.equal(mesh.castShadow, false);
  assert.equal(mesh.receiveShadow, false);
});

test("ship scale stays larger than the walking astronaut", () => {
  const model = fs.readFileSync(path.join(__dirname, "../src/planet/ship-model.js"), "utf8"),
    scene = fs.readFileSync(path.join(__dirname, "../src/planet/scene.js"), "utf8"),
    astronaut = fs.readFileSync(path.join(__dirname, "../src/planet/astronaut-runtime.js"), "utf8"),
    assetFile = fs.readFileSync(path.join(__dirname, "../public/models/parchar-spacecraft-trellis.glb")),
    jsonLength = assetFile.readUInt32LE(12),
    gltf = JSON.parse(assetFile.toString("utf8", 20, 20 + jsonLength)),
    bounds = gltf.accessors[gltf.meshes[0].primitives[0].attributes.POSITION],
    {
      SHIP_MODEL_LENGTH,
      SHIP_LENGTH_TO_WINGSPAN,
      SHIP_VERTICAL_SCALE,
    } = loadModule("ship-model.js"),
    scaledShipHeight =
      ((bounds.max[1] - bounds.min[1]) * SHIP_MODEL_LENGTH) /
      (bounds.max[0] - bounds.min[0]) * SHIP_VERTICAL_SCALE;
  assert.match(model, /SHIP_MODEL_LENGTH/);
  assert.match(model, /export const SHIP_VERTICAL_SCALE = 1/);
  assert.match(model, /verticalScale\.scale\.y = SHIP_VERTICAL_SCALE/);
  assert.match(model, /targetWingSpan = SHIP_MODEL_LENGTH \/ SHIP_LENGTH_TO_WINGSPAN/);
  assert.match(model, /material\.color\.set\(SHIP_HULL_COLOR\)/);
  assert.match(model, /part\.castShadow = false/);
  assert.match(model, /part\.receiveShadow = false/);
  assert.match(model, /createShipStudioEnvironment/);
  assert.match(model, /material\.envMapIntensity = 0\.62/);
  assert.match(model, /material\.map = null/);
  assert.match(model, /material\.normalMap = null/);
  assert.match(model, /part\.castShadow = false/);
  assert.match(model, /part\.receiveShadow = false/);
  assert.match(scene, /dockedShipScale = 1/);
  assert.match(scene, /: 1\.45;/);
  assert.ok(scaledShipHeight > 2.08 * 1.5);
  assert.match(scene, /walker\.locate\(shipNormal\.toArray\(\), 0\.55\)/);
  assert.match(astronaut, /2\.08 \/ sourceHeight/);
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
  assert.match(view, /pl-header-ship-actions/);
  assert.match(view, /aria-label="Subir a la nave"/);
  assert.match(view, /aria-label="Bajar de la nave"/);
  assert.match(view, /aria-label="Despegar"/);
  assert.doesNotMatch(view, /pl-ship-console/);
  assert.match(scene, /chooseLandingNormal\(layout\)/);
  assert.match(scene, /dockedShip\.scale\.setScalar\(dockedShipScale\)/);
  assert.match(scene, /dockedShipScale = 1/);
  assert.match(scene, /antialias: true/);
  assert.match(scene, /distance = landed \? \(small \? 11\.4 : 6\.5\) : 5\.4/);
  assert.match(scene, /distance \+ e\.deltaY \* 0\.006, 3\.2, 14/);
  assert.match(scene, /PerspectiveCamera\(small \? 62 : 55/);
  assert.match(scene, /quality === "low"\s*\?\s*1/);
  assert.match(scene, /low\s*\?\s*1\s*:\s*small\s*\?\s*2\s*:\s*1\.45/);
  assert.match(scene, /part\.isMesh \|\| part\.isSprite/);
  assert.match(scene, /let mode = landed \? "walk" : "orbit"/);
  assert.match(scene, /if \(landed && dockedShip && walker\.locate\(dockNormal\.toArray\(\)\)\)/);
  assert.match(scene, /if \(landed\) \{\s*orbit\.enabled = false;\s*walkCamera\(\);\s*camera\.position\.copy\(targetEye\)/);
  assert.match(scene, /liftBasis = new THREE\.Matrix4\(\)\.makeBasis\(liftRight, dockForward, shipNormal\)/);
  assert.match(scene, /walker\.addObstacle\(landingShipObstacle\(shipNormal, dockedShipScale\)\)/);
  assert.match(scene, /state\.normal\.distanceTo\(shipNormal\) \* RADIUS > 4\.2/);
  assert.match(scene, /shipApproach = true/);
  assert.match(scene, /approachDistance <= 4/);
  assert.match(scene, /move\.x = THREE\.MathUtils\.clamp\(-angle/);
  assert.match(scene, /onShipPhase\("nearby"\)/);
  assert.match(view, /Caminando hacia la nave/);
  assert.match(scene, /shipNormal\.copy\(dockNormal\)/);
  assert.match(scene, /walker\.locate\(shipNormal\.toArray\(\), 0\.55\)/);
  assert.match(scene, /duration: 2800/);
  assert.match(scene, /SHIP_SURFACE_OFFSET \* dockedShipScale \+ eased \* 56/);
  assert.match(scene, /takeoffTrail\?\.update\(dockedShip\.position, now\)/);
  assert.match(scene, /takeoffTrail\?\.clear\(\)/);
  assert.match(scene, /setEnginePower\(0\.1 \+ eased \* 0\.9\)/);
  const shipModel = fs.readFileSync(path.join(__dirname, "../src/planet/ship-model.js"), "utf8");
  assert.match(shipModel, /model\.scale\.set\(modelScale, modelScale, modelScale \* widthScale\)/);
  const app = fs.readFileSync(path.join(__dirname, "../src/planet/App.jsx"), "utf8");
  assert.match(app, /setLandedWorldId\(next\.id\)/);
  assert.match(app, /useState\(\(\) => fromHash\(\)\?\.id \|\| null\)/);
  const css = fs.readFileSync(path.join(__dirname, "../public/planeta.css"), "utf8");
  assert.match(css, /@media \(max-width: 700px\) \{[\s\S]*?\.pl-modes \{\s*left: auto;\s*right: 10px;\s*top: 50%;\s*transform: translateY\(-50%\);\s*flex-direction: column;/);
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
