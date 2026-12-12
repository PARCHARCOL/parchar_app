/* Copyright (c) JOSIDIA. Parchar source attribution. */
const test = require("node:test"),
  assert = require("node:assert/strict"),
  { DatabaseSync } = require("node:sqlite");
const { createPlanetDirectory } = require("../lib/planet-directory"),
  {
    planetName,
    canonicalPlanetId,
    legacyPlanetName,
    NAME_CATALOG_VERSION,
  } = require("../lib/planet-identity");

async function setup(t, owners = []) {
  const db = new DatabaseSync(":memory:"),
    queries = [];
  t.after(() => db.close());
  db.exec(
    "CREATE TABLE planet_owners (planet_id TEXT PRIMARY KEY,alias TEXT NOT NULL,client_id INTEGER,health INTEGER)",
  );
  for (const [id, alias] of owners)
    db.prepare("INSERT INTO planet_owners VALUES(?,?,42,70)").run(id, alias);
  const pool = {
    async query(sql, values = []) {
      queries.push({ sql, values });
      const bind = [],
        statement = db.prepare(
          sql.replace(/\$(\d+)/g, (_, n) => {
            bind.push(values[+n - 1]);
            return "?";
          }),
        );
      if (/^SELECT/.test(sql)) return { rows: statement.all(...bind) };
      return { rows: [], rowCount: statement.run(...bind).changes };
    },
  };
  let time = 0;
  const directory = createPlanetDirectory({ pool, now: () => time });
  await directory.init();
  return { db, pool, queries, directory, advance: (ms) => (time += ms) };
}

test("new display names keep canonical addresses and legacy names as aliases", () => {
  assert.equal(planetName("0:0:0"), "Dimidium");
  assert.equal(planetName("0:0:1"), "Galileo");
  assert.equal(legacyPlanetName("0:0:0"), "Jard\u00edn origen");
  assert.equal(legacyPlanetName("0:0:1"), "\u00c1mbar 389");
  assert.equal(canonicalPlanetId("002:00:3"), "2:0:3");
  for (const id of [
    "../0",
    "1:2:4",
    "3000000003:0:0",
    "-3000000001:0:0",
    "0:1000000001:0",
  ])
    assert.equal(planetName(id), null);
});

test("backfill is idempotent, skips malformed legacy rows and finds distant owners without accents", async (t) => {
  const { db, directory } = await setup(t, [
    ["70000:-400:3", "Ana Mar\u00eda D\u00edaz"],
    ["0:0:1", "Luz"],
    ["bad-legacy-id", "Otro"],
  ]);
  const count = db
    .prepare("SELECT COUNT(*) AS n FROM planet_search_terms")
    .get().n;
  await directory.init();
  assert.equal(
    db.prepare("SELECT COUNT(*) AS n FROM planet_search_terms").get().n,
    count,
  );
  for (const q of [
    "ana",
    "  ANA   MARIA ",
    "maria",
    "maria diaz",
    "diaz",
    planetName("70000:-400:3"),
  ]) {
    const result = await directory.search(q);
    assert.equal(result.items[0].planetId, "70000:-400:3");
    assert.deepEqual(Object.keys(result.items[0]).sort(), [
      "claimed",
      "name",
      "ownerAlias",
      "planetId",
    ]);
    assert.equal(result.more, false);
  }
  assert.equal((await directory.search("ambar")).items[0].planetId, "0:0:1");
  assert.equal((await directory.search("galileo")).items[0].planetId, "0:0:1");
  assert.deepEqual((await directory.search("sin coincidencias")).items, []);
});

test("catalog upgrades reindex existing owners once without changing ownership or old lookups", async (t) => {
  const { db, directory } = await setup(t, [
    ["0:0:0", "Paola"],
    ["1:0:0", "Ana"],
  ]);
  db.exec(
    "DELETE FROM planet_search_terms; DELETE FROM planet_search_versions;",
  );
  db.prepare("INSERT INTO planet_search_terms(term,planet_id) VALUES(?,?)").run(
    "jardin origen",
    "0:0:0",
  );
  const before = db
    .prepare("SELECT * FROM planet_owners ORDER BY planet_id")
    .all();
  await directory.init();
  assert.deepEqual(
    db.prepare("SELECT * FROM planet_owners ORDER BY planet_id").all(),
    before,
  );
  assert.equal(
    (await directory.search("jardin origen")).items[0].name,
    "Dimidium",
  );
  assert.equal((await directory.search("dimidium")).items[0].planetId, "0:0:0");
  assert.equal((await directory.search("asgard")).items[0].planetId, "1:0:0");
  assert.equal(
    db
      .prepare(
        "SELECT catalog_version FROM planet_search_versions WHERE planet_id='0:0:0'",
      )
      .get().catalog_version,
    NAME_CATALOG_VERSION,
  );
  const count = db
    .prepare("SELECT COUNT(*) AS n FROM planet_search_terms")
    .get().n;
  await directory.init();
  assert.equal(
    db.prepare("SELECT COUNT(*) AS n FROM planet_search_terms").get().n,
    count,
  );
});

