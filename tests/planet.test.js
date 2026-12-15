/* Copyright (c) JOSIDIA. Parchar source attribution. */
const test = require("node:test"),
  assert = require("node:assert/strict"),
  { buildSync } = require("esbuild"),
  vm = require("node:vm"),
  path = require("node:path"),
  fs = require("node:fs"),
  zlib = require("node:zlib");
function load(file, globals = {}) {
  const js = buildSync({
      entryPoints: [path.join(__dirname, "../src/planet", file)],
      bundle: true,
      platform: "node",
      format: "cjs",
      write: false,
    }).outputFiles[0].text,
    context = {
      module: { exports: {} },
      performance,
      console,
      require,
      ...globals,
    };
  vm.runInNewContext(js, context);
  return context.module.exports;
}
const { createWalker } = load("physics.js"),
  { createLayout, obstaclesFor, chooseLandingNormal, landingShipObstacle } = load("layout.js"),
  { getEnvironment } = load("environment.js");
const {
  HOME_WORLD,
  BIOMES,
  worldAt,
  worldFromId,
  sectorWindow,
  rebaseMap,
  defaultMapState,
  SECTOR_SIZE,
  systemForWorld,
  STAR_TYPES,
} = load("worlds.js");
test("directory labels and client world names share the same address and seed rules", () => {
  const { planetName, canonicalPlanetId } = require("../lib/planet-identity");
  for (let x = -20; x <= 20; x++)
    for (const z of [-1000000, -1, 0, 1, 1000000])
      for (let slot = 0; slot < 4; slot++) {
        const id = `${x}:${z}:${slot}`;
        assert.equal(worldFromId(id).name, planetName(id));
        assert.equal(worldFromId(id).id, canonicalPlanetId(id));
      }
});
test("planet publications orbit as selectable moons while short thoughts stay on the surface", async () => {
  const THREE = await import("three");
  const context2d = new Proxy(
    { measureText: (text) => ({ width: text.length * 12 }) },
    { get: (target, key) => target[key] || (() => {}) },
  );
  const { createPostMarkers } = load("post-markers.js", {
    document: { createElement: () => ({ getContext: () => context2d }) },
  });
  const scene = new THREE.Scene(),
    markers = createPostMarkers(scene);
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
  camera.position.set(0, 40, 0);
  camera.up.set(0, 0, -1);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const canvas = {
    getBoundingClientRect: () => ({
      left: 0,
      top: 0,
      width: 1000,
      height: 1000,
    }),
  };
  markers.set([
    { id: "front", status: "activo", kind: "post", normal: [0, 1, 0] },
    { id: "back", status: "activo", kind: "post", normal: [0, -1, 0] },
    { id: "story", status: "activo", kind: "story", normal: [1, 0, 0], timeRemainingMs: 3600000 },
    { id: "pending", status: "pendiente", normal: [0, 1, 0] },
  ]);
  assert.equal(markers.getMoonCount(), 3);
  assert.equal(scene.getObjectByName("status-orbit").visible, true);
  scene.updateMatrixWorld(true);
  let moon, storyMoon;
  scene.traverse((object) => {
    if (object.userData.planetPostId === "front") moon = object;
    if (object.userData.planetPostId === "story") storyMoon = object;
  });
  assert.equal(storyMoon.userData.postKind, "story");
  assert.ok(storyMoon.material.emissiveIntensity > 0.14);
  const target = moon.getWorldPosition(new THREE.Vector3());
  camera.position.copy(target.clone().normalize().multiplyScalar(100));
  camera.lookAt(target);
  camera.updateMatrixWorld();
  const visible = target.clone().project(camera);
  assert.equal(
    markers.pick((visible.x + 1) * 500, (1 - visible.y) * 500, canvas, camera),
    "front",
  );
  markers.set([{ id: "hidden", status: "activo", normal: [0, -1, 0] }]);
  assert.equal(markers.getMoonCount(), 1);
  assert.equal(markers.pick(500, 500, canvas, camera), null);
  markers.set(
    Array.from({ length: 100 }, (_, i) => ({
      id: String(i),
      status: "activo",
      normal: [0, 1, 0],
    })),
  );
  assert.ok(
    scene.children
      .filter((o) => o.isInstancedMesh)
      .every((o) => o.count === 0),
  );
  assert.equal(markers.getMoonCount(), 12);
  markers.set([]);
  assert.equal(markers.pick(500, 500, canvas, camera), null);
  markers.dispose();
});
test("radial gravity keeps a walking body on the surface through a complete revolution", () => {
  const walker = createWalker();
  let arc = 0,
    old,
    maximum = 0,
    minimum = 100;
  for (let i = 0; i < 2400; i++) {
    const state = walker.step(1 / 60, { x: 0, y: 1 });
    const r = state.position.length();
    minimum = Math.min(minimum, r);
    maximum = Math.max(maximum, r);
    if (old) arc += Math.acos(Math.max(-1, Math.min(1, state.normal.dot(old))));
    old = state.normal;
  }
  assert.ok(arc > Math.PI * 2, `arc=${arc}`);
  assert.ok(minimum > 18.4 && maximum < 18.55, `${minimum}..${maximum}`);
});

