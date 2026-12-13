/* Copyright (c) JOSIDIA. Parchar source attribution. */
const test = require("node:test"),
  assert = require("node:assert/strict"),
  { buildSync } = require("esbuild"),
  vm = require("node:vm"),
  fs = require("node:fs"),
  path = require("node:path");
function load(file) {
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
const { assignJourneyLanes, pointOnJourney, remoteJourney } = load("travel-path.js"),
  { worldFromId } = load("worlds.js");
test("comet paths are bounded, anchored to their planets and stable at distant negative coordinates", () => {
  for (const [a, b] of [
    ["0:0:0", "1:0:0"],
    ["-3000000000:-1000000000:0", "3000000002:1000000000:3"],
  ]) {
    const from = worldFromId(a),
      to = worldFromId(b),
      start = pointOnJourney(from, to, 0),
      end = pointOnJourney(from, to, 1);
    assert.equal(start.x, from.x);
    assert.equal(start.z, from.z);
    assert.ok(Math.abs(start.y - from.y) < 1e-6);
    assert.equal(end.x, to.x);
    assert.equal(end.z, to.z);
    assert.ok(Math.abs(end.y - to.y) < 1e-6);
    for (let i = 0; i <= 100; i++) {
      const p = pointOnJourney(from, to, i / 100);
      assert.ok([p.x, p.y, p.z].every(Number.isFinite));
      assert.ok(p.y <= Math.max(from.y, to.y) + 161);
    }
  }
});
test("opposite and simultaneous trips get separate, deterministic comet lanes", () => {
  const a = worldFromId("0:0:0"),
    b = worldFromId("1:0:0"),
    outbound = { id: "trip-a", from: a, to: b },
    inbound = { id: "trip-b", from: b, to: a },
    lanes = assignJourneyLanes([inbound, outbound]),
    first = pointOnJourney(a, b, 0.5, {}, 1234, true, lanes.get(outbound.id)),
    second = pointOnJourney(b, a, 0.5, {}, 1234, true, lanes.get(inbound.id)),
    start = pointOnJourney(a, b, 0, {}, 1234, true, lanes.get(outbound.id)),
    expected = pointOnJourney(a, b, 0, {}, 1234, true);
  assert.ok(Math.hypot(first.x - second.x, first.y - second.y, first.z - second.z) >= 37);
  for (let progress = 0; progress <= 1; progress += 0.05) {
    const outboundPoint = pointOnJourney(
        a,
        b,
        progress,
        {},
        1234,
        true,
        lanes.get(outbound.id),
      ),
      inboundPoint = pointOnJourney(
        b,
        a,
        1 - progress,
        {},
        1234,
        true,
        lanes.get(inbound.id),
      );
    assert.ok(
      Math.hypot(
        outboundPoint.x - inboundPoint.x,
        outboundPoint.y - inboundPoint.y,
        outboundPoint.z - inboundPoint.z,
      ) >= 34,
      `opposing ships stay apart at travel progress ${progress.toFixed(2)}`,
    );
  }
  assert.ok(Math.hypot(start.x - expected.x, start.y - expected.y, start.z - expected.z) > 15);
  assert.deepEqual(
    [...lanes.entries()],
    [...assignJourneyLanes([outbound, inbound]).entries()],
  );
});
test("remote clocks use server timestamps, not the viewer's timezone or wall clock", () => {
  const row = {
    id: "trip",
    fromId: "0:0:0",
    toId: "1:0:0",
    startedAt: 100000,
    endsAt: 106000,
  };
  const trip = remoteJourney(row, 102000, 500, 100);
  assert.equal(trip.started, -1600);
  assert.equal(trip.ends, 4400);
  assert.equal(remoteJourney({ ...row, endsAt: 100000 }, 102000, 500), null);
  assert.equal(remoteJourney({ ...row, toId: "evil" }, 102000, 500), null);
});
test("every journey, including the local one, is rendered only as a bounded comet", async () => {
  const THREE = await import("three"),
    { createComets } = load("comets.js"),
    scene = new THREE.Scene(),
    camera = new THREE.PerspectiveCamera(55, 1, 1, 10000);
  camera.position.set(0, 500, 500);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const comets = createComets(scene, null),
    from = worldFromId("0:0:0"),
    to = worldFromId("1:0:0");
  const items = Array.from({ length: 100 }, (_, i) => ({
    id: String(i),
    from,
    to,
    started: 0,
    ends: 6000,
  }));
  assert.equal(comets.update(items, 3000, 0, 0, camera, "0"), 13);
  const ship = scene.children.find((item) => item.name === "parchar-twin-engine-shuttle"),
    draws = scene.children.filter((item) => item.isInstancedMesh),
    dust = scene.children.find((item) => item.name === "parchar-comet-dust"),
    ribbon = scene.children.find((item) => item.name === "parchar-comet-ribbon");
  assert.equal(ship, undefined);
  assert.equal(draws.length, 2);
  assert.equal(draws[0].count, 13);
  assert.equal(draws[1].count, 13);
  assert.ok(dust.isPoints);
  assert.equal(dust.geometry.drawRange.count, 13 * 10);
  assert.equal(dust.geometry.getAttribute("position").count, 13 * 10);
  assert.equal(dust.visible, true);
  assert.ok(ribbon.visible);
  assert.equal(ribbon.geometry.type, "BufferGeometry");
  assert.equal(ribbon.geometry.drawRange.count, 13 * 56 * 8 * 6);
  const vertices = ribbon.geometry.getAttribute("position"),
    widthAt = (sample) =>
      new THREE.Vector3().fromBufferAttribute(vertices, sample * 9).distanceTo(
        new THREE.Vector3().fromBufferAttribute(vertices, sample * 9 + 8),
      );
  assert.ok(widthAt(0) < widthAt(48), "the plume fans out behind the nucleus");
  assert.ok(widthAt(40) > widthAt(0) * 3, "the tail reads as a plume rather than a uniform beam");
  assert.ok(widthAt(56) < widthAt(48) * 0.1, "the far end fades into a point instead of a flat cut");
  assert.equal(ribbon.material.vertexColors, true);
  assert.equal(vertices.count, 13 * 57 * 9);
  assert.equal(comets.update(items, 3000, 0, 0, camera, "not-local"), 13);
  assert.ok(draws.slice(0, 2).every((mesh) => mesh.count <= 13));
  assert.equal(comets.update(items, 7000, 0, 0, camera, "0"), 0);
  assert.ok(draws.every((mesh) => !mesh.visible && mesh.count === 0));
  assert.equal(ribbon.visible, false);
  assert.equal(ribbon.geometry.drawRange.count, 0);
  assert.equal(dust.visible, false);
  assert.equal(dust.geometry.drawRange.count, 0);
  for (const mesh of draws) {
    mesh.geometry.dispose();
    mesh.material.dispose();
    mesh.dispose();
  }
  ribbon.geometry.dispose();
  ribbon.material.dispose();
  dust.geometry.dispose();
  dust.material.dispose();
});
test("the old fixed galaxy overlays are absent from both world views", () => {
  for (const name of ["celestial.js", "scene.js", "universe-scene.js"])
    assert.doesNotMatch(
      fs.readFileSync(path.join(__dirname, "../src/planet", name), "utf8"),
      /createGalaxyHorizon|galaxyHorizon|horizon\.group/,
    );
});

test("scenic trips take longer with distance, brake gently and stop outside the destination", () => {
  const {
    travelDuration,
    travelEase,
    MAX_TRAVEL_MS,
    travelAdStopCount,
    TRAVEL_AD_VIEW_MS,
  } = require("../lib/planet-travel-rules");
  assert.ok(travelDuration(200) >= 20000);
  assert.ok(travelDuration(20000) > travelDuration(500));
  assert.equal(travelDuration(1e15), MAX_TRAVEL_MS);
  assert.equal(travelDuration(1000, true), 800);
  assert.equal(travelAdStopCount(1000), 1);
  assert.equal(travelAdStopCount(4000), 2);
  assert.equal(travelAdStopCount(20000), 3);
  assert.equal(TRAVEL_AD_VIEW_MS, 5000);
  assert.ok(travelDuration(4000) - travelDuration(2000) >= 5000);
  assert.equal(travelEase(0), 0);
  assert.equal(travelEase(1), 1);
  assert.ok(travelEase(0.99) - travelEase(0.98) < 0.01);
  const from = worldFromId("0:0:0"),
    to = worldFromId("1:0:0"),
    time = Date.UTC(2026, 11, 3);
  const { orbitalPosition } = load("orbits.js"),
    destination = orbitalPosition(to, time),
    end = pointOnJourney(from, to, 1, {}, time, true);
  assert.ok(
    Math.hypot(
      end.x - destination.x,
      end.y - destination.y,
      end.z - destination.z,
    ) >
      to.radius + 10,
  );
  const row = {
    id: "long",
    fromId: from.id,
    toId: to.id,
    startedAt: 100000,
    endsAt: 160000,
  };
  assert.ok(remoteJourney(row, 110000, 100));
});