test("ligatures in astronomical names are searchable from an ordinary keyboard", async (t) => {
  const { planetReference } = require("../lib/planet-identity");
  const id = Array.from({ length: 4000 }, (_, i) => `${i + 3}:1:0`).find(
    (id) => planetReference(id).referenceName === "\u00c6gir",
  );
  assert.ok(id);
  const { directory } = await setup(t, [[id, "Visitante"]]);
  assert.equal((await directory.search("aegir")).items[0].planetId, id);
});

test("exact codes resolve occupied and free planets without exposing private account ids", async (t) => {
  const { directory } = await setup(t, [["2:0:3", "Luna"]]);
  const owned = (await directory.search("002:00:3")).items[0];
  assert.equal(owned.planetId, "2:0:3");
  assert.equal(owned.ownerAlias, "Luna");
  assert.equal(owned.claimed, true);
  const free = (await directory.search("200000:12:2")).items[0];
  assert.equal(free.claimed, false);
  assert.equal(free.name, planetName(free.planetId));
  assert.equal(free.ownerAlias, "");
  assert.equal(JSON.stringify(owned).includes("client"), false);
});

test("prefix terms use the index, deduplicate matches and bound public results", async (t) => {
  const { directory, pool, db } = await setup(t);
  const owners = Array.from({ length: 30 }, (_, i) => ({
    planet_id: `${i}:0:0`,
    alias: "Aurora Celeste",
  }));
  for (const r of owners)
    await pool.query(
      "INSERT INTO planet_owners(planet_id,alias) VALUES($1,$2)",
      [r.planet_id, r.alias],
    );
  await directory.register(pool, owners);
  const result = await directory.search("aur");
  assert.equal(result.items.length, 20);
  assert.equal(new Set(result.items.map((p) => p.planetId)).size, 20);
  assert.equal(result.more, true);
  const { rows } = await pool.query(
    "SELECT * FROM planet_search_terms WHERE term >= $1 AND term < $2",
    ["aur", "aus"],
  );
  assert.ok(rows.length >= 30);
  const plan = db
    .prepare(
      "EXPLAIN QUERY PLAN SELECT DISTINCT o.planet_id,o.alias FROM planet_search_terms s JOIN planet_owners o ON o.planet_id=s.planet_id WHERE s.term >= ? AND s.term < ? ORDER BY o.planet_id LIMIT 21",
    )
    .all("aur", "aus");
  assert.ok(
    plan.some(
      (p) =>
        /SEARCH s USING COVERING INDEX/.test(p.detail) &&
        /term>\? AND term<\?/.test(p.detail),
    ),
  );
});

test("concurrent searches share cached public reads; claims invalidate cached misses", async (t) => {
  const { directory, pool, queries, advance } = await setup(t);
  await Promise.all(
    Array.from({ length: 1000 }, () => directory.search("parcero")),
  );
  assert.equal(queries.filter((q) => /SELECT DISTINCT/.test(q.sql)).length, 1);
  await pool.query("INSERT INTO planet_owners(planet_id,alias) VALUES($1,$2)", [
    "4:5:2",
    "Parcero",
  ]);
  await directory.register(pool, [{ planet_id: "4:5:2", alias: "Parcero" }]);
  directory.invalidate();
  assert.equal((await directory.search("parcero")).items.length, 1);
  advance(6000);
  await directory.search("parcero");
  assert.equal(queries.filter((q) => /SELECT DISTINCT/.test(q.sql)).length, 3);
});

test("invalid queries cannot become SQL wildcards or statements", async (t) => {
  const { directory, queries } = await setup(t, [["0:0:0", "Luna"]]);
  for (const q of [null, "", "a", "%", "x".repeat(81)])
    await assert.rejects(() => directory.search(q), { status: 400 });
  assert.deepEqual((await directory.search("x%' OR 1=1;--")).items, []);
  assert.equal((await directory.search("luna")).items.length, 1);
  const q = queries.find((q) => q.values.includes("x or 1 1"));
  assert.ok(q && q.sql.includes("$1") && !q.sql.includes("OR 1=1"));
});