test("locating a planting or message places the avatar nearby facing it, on the surface", () => {
  const walker = createWalker();
  assert.equal(walker.locate([0, 0, -1]), true);
  const state = walker.step(1 / 60, { x: 0, y: 0 }, false);
  assert.ok(state.position.length() > 18.4 && state.position.length() < 18.6);
  assert.ok(Math.abs(state.normal.z + Math.cos(0.25)) < 0.001);
  assert.ok(state.forward.z < 0);
});
test("steering does not increase walking speed and released controls stop movement", () => {
  const a = createWalker(),
    b = createWalker();
  let sa, sb;
  for (let i = 0; i < 120; i++) {
    sa = a.step(1 / 60, { x: 1, y: 1 });
    sb = b.step(1 / 60, { x: 0, y: 1 });
  }
  assert.ok(Math.abs(sa.speed - sb.speed) < 0.04);
  for (let i = 0; i < 180; i++) sa = a.step(1 / 60, { x: 0, y: 0 });
  assert.ok(sa.speed < 0.01);
});

test("left and right input turn in place and backwards input reverses travel", () => {
  for (const x of [-1, 1]) {
    const w = createWalker();
    let s;
    for (let i = 0; i < 45; i++) s = w.step(1 / 60, { x, y: 0 });
    assert.ok(s.forward.x * x > 0.9, `heading=${s.forward.x}, input=${x}`);
    assert.ok(Math.hypot(s.position.x, s.position.z) < 0.01);
    for (let i = 0; i < 90; i++) s = w.step(1 / 60, { x: 0, y: 1 });
    assert.ok(s.position.x * x > 4, "Walk must follow the new heading");
  }
  const w = createWalker();
  let s;
  for (let i = 0; i < 90; i++) s = w.step(1 / 60, { x: 0, y: -1 });
  assert.ok(s.position.z > 5, `backwards z=${s.position.z}`);
  assert.ok(s.forward.z < -0.9, "Reversing must not flip the heading");
  assert.ok(s.position.length() > 18.4 && s.position.length() < 18.55);
});

test("local time controls daylight smoothly and does not rely on the server timezone", () => {
  const at = (hour, minute = 0, second = 0) =>
    getEnvironment({
      getHours: () => hour,
      getMinutes: () => minute,
      getSeconds: () => second,
    });
  const night = at(23),
    day = at(12);
  assert.equal(night.phase, "night");
  assert.equal(day.phase, "day");
  assert.equal(at(6).phase, "dawn");
  assert.equal(at(18).phase, "dusk");
  assert.ok(night.night > 0.95 && day.night === 0);
  assert.ok(night.key < day.key && night.hemisphere >= 1);
  assert.ok(
    night.sky.r + night.sky.g + night.sky.b < day.sky.r + day.sky.g + day.sky.b,
  );
  for (const [a, b] of [
    [at(23, 59, 59), at(0)],
    [at(6, 59, 59), at(7)],
    [at(19, 59, 59), at(20)],
  ])
    for (const k of ["r", "g", "b"])
      assert.ok(Math.abs(a.sky[k] - b.sky[k]) < 0.001);
  for (let h = 0; h < 24; h += 0.25) {
    const e = at(Math.floor(h), (h % 1) * 60);
    for (const k of ["hemisphere", "key", "fill", "exposure", "night"])
      assert.ok(Number.isFinite(e[k]));
  }
  assert.equal(getEnvironment(new Date(NaN)).phase, "day");
});
test("solid obstacles cannot be crossed and reset restores the surface start", () => {
  const n = [0, Math.cos(0.25), -Math.sin(0.25)],
    walker = createWalker([{ normal: n, height: 1, half: [2, 1, 1] }]);
  let state;
  for (let i = 0; i < 500; i++) state = walker.step(1 / 60, { x: 0, y: 1 });
  assert.ok(state.position.z > -4.3, `z=${state.position.z}`);
  walker.reset();
  assert.equal(walker.body.position.x, 0);
  assert.ok(walker.body.position.y > 18.4);
});

