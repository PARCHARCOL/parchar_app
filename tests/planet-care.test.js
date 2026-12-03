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
test("astronomy references do not rename fictional planets or repeat real stars across sectors", () => {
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
