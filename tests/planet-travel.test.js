/* Copyright (c) JOSIDIA. Parchar source attribution. */
const test = require("node:test"),
  assert = require("node:assert/strict");
const { DatabaseSync } = require("node:sqlite");
const { randomUUID } = require("node:crypto");
const { createPlanetTravel } = require("../lib/planet-travel");
const { MAX_TRAVEL_MS } = require("../lib/planet-travel-rules");
const { planetId } = require("../lib/planet-community");
async function setup(t) {
  const db = new DatabaseSync(":memory:");
  let time = Date.now(),
    reads = 0;
  const pool = {
    async query(sql, values = []) {
      const binds = [],
        st = db.prepare(
          sql.replace(/\$(\d+)/g, (_, n) => {
            binds.push(values[+n - 1]);
            return "?";
          }),
        );
      if (/^SELECT/i.test(sql)) {
        reads++;
        return { rows: st.all(...binds) };
      }
      const r = st.run(...binds);
      return { rows: [], rowCount: Number(r.changes) };
    },
  };
  const sendJson = (res, status, data) => Object.assign(res, { status, data });
  const travel = createPlanetTravel({
    pool,
    sendJson,
    parseJsonBody: async (r) => r.body,
    requireClientAuth: async (req, res) => {
      if (req.actor) return { client: { id: req.actor } };
      sendJson(res, 401, { error: "Inicia sesion" });
    },
    validatePlanetId: planetId,
    now: () => time,
  });
  await travel.init();
  t.after(() => {
    travel.close();
    db.close();
  });
  const call = async (
    path = "",
    { actor = 0, body, method = body ? "POST" : "GET" } = {},
  ) => {
    const res = {};
    await travel.handle(
      { method, actor, body },
      res,
      new URL("http://test/api/planets/travels" + path),
    );
    return res;
  };
  const start = (actor = 1, extra = {}) =>
    call("", {
      actor,
      body: {
        id: randomUUID(),
        fromId: "0:0:0",
        toId: "1:0:0",
        duration: 5600,
        ...extra,
      },
    });
  return {
    db,
    call,
    start,
    advance: (ms) => {
      time += ms;
    },
    reads: () => reads,
  };
}
test("travel publishing is authenticated, scoped to the account and never exposes identity", async (t) => {
  const { call, start } = await setup(t);
  assert.equal((await start(0)).status, 401);
  const own = await start();
  assert.equal(own.status, 201);
  const feed = await call("?sx=0&sz=0");
  assert.equal(feed.data.items.length, 1);
  assert.doesNotMatch(
    JSON.stringify(feed.data),
    /client_id|actor_id|alias|fullName|email|token/,
  );
  await call("/" + own.data.id + "/end", { actor: 2, method: "POST" });
  assert.equal((await call("?sx=0&sz=0")).data.items.length, 1);
  await call("/" + own.data.id + "/end", { actor: 1, method: "POST" });
  assert.equal((await call("?sx=0&sz=0")).data.items.length, 0);
});
test("simultaneous travel writes cannot bypass cooldown and retries are idempotent", async (t) => {
  const { start, call, advance } = await setup(t);
  const results = await Promise.all([start(), start()]);
  assert.equal(results.filter((r) => r.status === 201).length, 1);
  assert.equal(results.filter((r) => r.status === 429).length, 1);
  const first = results.find((r) => r.status === 201).data;
  const retry = await start(1, { id: first.id });
  assert.equal(retry.status, 200);
  assert.equal(retry.data.startedAt, first.startedAt);
  advance(9000);
  assert.equal((await call("?sx=0&sz=0")).data.items.length, 0);
  assert.equal((await start()).status, 201);
});
test("invalid coordinates, equal endpoints, oversized trips and invalid durations are rejected", async (t) => {
  const { start, call } = await setup(t);
  for (const extra of [
    { fromId: "evil" },
    { toId: "0:0:0" },
    { fromId: "-3000000001:0:0" },
    { duration: 0 },
    { duration: MAX_TRAVEL_MS + 1 },
    { duration: "5000" },
    { id: "fake" },
  ])
    assert.equal((await start(1, extra)).status, 400);
  for (const query of [
    "?sx=nan&sz=0",
    "?sx=1.2&sz=0",
    "?sx=1000000001&sz=0",
    "?sx=0",
  ])
    assert.equal((await call(query)).status, 400);
});
test("the shared feed is bounded, batches 1000 reads and follows a crossing journey", async (t) => {
  const { start, call, advance, reads } = await setup(t);
  await start(1, { fromId: "-30:0:0", toId: "30:0:0", duration: 7000 });
  assert.equal((await call("?sx=0&sz=0")).data.items.length, 0);
  advance(3500);
  const before = reads();
  const rows = await Promise.all(
    Array.from({ length: 1000 }, () => call("?sx=0&sz=0")),
  );
  assert.equal(reads() - before, 1);
  assert.ok(rows.every((r) => r.data.items.length === 1));
  for (let i = 2; i < 140; i++) assert.equal((await start(i)).status, 201);
  const full = await call("?sx=0&sz=0");
  assert.equal(full.data.items.length, 128);
  assert.equal(full.data.more, true);
  advance(8000);
  assert.equal((await call("?sx=0&sz=0")).data.items.length, 0);
});

test("long scenic journeys remain visible and cannot be replaced halfway through", async (t) => {
  const { start, call, advance } = await setup(t);
  const first = await start(1, { duration: 60000 });
  assert.equal(first.status, 201);
  advance(30000);
  assert.equal((await call("?sx=0&sz=0")).data.items.length, 1);
  assert.equal((await start(1, { duration: 60000 })).status, 429);
  await call("/" + first.data.id + "/end", { actor: 1, method: "POST" });
  assert.equal((await start(1, { duration: 60000 })).status, 201);
});

test("the public feed follows eased departure rather than the obsolete linear position",async t=>{
  const {start,call,advance}=await setup(t);await start(1,{fromId:"-30:0:0",toId:"30:0:0",duration:60000});advance(15000);
  assert.equal((await call("?sx=-8&sz=0")).data.items.length,1);
  assert.equal((await call("?sx=-4&sz=0")).data.items.length,0);
});
