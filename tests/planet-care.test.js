/* Copyright (c) JOSIDIA. Parchar source attribution. */
const test = require("node:test"),
  assert = require("node:assert/strict"),
  path = require("node:path"),
  vm = require("node:vm"),
  { buildSync } = require("esbuild"),
  THREE = require("three");
function load(file) {
  const context = { module: { exports: {} }, require, console };
  vm.runInNewContext(
    buildSync({
      entryPoints: [path.join(__dirname, "../src/planet", file)],
      bundle: true,
      platform: "node",
      format: "cjs",
      external: ["three"],
      write: false,
    }).outputFiles[0].text,
    context,
  );
  return context.module.exports;
}
const { createCareActions, CARE_TASKS } = load("care-actions.js"),
  { GALAXIES, REFERENCE_STARS, stellarExposure } = load("astronomy.js"),
  { STAR_TYPES, systemAt, worldFromId } = load("worlds.js");
test("each care task has visible tools, particles or growth and completes only after its animation", async () => {
  for (const kind of Object.keys(CARE_TASKS)) {
    const group = new THREE.Group(),
      arms = [new THREE.Group(), new THREE.Group()],
      scene = new THREE.Scene();
    group.add(...arms);
    scene.add(group);
    const care = createCareActions({ group, arms }, scene);
    let completed = false;
    const result = care.start(kind).then((value) => {
      completed = true;
      return value;
    });
    for (let i = 0; i < 20; i++) care.update(0.1);
    assert.equal(completed, false);
    assert.equal(care.active, true);
    assert.equal(arms[1].children.filter((o) => o.visible).length, 1);
    let visible = 0;
    scene.traverseVisible((o) => {
      if (o.isMesh) visible++;
    });
    assert.ok(visible >= 4);
    for (let i = 0; i < 30; i++) care.update(0.1);
    assert.equal((await result).kind, kind);
    assert.equal(care.active, false);
    const cancelled = care.start(kind);
    care.update(0.5);
    care.cancel();
    assert.equal(await cancelled, null);
    assert.equal(await care.start("unknown"), null);
  }
});
test("planted work sites stay bounded and use instancing", () => {
  const group = new THREE.Group(),
    arms = [new THREE.Group(), new THREE.Group()],
    scene = new THREE.Scene();
  group.add(...arms);
  const care = createCareActions({ group, arms }, scene);
  care.setSites(Array.from({ length: 1000 }, () => ({ normal: [0, 1, 0] })));
  const permanent = scene.children.find((o) => o !== group);
  assert.equal(permanent.children[0].count, 24);
  assert.equal(permanent.children[1].count, 48);
});
test("astronomy keeps physical addresses, stellar classes and explicit real-star references", () => {
  assert.equal(systemAt(0, 0).name, "Sol");
  assert.equal(systemAt(-1, 0).starType, "redDwarf");
  assert.equal(systemAt(1, 0).starType, "whiteDwarf");
  assert.equal(systemAt(20, 0).galaxy.name, "Andr\u00f3meda");
  assert.equal(systemAt(20, 0).reference, false);
  assert.equal(
    new Set(Object.values(REFERENCE_STARS).map((s) => s.name)).size,
    Object.keys(REFERENCE_STARS).length,
  );
  for (const g of GALAXIES) assert.ok(worldFromId(`${g.sx * 3}:${g.sz}:0`));
  assert.ok(STAR_TYPES.whiteDwarf.radius < STAR_TYPES.solar.radius);
  assert.ok(STAR_TYPES.redGiant.radius > STAR_TYPES.solar.radius);
  assert.ok(
    stellarExposure(STAR_TYPES.solar, 110) >
      stellarExposure(STAR_TYPES.solar, 320),
  );
});

test("persistent plants use five shared pools and lanterns illuminate only at night", () => {
  const { createWorldObjects } = load("world-objects.js");
  const items = [
    "tree",
    "grass",
    "flowers",
    "fruit",
    "bench",
    "lantern",
    "shelter",
  ].map((type, i) => ({
    type,
    normal: [Math.sin(i), 1, Math.cos(i)],
    createdAt: "2026-12-01T00:00:00Z",
  }));
  for (let reload = 0; reload < 2; reload++) {
    const scene = new THREE.Scene(),
      garden = createWorldObjects(scene);
    garden.set(items);
    assert.equal(scene.children[0].userData.count, 7);
    assert.equal(scene.children[0].children.length, 5);
    const pools = scene.children[0].children;
    assert.ok(pools.every((p) => p.isInstancedMesh));
    assert.ok(pools.reduce((n, p) => n + p.count, 0) > 65);
    assert.equal(pools[4].count, 1);
    const lantern = scene.children.find((object) => object.isPointLight);
    assert.ok(lantern);
    assert.equal(lantern.intensity, 0);
    garden.setNight(1);
    assert.equal(lantern.visible, true);
    assert.equal(lantern.intensity, 5);
    assert.equal(pools[4].material.emissiveIntensity, 2.2);
    garden.setNight(0);
    assert.equal(lantern.visible, false);
    assert.equal(lantern.intensity, 0);
    const matrix = new THREE.Matrix4();
    pools[0].getMatrixAt(0, matrix);
    assert.ok(
      new THREE.Vector3().setFromMatrixPosition(matrix).length() > 18,
      "objects stay above the planet surface",
    );
    garden.set(items);
    assert.equal(
      scene.children[0].children.length,
      5,
      "refresh does not leak meshes",
    );
  }
});

