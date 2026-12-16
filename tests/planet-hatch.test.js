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
  assert.ok(Math.abs(door.children[0].position.x) > 0.7, "door leaves slide into side pockets");
  assert.equal(ramp.visible, true);
  const angle = Math.atan2(Math.sin(ramp.rotation.x), Math.cos(ramp.rotation.x));
  assert.ok(Math.abs(angle) > 0.25 && Math.abs(angle) < 1.2,
    "la plataforma se despliega inclinada hacia atras, no baja como un elevador");
  const length = ramp.userData.length;
  const outer = group.getObjectByName("rear-hatch-ramp-outer");
  group.updateMatrixWorld(true);
  const foot = outer.localToWorld(new THREE.Vector3(0, -0.06, -length / 2));
  assert.ok(Math.abs(foot.z - RAMP_FOOT_Z) < 0.001);
  assert.ok(Math.abs(foot.y - shipGroundY(0, RAMP_FOOT_Z)) < 0.05);
  setOpen(0);
  assert.equal(door.children[0].position.x, -1.75 * 0.25);
  assert.equal(ramp.visible, false);
  assert.equal(group.visible, true, "the closed bay remains part of the hull");
  assert.equal(door.visible, true);
  setOpen(0.5);
  assert.ok(ramp.rotation.x < Math.PI / 2 && ramp.rotation.x > angle);
  setOpen(0);
  assert.equal(outer.rotation.x, Math.PI, "outer leaf folds back for storage");
});

test("boarding and folding ease in and out without abrupt starts or stops", () => {
  const { boardingFrame } = load("ship-boarding.js");
  const { rampKinematics } = load("ship-hatch.js");
  const frame = t => boardingFrame(t, 4000);
  assert.equal(frame(0).hatch, 0);
  assert.equal(frame(1600).hatch, 1);
  assert.equal(frame(7100).done, true);
  assert.ok(frame(1650).progress < 0.001);
  assert.ok(1 - frame(5550).progress < 0.001);
  assert.ok(frame(50).hatch < 0.001);
  assert.ok(frame(7050).hatch < 0.001);
  const closed = rampKinematics(0.48, 0), open = rampKinematics(0.48, 1);
  assert.equal(closed.outer, Math.PI);
  assert.equal(open.outer, 0);
  assert.ok(open.length < 5);
  assert.ok(Math.abs(rampKinematics(0.48, 0.01).inner - closed.inner) < 0.001);
});

test("folded ramp stays above the surface throughout deployment", () => {
  const { createRearHatch, shipGroundY } = load("ship-hatch.js");
  for (const scale of [1, 1.12]) {
    const { group, setOpen } = createRearHatch(scale);
    const outer = group.getObjectByName("rear-hatch-ramp-outer");
    const ramp = group.getObjectByName("rear-hatch-ramp");
    for (let i = 0; i <= 100; i++) {
      setOpen(i / 100);
      group.updateMatrixWorld(true);
      const tip = outer.localToWorld(new THREE.Vector3(0, -0.12, -ramp.userData.length / 2));
      assert.ok(tip.y >= shipGroundY(tip.x, tip.z, scale) - 0.08,
        `scale ${scale}, deployment ${i}%`);
    }
  }
});

test("boarding stays upright and enters below the tail rather than crossing the roof", () => {
  const { boardingPath, sampleBoardingPath } = load("ship-boarding.js");
  const { HATCH_FLOOR, HATCH_Z, BAY_END_Z } = load("ship-hatch.js");
  const { RADIUS, DOCKED_SHIP_SCALE } = load("spec.js");
  const ship = new THREE.Object3D();
  ship.position.y = RADIUS + 1.3 * DOCKED_SHIP_SCALE;
  ship.scale.setScalar(DOCKED_SHIP_SCALE);
  ship.updateMatrixWorld(true);
  const path = boardingPath(ship, ship.localToWorld(new THREE.Vector3(3, 0, -10)), [] , DOCKED_SHIP_SCALE);
  assert.ok(path);
  assert.ok(HATCH_Z < -6 && BAY_END_Z < -5, "entry is at the actual aft edge");
  assert.ok(HATCH_FLOOR + 2.08 / DOCKED_SHIP_SCALE < 2.55, "astronaut fits below the tail");
  for (let i = 70; i <= 100; i++) {
    const pose = sampleBoardingPath(path, i / 100);
    assert.ok(pose.normal.dot(new THREE.Vector3(0, 1, 0)) > 0.95, "ramp slope does not roll the avatar");
  }
  assert.equal(sampleBoardingPath(path, 1).inside, true);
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
  assert.equal(first.inside, true);
  assert.equal(last.inside, false);
  assert.equal(sampleBoardingPath(enter, 0).inside, false);
  assert.equal(sampleBoardingPath(enter, 1).inside, true);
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
