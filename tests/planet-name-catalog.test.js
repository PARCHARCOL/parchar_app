/* Copyright (c) JOSIDIA. Parchar source attribution. */
const test = require("node:test"),
  assert = require("node:assert/strict"),
  path = require("node:path"),
  vm = require("node:vm"),
  { buildSync } = require("esbuild");
const catalog = require("../lib/planet-name-catalog.json"),
  identity = require("../lib/planet-identity");
const ctx = { module: { exports: {} }, require, console };
vm.runInNewContext(
  buildSync({
    entryPoints: [path.join(__dirname, "../src/planet/worlds.js")],
    bundle: true,
    format: "cjs",
    platform: "node",
    write: false,
  }).outputFiles[0].text,
  ctx,
);
const { worldFromId, systemAt, sectorWindow } = ctx.module.exports;
test("catalog includes the supplied astronomical references and the requested fictional places", () => {
  assert.equal(catalog.starNames.length, 444);
  assert.equal(catalog.constellationNames.length, 88);
  assert.equal(catalog.galaxyNames.length, 25);
  assert.equal(catalog.fictionNames.length, 20);
  for (const list of [
    catalog.astronomicalNames,
    catalog.starNames,
    catalog.galaxyNames,
    catalog.constellationNames,
    catalog.fictionNames,
  ]) {
    assert.equal(new Set(list).size, list.length);
    assert.ok(
      list.every((n) => typeof n === "string" && n.length > 0 && n.length < 80),
    );
  }
  for (const n of ["Dimidium", "Galileo", "Enaiposha", "\u00c6gir"])
    assert.ok(catalog.astronomicalNames.includes(n));
  for (const n of ["Asgard", "Vormir", "Morag", "Xandar", "Knowhere", "Sakaar"])
    assert.ok(catalog.fictionNames.includes(n));
  assert.ok(!catalog.astronomicalNames.some((n) => /no oficial/.test(n)));
  assert.ok(!catalog.galaxyNames.includes("Cruz de Einstein"));
  assert.ok(catalog.unofficialNames.includes("Regulus b"));
});
test("the first twelve worlds visibly include both families without changing addresses or orbits", () => {
  const expected = [
    "Dimidium",
    "Galileo",
    "Hypatia",
    "Quijote",
    "Asgard",
    "Vormir",
    "Morag",
    "Xandar",
    "Knowhere",
    "Sakaar",
    "Tit\u00e1n",
    "Nidavellir",
  ];
  for (let i = 0; i < 12; i++) {
    const id = `${Math.floor(i / 4)}:0:${i % 4}`,
      world = worldFromId(id);
    assert.equal(world.id, id);
    assert.equal(world.name, expected[i]);
    assert.equal(world.orbit, i);
    assert.equal(world.nameOrigin, i < 4 ? "astronomy" : "fiction");
    assert.equal(
      world.seed,
      i ? identity.worldHash(...id.split(":").map(Number)) : 73,
    );
  }
  assert.equal(systemAt(0, 0).name, "Sol");
  assert.equal(systemAt(1, 0).name, "Sirio B");
});
test("distant names are deterministic, complete and independent from planet physics", () => {
  const bases = new Set();
  for (let i = 0; i < 8000; i++) {
    const id = `${i + 3}:-2:${i % 4}`,
      a = identity.planetReference(id),
      w = worldFromId(id);
    assert.equal(a.name, identity.planetName(id));
    assert.equal(w.name, a.name);
    assert.equal(w.name, worldFromId(id).name);
    bases.add(a.referenceName);
    assert.ok(w.radius >= 16 && w.radius <= 22);
    assert.equal(w.orbit, (((w.sx % 3) + 3) % 3) * 4 + w.slot);
  }
  for (const n of catalog.fictionNames) assert.ok(bases.has(n), n);
  assert.equal(sectorWindow(0, 0).length, 108);
});
test("real star references and catalog galaxies have stable unique addresses", () => {
  for (const [x, z] of [
    [0, 0],
    [-1, 0],
    [1, 0],
    [0, 1],
    [0, -1],
  ])
    assert.equal(systemAt(x, z).reference, true);
  const system = systemAt(20, 0);
  assert.equal(system.reference, false);
  assert.ok(
    catalog.starNames.some((n) => system.name.startsWith("Sistema " + n + " ")),
  );
  const names = sectorWindow(0, 0).map((w) => w.name);
  assert.equal(new Set(names).size, names.length);
});