test("ship footprint blocks the wings as well as the center", () => {
  const THREE = require("three"),
    { shipFootprint, distanceToShip } = load("ship-collision.js"),
    ship = new THREE.Group(),
    hull = new THREE.Mesh(new THREE.BoxGeometry(2, 1, 10)),
    wing = new THREE.Mesh(new THREE.BoxGeometry(10, 1, 2));
  ship.add(hull, wing);
  const footprint = shipFootprint(ship), normal = new THREE.Vector3(0, 1, 0),
    forward = new THREE.Vector3(0, 0, 1),
    obstacle = landingShipObstacle(normal, 1, forward, footprint),
    walker = createWalker([obstacle]);
  assert.ok(footprint.length > 1);
  assert.equal(distanceToShip(new THREE.Vector3(4, 18.46, 0), normal, forward, footprint), 0);
  assert.ok(distanceToShip(new THREE.Vector3(4, 18.46, 4), normal, forward, footprint) > 1);
  const hit = walker.cameraPosition(new THREE.Vector3(4, 18.5, -4), new THREE.Vector3(4, 18.5, 4));
  assert.ok(hit.z < -1, `camera crossed wing: ${hit.z}`);
  const start = new THREE.Vector3(4, Math.sqrt(18.46 ** 2 - 4 ** 2 - 4 ** 2), -4);
  walker.body.position.set(...start.toArray());
  walker.forward.set(0, 0, 1).projectOnPlane(start.clone().normalize()).normalize();
  let state;
  for (let i = 0; i < 90; i++) state = walker.step(1 / 60, { x: 0, y: 1 });
  assert.ok(state.position.z < -0.8, `avatar crossed wing: ${state.position.z}`);
});

test("tree canopies constrain the camera without blocking the walker", () => {
  const THREE = require("three"), normal = [0, 1, 0],
    walker = createWalker([{ normal, height: 0.7, radius: 0.24, cameraHeight: 3.1, cameraRadius: 1.65 }]);
  const eye = walker.cameraPosition(new THREE.Vector3(0, 21.1, -4), new THREE.Vector3(0, 21.1, 4));
  assert.ok(eye.z < -1.65);
  assert.ok(walker.world.bodies.some(body => body.collisionFilterGroup === 8));
});

test("nearby crowns remain visible when the camera looks through them", () => {
  const THREE = require("three"), { createHorizonCuller } = load("visibility.js");
  const mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshBasicMaterial(), 1);
  mesh.setMatrixAt(0, new THREE.Matrix4().makeTranslation(0, 21, 0));
  const cull = createHorizonCuller([mesh], new THREE.Group());
  cull(new THREE.Vector3(0, 21, 0), new THREE.Vector3(0, 19, 0));
  assert.equal(mesh.count, 1);
  mesh.geometry.dispose();
  mesh.material.dispose();
});
test("a delayed tab frame cannot drop the player through the planet", () => {
  const w = createWalker();
  for (let i = 0; i < 30; i++) w.step(8, { x: 0, y: 1 });
  const s = w.step(1 / 60);
  assert.ok(s.position.length() > 18.4 && s.position.length() < 18.6);
});

test("walking speed is consistent between 30 and 60 updates per second", () => {
  const a = createWalker(),
    b = createWalker();
  let fast, slow;
  for (let i = 0; i < 480; i++) fast = a.step(1 / 60, { x: 0, y: 1 });
  for (let i = 0; i < 240; i++) slow = b.step(1 / 30, { x: 0, y: 1 });
  assert.ok(fast.position.distanceTo(slow.position) < 0.5);
  assert.ok(Math.abs(fast.position.length() - slow.position.length()) < 0.03);
});

