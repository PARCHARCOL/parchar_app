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
  assert.deepEqual(lanes.get(outbound.id), assignJourneyLanes([outbound]).get(outbound.id),
    "viewers with different feeds agree on the same lane");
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
    const separation = Math.hypot(
        outboundPoint.x - inboundPoint.x,
        outboundPoint.y - inboundPoint.y,
        outboundPoint.z - inboundPoint.z,
      );
    if (progress > 0.1 && progress < 0.9)
      assert.ok(separation > 10, `opposing ships stay apart at ${progress.toFixed(2)}`);
  }
  assert.ok(Math.hypot(start.x - expected.x, start.y - expected.y, start.z - expected.z) < 1e-6,
    "lanes begin at the departure planet");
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

test("busy sectors prioritize the viewer and nearby flights instead of feed order", async () => {
  const THREE = await import("three"), { createComets } = load("comets.js"),
    from = worldFromId("0:0:0"), near = worldFromId("1:0:0"), far = worldFromId("2:0:0"),
    camera = new THREE.PerspectiveCamera(), scene = new THREE.Scene();
  const journeys = [
    { id: "far", from, to: far, started: 0, ends: 6000 },
    { id: "near", from, to: near, started: 0, ends: 6000 },
    { id: "own", from, to: far, started: 0, ends: 6000 },
  ];
  const p = pointOnJourney(from, near, 0.5, {}, 100000, true);
  camera.position.set(p.x, p.y, p.z);
  const placed = [], comets = createComets(scene, null);
  assert.equal(comets.update(journeys, 3000, 0, 0, camera, "own", 100000,
    (slot, position) => { placed.push(position.clone()); return true; }), 3);
  assert.ok(placed[1].distanceTo(camera.position) < placed[2].distanceTo(camera.position));
});
test("each viewer renders a capped number of comets with a short tail independent of route length", async () => {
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
  assert.equal(comets.update(items, 3000, 0, 0, camera, "0", 100000), 24);
  const ship = scene.children.find((item) => item.name === "parchar-twin-engine-shuttle"),
    draws = scene.children.filter((item) => item.isInstancedMesh),
    dust = scene.children.find((item) => item.name === "parchar-comet-dust"),
    ribbon = scene.children.find((item) => item.name === "parchar-comet-ribbon");
  assert.equal(ship, undefined);
  assert.equal(draws.length, 2);
  assert.equal(draws[0].count, 24);
  assert.equal(draws[1].count, 24);
  assert.ok(dust.isPoints);
  assert.equal(dust.geometry.drawRange.count, 8 * 10);
  assert.equal(dust.geometry.getAttribute("position").count, 24 * 10);
  assert.equal(dust.visible, true);
  assert.ok(ribbon.visible);
  assert.equal(ribbon.geometry.type, "BufferGeometry");
  assert.equal(ribbon.geometry.drawRange.count, 8 * 56 * 8 * 6);
  const vertices = ribbon.geometry.getAttribute("position"),
    cometTailLength = (slot) => {
      let length = 0;
      for (let segment = 1; segment <= 56; segment++) {
        const current = new THREE.Vector3().fromBufferAttribute(
            vertices,
            slot * 57 * 9 + segment * 9 + 4,
          ),
          previous = new THREE.Vector3().fromBufferAttribute(
            vertices,
            slot * 57 * 9 + (segment - 1) * 9 + 4,
          );
        length += current.distanceTo(previous);
      }
      return length;
    },
    widthAt = (sample) =>
      new THREE.Vector3().fromBufferAttribute(vertices, sample * 9).distanceTo(
        new THREE.Vector3().fromBufferAttribute(vertices, sample * 9 + 8),
      );
  assert.ok(widthAt(0) < widthAt(48), "the plume fans out behind the nucleus");
  assert.ok(widthAt(40) > widthAt(0) * 3, "the tail reads as a plume rather than a uniform beam");
  assert.ok(widthAt(56) < widthAt(32) * 0.1, "the far end fades into a point instead of a flat cut");
  assert.equal(ribbon.material.vertexColors, true);
  let placed = 0;
  comets.update(items, 3000, 0, 0, camera, "0", 100000, () => { placed++; return true; });
  assert.equal(placed, 24);
  const matrix = new THREE.Matrix4();
  draws[0].getMatrixAt(0, matrix);
  assert.equal(matrix.elements[0], 0, "the comet head does not cover a visible ship");
  assert.equal(vertices.count, 24 * 57 * 9);
  assert.equal(comets.update(items, 3000, 0, 0, camera, "not-local", 100000), 24);
  assert.ok(cometTailLength(0) <= 60, "a remote tail stays within its fixed spatial cap");
  assert.ok(draws.slice(0, 2).every((mesh) => mesh.count <= 24));
  const shortTrip = { id: "short", from, to, started: 0, ends: 6000 },
    longTrip = { id: "long", from, to: worldFromId("10:0:0"), started: 0, ends: 6000 };
  assert.equal(comets.update([shortTrip], 3000, 0, 0, camera, "short", 100000), 1);
  const shortTailLength = cometTailLength(0);
  assert.equal(comets.update([longTrip], 3000, 0, 0, camera, "long", 100000), 1);
  const longTailLength = cometTailLength(0);
  assert.ok(shortTailLength > 85 && shortTailLength <= 95);
  assert.ok(Math.abs(shortTailLength - longTailLength) < 8);
  assert.equal(comets.update([], 7000, 0, 0, camera, "0", 100000), 0);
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
