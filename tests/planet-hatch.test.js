/* Copyright (c) JOSIDIA. Parchar source attribution. */
const test = require("node:test"), assert = require("node:assert/strict");
const { buildSync } = require("esbuild"), path = require("node:path"), vm = require("node:vm");
const THREE = require("three");

function load(file) {
  const ctx = { module: { exports: {} }, require, console, performance, process };
  const code = buildSync({ entryPoints: [path.join(__dirname, "../src/planet", file)],
    bundle: true, platform: "node", format: "cjs", write: false }).outputFiles[0].text;
  vm.runInNewContext(code, ctx);
  return ctx.module.exports;
}

test("rear hatch opens and ramp meets the curved ground", () => {
  const { createRearHatch, shipGroundY, RAMP_FOOT_Z } = load("ship-hatch.js");
  const { group, setOpen } = createRearHatch();
  const door = group.getObjectByName("rear-hatch-door"), ramp = group.getObjectByName("rear-hatch-ramp");
  assert.equal(ramp.visible, false);
  setOpen(1);
  assert.ok(door.children[0].scale.x < 0.01);
  assert.equal(ramp.visible, true);
  const angle = Math.atan2(Math.sin(ramp.rotation.x), Math.cos(ramp.rotation.x));
  assert.ok(Math.abs(angle) > 0.25 && Math.abs(angle) < 1.2,
    "la plataforma se despliega inclinada hacia atras, no baja como un elevador");
  const length = ramp.userData.length;
  const foot = new THREE.Vector3(0, 0, -length).applyEuler(ramp.rotation).add(ramp.position);
  assert.ok(Math.abs(foot.z - RAMP_FOOT_Z) < 0.001);
  assert.ok(Math.abs(foot.y - shipGroundY(0, RAMP_FOOT_Z)) < 0.05);
  setOpen(0);
  assert.equal(door.children[0].scale.x, 1);
  assert.equal(ramp.visible, false);
  assert.equal(group.visible, false, "no artificial hatch parts remain visible in flight");
  setOpen(0.5);
  assert.ok(ramp.rotation.x > 0 && ramp.rotation.x < Math.PI / 2);
});

test("boarding routes around the hull and reverses to the ground", () => {
  const { routeToRamp, boardingPath, sampleBoardingPath } = load("ship-boarding.js");
  const { RADIUS } = load("spec.js");
  const footprint = [{ x: 0, z: 0, halfX: 4, halfZ: 6 }];
  const route = routeToRamp({ x: 0, z: 8 }, footprint);
  assert.ok(route.length > 2);
  assert.ok(route.some(p => Math.abs(p.x) > 4.4));
  const ship = new THREE.Object3D();
  ship.position.y = RADIUS + 1.3;
  ship.updateMatrixWorld(true);
  const start = ship.localToWorld(new THREE.Vector3(0, 0, 8));
  const enter = boardingPath(ship, start, footprint), exit = boardingPath(ship, start, footprint, 1, true);
  assert.ok(enter && exit && enter.length > 0 && exit.length > 0);
  const first = sampleBoardingPath(exit, 0), last = sampleBoardingPath(exit, 1);
  assert.ok(first.position.toArray().every(Number.isFinite));
  assert.ok(last.normal.length() > 0.99);
  assert.ok(first.position.distanceTo(sampleBoardingPath(enter, 1).position) < 0.01);
  assert.ok(Math.abs(last.position.length() - RADIUS - 0.46 - 0.08) < 0.02);
  for (let i = 0; i <= 20; i++) {
    const pose = sampleBoardingPath(enter, i / 20);
    assert.ok(pose.normal.dot(pose.position.clone().normalize()) > 0.45,
      "the avatar stays upright on the ramp");
    assert.ok(pose.forward.lengthSq() > 0.9);
  }
});

test("boarding works from different sides and distant points without a heading", () => {
  const { boardingPath, sampleBoardingPath, routeToRamp } = load("ship-boarding.js");
  const { RADIUS } = load("spec.js");
  const ship = new THREE.Object3D();
  ship.position.y = RADIUS + 1.3;
  ship.updateMatrixWorld(true);
  const footprint = [{ x: 0, z: 0, halfX: 4, halfZ: 6 }];
  assert.ok(routeToRamp({ x: 4.2, z: 0 }, footprint), "escape conservative bounds");
  for (const start of [new THREE.Vector3(0, RADIUS + 0.5, 8),
    new THREE.Vector3(6, RADIUS + 0.5, 0), new THREE.Vector3(0, 0, 18.5),
    new THREE.Vector3(-18.5, 0, 0)]) {
    const path = boardingPath(ship, start, footprint);
    assert.ok(path && path.length > 0);
    assert.ok(sampleBoardingPath(path, 0).position.clone().normalize().dot(start.clone().normalize()) > 0.999);
    assert.ok(sampleBoardingPath(path, 1).normal.y > 0.9);
  }
});