test("many placed lanterns keep a bounded number of real lights", () => {
  const { createWorldObjects } = load("world-objects.js"),
    scene = new THREE.Scene(),
    garden = createWorldObjects(scene),
    lamps = Array.from({ length: 40 }, (_, i) => ({
      type: "lantern",
      normal: [Math.sin(i), 1, Math.cos(i)],
    }));
  garden.set(lamps);
  garden.setNight(1);
  assert.equal(scene.children.filter((object) => object.isPointLight).length, 8);
  assert.ok(scene.children.filter((object) => object.isPointLight).every((light) => light.intensity === 5));
  garden.set([]);
  assert.ok(scene.children.filter((object) => object.isPointLight).every((light) => !light.visible));
});

test("orbits move all twelve stable worlds around their star at different speeds", () => {
  const { orbitalPosition } = load("orbits.js"),
    { sectorWindow } = load("worlds.js"),
    { pointOnJourney } = load("travel-path.js");
  const worlds = sectorWindow(0, 0).filter((w) => w.systemId === "0:0"),
    time = Date.UTC(2026, 11, 1);
  assert.equal(worlds.length, 12);
  for (const w of worlds) {
    const before = JSON.stringify(w),
      a = orbitalPosition(w, time),
      b = orbitalPosition(w, time + 10000);
    assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 12);
    assert.ok(Math.abs(Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z)) < 1e-8);
    assert.equal(
      JSON.stringify(w),
      before,
      "ownership and saved world IDs remain stable",
    );
  }
  const p = pointOnJourney(worlds[0], worlds[1], 1, {}, time + 10000),
    target = orbitalPosition(worlds[1], time + 10000);
  assert.deepEqual(
    JSON.parse(JSON.stringify(p)),
    JSON.parse(JSON.stringify(target)),
    "comets arrive at the moving destination",
  );
});

test("orbital members never catch one another over hours, years or negative sectors", () => {
  const { orbitalPosition } = load("orbits.js"),
    { sectorWindow, systemForWorld } = load("worlds.js");
  const epoch = Date.UTC(2026, 11, 1),
    offsets = [
      0,
      1000,
      60000,
      180000,
      3600000,
      86400000,
      365 * 86400000,
      100 * 365 * 86400000,
    ];
  for (const [x, z] of [
    [0, 0],
    [-31, 12],
    [20, 0],
    [927, -600],
  ]) {
    const worlds = sectorWindow(x, z).filter(
        (w) => w.systemX === x && w.systemZ === z,
      ),
      star = systemForWorld(worlds[0]);
    for (const offset of offsets) {
      const positions = worlds.map((w) => orbitalPosition(w, epoch + offset));
      for (let i = 0; i < worlds.length; i++) {
        const a = positions[i];
        assert.ok(
          Math.hypot(a.x - star.x, a.y - star.y, a.z - star.z) >
            worlds[i].radius + star.star.radius + 20,
        );
        for (let j = i + 1; j < worlds.length; j++) {
          const b = positions[j],
            gap = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
          assert.ok(
            gap > worlds[i].radius + worlds[j].radius + 12,
            `collision ${worlds[i].id}/${worlds[j].id} at ${offset}: ${gap}`,
          );
        }
      }
    }
  }
});

test("the companion never substitutes the retired procedural dog", () => {
  const { makeCompanion } = load("models.js"),
    pet = makeCompanion();
  assert.equal(pet.group.getObjectByName("companion-german-shepherd"), undefined);
  assert.equal(pet.group.children.filter(c => c.visible).length, 0);
  pet.setKind("cat");
  assert.equal(pet.group.userData.pet, "cat");
  const cat = pet.group.children.find((c) => c.visible);
  assert.equal(cat.name, "companion-orange-cat");
  assert.equal(cat.children[0].material.color.getHexString(), "dc7b28");
  assert.ok(cat.getObjectByName("orange-tabby-side-stripe"));
  assert.ok(cat.children.length > 10);
  pet.animate(1);
  pet.setKind("dog");
  assert.equal(pet.group.userData.pet, "dog");
  assert.equal(cat.visible, false);
  assert.equal(pet.group.children.filter(c => c.visible).length, 0);
  const approved = new (require("three").Group)();
  approved.name = "approved-shepherd";
  let animated = false;
  assert.equal(pet.setDogModel(approved, () => { animated = true; }), true);
  assert.equal(approved.visible, true);
  pet.animate(2, 2.8);
  assert.equal(animated, true);
  pet.setKind("cat");
  assert.equal(approved.visible, false);
  pet.setKind("dog");
  assert.equal(approved.visible, true);
  let triangles = 0;
  pet.group.traverse((o) => {
    if (o.geometry)
      triangles +=
        (o.geometry.index?.count || o.geometry.attributes.position.count) / 3;
  });
  assert.ok(triangles < 18000);
});

test("comic bubbles stay inside phone, desktop and landscape viewports", () => {
  const { bubblePlacement } = load("avatar-bubble.js");
  for (const [w, h] of [
    [320, 675],
    [390, 781],
    [1365, 825],
    [740, 350],
  ])
    for (const anchor of [
      { x: 10, y: 20 },
      { x: w / 2, y: h / 2 },
      { x: w + 100, y: h + 100 },
    ]) {
      const width = Math.min(300, w - 24),
        height = Math.min(280, h - 110),
        p = bubblePlacement(anchor, w, h, width, height);
      assert.ok(p.left >= 12 && p.left + width <= w - 12);
      assert.ok(p.top >= 76 && p.top + height <= h - 12);
      assert.ok(p.tail >= 22 && p.tail <= width - 22);
    }
});
