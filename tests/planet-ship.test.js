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

test("travel ship is an orange spherical capsule with circular pods and comet exhaust", () => {
  const { createTravelShip } = loadModule("ship-model.js");
  const ship = createTravelShip(),
    names = [];
  ship.traverse((item) => names.push(item.name));
  assert.equal(ship.name, "parchar-rocket-ship");
  assert.ok(names.includes("capsule-pressure-shell"));
  assert.ok(names.includes("cockpit-black-glass"));
  assert.ok(names.includes("cockpit-rim"));
  assert.ok(names.includes("rear-entry-hatch"));
  assert.ok(names.includes("left-arm-ceramic-shield"));
  assert.ok(names.includes("right-arm-ceramic-shield"));
  assert.ok(names.includes("left-deployable-wing"));
  assert.ok(names.includes("right-deployable-wing"));
  assert.ok(names.includes("cockpit-outer-carbon-armor"));
  assert.ok(names.includes("left-cockpit-cyan-lamp"));
  assert.ok(names.includes("right-cockpit-cyan-lamp"));
  assert.ok(names.includes("left-side-pod-housing"));
  assert.ok(names.includes("right-side-pod-housing"));
  assert.ok(names.includes("cockpit-amber-light"));
  assert.ok(names.includes("left-pod-service-inset"));
  assert.ok(names.includes("right-pod-service-inset"));
  assert.ok(!names.includes("left-side-pod-glass"));
  assert.ok(!names.includes("right-side-pod-glass"));
  assert.ok(!names.some((name) => name.startsWith("white-armor-panel-")));
  const hull = ship.getObjectByName("capsule-pressure-shell"),
    cockpit = ship.getObjectByName("cockpit-black-glass"),
    leftPod = ship.getObjectByName("left-side-pod-housing"),
    rightPod = ship.getObjectByName("right-side-pod-housing"),
    normalZ = (arm) => {
      const { x, y } = arm.quaternion;
      return 1 - 2 * (x * x + y * y);
    },
    leftNormalZ = normalZ(ship.getObjectByName("left-deployable-arm")),
    rightNormalZ = normalZ(ship.getObjectByName("right-deployable-arm"));
  assert.ok(hull.material.map);
  assert.ok(cockpit.scale.x > 0.9);
  assert.ok(hull.material.map.image.data[0] > 200);
  assert.ok(hull.material.map.image.data[1] > 70);
  assert.ok(leftPod.material.color.r > leftPod.material.color.b);
  assert.ok(rightPod.material.color.r > rightPod.material.color.b);
  assert.ok(Math.abs(leftNormalZ) < 0.3);
  assert.ok(Math.abs(rightNormalZ) < 0.3);
  assert.ok(names.includes("main-engine-nozzle"));
  assert.ok(names.includes("main-engine-flame"));
  const leftArm = ship.getObjectByName("left-deployable-arm"),
    rightArm = ship.getObjectByName("right-deployable-arm"),
    leftBaseOrientation = leftArm.quaternion.clone(),
    rightBaseOrientation = rightArm.quaternion.clone();
  assert.equal(leftArm.userData.deployment, 0);
  assert.equal(rightArm.userData.deployment, 0);
  assert.equal(ship.getObjectByName("main-engine-flame").visible, false);
  assert.doesNotThrow(() => ship.userData.setEnginePower(1));
  assert.ok(leftArm.quaternion.angleTo(leftBaseOrientation) > 0.5);
  assert.ok(rightArm.quaternion.angleTo(rightBaseOrientation) > 0.5);
  assert.equal(leftArm.userData.deployment, 1);
  assert.equal(rightArm.userData.deployment, 1);
  assert.equal(ship.getObjectByName("main-engine-flame").visible, true);
  assert.ok(ship.getObjectByName("main-engine-flame").scale.y > 2.5);
  assert.ok(ship.getObjectByName("main-engine-core").material.opacity > 0.8);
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
    left = avatar.group.getObjectByName("astronaut-knee-left"),
    right = avatar.group.getObjectByName("astronaut-knee-right");
  assert.ok(left && right);
  avatar.animate(0.2, 3.2);
  assert.notEqual(left.rotation.x, 0);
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
  assert.match(scene, /dockedShip\.scale\.setScalar\(1\.12\)/);
  assert.match(scene, /part\.frustumCulled = false/);
  assert.match(scene, /let mode = landed \? "walk" : "orbit"/);
  assert.match(scene, /if \(landed && walker\.locate\(dockNormal\.toArray\(\)\)\)/);
  assert.match(scene, /if \(landed\) \{\s*orbit\.enabled = false;\s*walkCamera\(\);\s*camera\.position\.copy\(targetEye\)/);
  assert.match(scene, /liftBasis = new THREE\.Matrix4\(\)\.makeBasis\(liftRight, dockForward, dockNormal\)/);
  assert.match(scene, /duration: 2800/);
  assert.match(scene, /eased \* 56/);
  assert.match(scene, /takeoffTrail\?\.update\(dockedShip\.position, now\)/);
  assert.match(scene, /takeoffTrail\?\.clear\(\)/);
  assert.match(scene, /setEnginePower\(0\.1 \+ eased \* 0\.9\)/);
  const app = fs.readFileSync(path.join(__dirname, "../src/planet/App.jsx"), "utf8");
  assert.match(app, /setLandedWorldId\(next\.id\)/);
  assert.match(app, /useState\(\(\) => fromHash\(\)\?\.id \|\| null\)/);
});