test("horizon culling removes the hidden hemisphere and restores the other side", async () => {
  const THREE = await import("three"),
    { createHorizonCuller } = load("visibility.js"),
    mesh = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.1, 6, 4),
      new THREE.MeshBasicMaterial(),
      6,
    ),
    m = new THREE.Matrix4();
  for (const [i, v] of [
    [0, [0, 18, 0]],
    [1, [0, -18, 0]],
    [2, [18, 0, 0]],
    [3, [-18, 0, 0]],
    [4, [0, 0, 18]],
    [5, [0, 0, -18]],
  ])
    mesh.setMatrixAt(i, m.makeTranslation(...v));
  const cull = createHorizonCuller([mesh], new THREE.Group());
  cull(new THREE.Vector3(0, 90, 0));
  assert.equal(mesh.count, 5);
  cull(new THREE.Vector3(0, 22, 0));
  assert.equal(mesh.count, 1);
  mesh.getMatrixAt(0, m);
  assert.ok(m.elements[13] > 0);
  cull(new THREE.Vector3(0, -22, 0));
  assert.equal(mesh.count, 1);
  mesh.getMatrixAt(0, m);
  assert.ok(m.elements[13] < 0);
  mesh.geometry.dispose();
  mesh.material.dispose();
});
test("world layout is bounded, reproducible and keeps the main path clear", () => {
  const a = createLayout(),
    b = createLayout();
  assert.equal(a.trees.length, 30);
  assert.ok(
    a.trees.some((t) => t.normal.y < -0.7) &&
      a.trees.some((t) => t.normal.y > 0.7),
  );
  assert.equal(JSON.stringify(a), JSON.stringify(b));
  assert.ok(
    a.trees.every(
      (t) =>
        Math.abs(t.normal.length() - 1) < 1e-8 && Math.abs(t.normal.x) > 0.11,
    ),
  );
  assert.equal(obstaclesFor(a).length, 32);
});
test("landed rockets use a clear upper-surface site away from the house and player spawn", () => {
  for (let seed = 121; seed < 151; seed++) {
    const layout = createLayout(seed),
      landing = chooseLandingNormal(layout),
      spawn = new (require("three").Vector3)(0, 1, 0),
      walker = createWalker([
        ...obstaclesFor(layout),
        landingShipObstacle(landing),
      ]);
    assert.ok(Math.abs(landing.length() - 1) < 1e-8);
    assert.ok(landing.y > 0.42);
    const spawnDistance = landing.distanceTo(spawn) * 18;
    assert.ok(spawnDistance > 4.5);
    for (const landmark of layout.landmarks)
      assert.ok(landing.distanceTo(landmark.normal) * 18 >= landmark.radius + 6.2);
    for (const tree of layout.trees)
      assert.ok(landing.distanceTo(tree.normal) * 18 >= tree.scale * 0.24 + 5.7);
    assert.ok(walker.locate(landing.toArray(), 0.36), `seed=${seed} has no clear viewing spot`);
  }
});
test("a landed rocket is a solid obstacle for the walking avatar", () => {
  const THREE = require("three"),
    normal = new THREE.Vector3(0, Math.cos(0.25), -Math.sin(0.25)),
    obstacle = landingShipObstacle(normal),
    { SHIP_COLLISION_RADIUS } = load("spec.js"),
    walker = createWalker();
  assert.equal(obstacle.radius, SHIP_COLLISION_RADIUS);
  assert.equal(obstacle.height, 1.35);
  walker.addObstacle(obstacle);
  normal.normalize();
  const center = normal.clone().multiplyScalar(18 + obstacle.height);
  let closest = Infinity;
  for (let i = 0; i < 240; i++) {
    const state = walker.step(1 / 60, { x: 0, y: 1 });
    closest = Math.min(closest, state.position.distanceTo(center));
  }
  assert.ok(closest >= obstacle.radius + 0.46 - 0.12, `distance=${closest}`);
});
test("the planet is a separate lazy module; ownership is not stored as a browser flag", () => {
  const sw = fs.readFileSync(
      path.join(__dirname, "../public/service-worker.js"),
      "utf8",
    ),
    html = fs.readFileSync(
      path.join(__dirname, "../public/planeta.html"),
      "utf8",
    ),
    app = fs.readFileSync(
      path.join(__dirname, "../src/planet/App.jsx"),
      "utf8",
    );
  const precache = sw.slice(0, sw.indexOf('self.addEventListener("install"'));
  assert.doesNotMatch(precache, /planet\.bundle/);
  assert.match(html, /planet\.bundle\.js\?v=\d+/);
  assert.doesNotMatch(app, /fetch\(|localStorage|adquirir|comprar/);
  const raw = fs.readFileSync(
    path.join(__dirname, "../public/planet.bundle.js"),
  );
  const compressed = fs.readFileSync(
    path.join(__dirname, "../public/planet.bundle.js.br"),
  );
  assert.deepEqual(
    zlib.brotliDecompressSync(compressed, { maxOutputLength: 2000000 }),
    raw,
  );
  assert.ok(raw.length < 1160000);
  assert.ok(compressed.length < 305000);
});

test("universe sectors are reproducible, bounded in memory and never overlap their neighbors", () => {
  const worlds = sectorWindow(0, 0, 999);
  assert.equal(worlds.length, 108);
  assert.equal(new Set(worlds.map((w) => w.id)).size, 108);
  assert.deepEqual(
    JSON.stringify(worlds),
    JSON.stringify(sectorWindow(0, 0, 2)),
  );
  assert.equal(new Set(worlds.map((w) => w.biome)).size, 4);
  for (let i = 0; i < worlds.length; i++)
    for (let j = i + 1; j < worlds.length; j++)
      assert.ok(
        Math.hypot(worlds[i].x - worlds[j].x, worlds[i].z - worlds[j].z) >
          worlds[i].radius + worlds[j].radius + 12,
      );
  assert.deepEqual(
    JSON.stringify(worldFromId(HOME_WORLD.id)),
    JSON.stringify(HOME_WORLD),
  );
  for (const id of ["../x", "0:0:4", "NaN:0:0", "3000000003:0:1", "<script>"])
    assert.equal(worldFromId(id), null);
  assert.deepEqual(
    JSON.stringify(worldAt(-100000, 90000, 2)),
    JSON.stringify(worldFromId("-100000:90000:2")),
  );
});

test("floating origin preserves the logical camera and selected worlds across distant sectors", () => {
  const start = defaultMapState(),
    a = rebaseMap(99800, -7000, [1200, 0, -840], [1200, 430, -550]);
  assert.equal(a.changed, true);
  assert.equal(a.sx * SECTOR_SIZE + a.target[0], 99800 * SECTOR_SIZE + 1200);
  assert.equal(a.sz * SECTOR_SIZE + a.target[2], -7000 * SECTOR_SIZE - 840);
  assert.equal(a.camera[1] - a.target[1], 430);
  assert.equal(a.camera[2] - a.target[2], 290);
  assert.ok(
    Math.abs(a.target[0]) <= SECTOR_SIZE / 2 &&
      Math.abs(a.target[2]) <= SECTOR_SIZE / 2,
  );
  assert.equal(start.selected, HOME_WORLD.id);
  assert.equal(sectorWindow(a.sx, a.sz).length, 108);
});

test("each stellar system has exactly twelve planets, six star families and safe star clearances", () => {
  const groups = new Map();
  for (const w of sectorWindow(0, 0)) {
    const s = systemForWorld(w);
    const list = groups.get(s.id) || [];
    list.push(w);
    groups.set(s.id, list);
    assert.ok(Math.hypot(w.x - s.x, w.z - s.z) > w.radius + s.star.radius + 40);
  }
  assert.equal(groups.size, 9);
  for (const list of groups.values()) {
    assert.equal(list.length, 12);
    assert.equal(new Set(list.map((w) => w.member)).size, 12);
    assert.equal(new Set(list.map((w) => w.orbit)).size, 12);
    const star = systemForWorld(list[0]);
    assert.equal(
      new Set(
        list.map((w) => Math.round(Math.hypot(w.x - star.x, w.z - star.z))),
      ).size,
      12,
    );
  }
  assert.equal(
    new Set(
      [...groups.values()].map((list) => systemForWorld(list[0]).starType),
    ).size,
    Object.keys(STAR_TYPES).length,
  );
  assert.equal(sectorWindow(Infinity, 0).length, 0);
});

test("different seeded landscapes retain safe radial routes and matching landmark collisions", () => {
  for (const [index, style] of Object.values(BIOMES).entries()) {
    const a = createLayout(12345 + index, style),
      b = createLayout(12345 + index, style),
      obs = obstaclesFor(a);
    assert.equal(JSON.stringify(a), JSON.stringify(b));
    assert.equal(a.trees.length, style.trees);
    assert.equal(obs.length, style.trees + 2);
    assert.ok(
      a.trees.every(
        (t) =>
          Math.abs(
            t.normal.x * Math.cos(a.rotation) -
              t.normal.z * Math.sin(a.rotation),
          ) > 0.11,
      ),
    );
    assert.deepEqual(
      JSON.stringify(obs.at(-2).normal),
      JSON.stringify(a.landmarks[0].normal.toArray()),
    );
    assert.equal(obs.at(-1).half[0], 1.3 * style.pondScale);
  }
});
