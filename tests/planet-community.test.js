/* Copyright (c) JOSIDIA. Parchar source attribution. */
const test = require("node:test"),
  assert = require("node:assert/strict"),
  { DatabaseSync } = require("node:sqlite");
const { createCreativeWall } = require("../lib/creative-wall"),
  {
    createPlanetCommunity,
    planetId,
    vitality,
  } = require("../lib/planet-community");
async function setup(t) {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  let time = Date.parse("2026-12-01T12:00:00Z");
  const queued = [];
  const queries = [];
  const pool = {
    async query(sql, values = []) {
      queries.push(sql);
      const bind = [],
        st = db.prepare(
          sql.replace(/\$(\d+)/g, (_, n) => {
            bind.push(values[Number(n) - 1]);
            return "?";
          }),
        );
      if (/^\s*SELECT/i.test(sql)) return { rows: st.all(...bind) };
      const r = st.run(...bind);
      return { rows: [], rowCount: Number(r.changes) };
    },
  };
  const sendJson = (res, status, data) => Object.assign(res, { status, data }),
    requireClientAuth = async (req, res) => {
      if (!req.actor) {
        sendJson(res, 401, { error: "Inicia sesion" });
        return null;
      }
      return { client: { id: req.actor } };
    },
    moderation = {
      init: async () =>
        db.exec(
          "CREATE TABLE creative_moderation (post_id TEXT PRIMARY KEY,state TEXT)",
        ),
      duplicate: async () => false,
      enqueue: async (id, p) => queued.push({ id, p }),
      summary: async () => ({}),
      decision: async () => ({}),
    },
    wall = createCreativeWall({
      pool,
      sendJson,
      parseJsonBody: async (r) => r.body,
      requireClientAuth,
      moderation,
    });
  await wall.init();
  const community = createPlanetCommunity({
    pool,
    sendJson,
    parseJsonBody: async (r) => r.body,
    requireClientAuth,
    moderation,
    now: () => time,
  });
  await community.init();
  t.after(() => community.close());
  const call = async (path, { actor = 1, method = "GET", body = {} } = {}) => {
    const res = {};
    await community.handle(
      {
        method,
        body,
        actor,
        headers: actor ? { authorization: "Bearer qa" } : {},
      },
      res,
      new URL("http://test/api/planets" + path),
    );
    return res;
  };
  const claim = async (id, actor) => {
    const r = await call("/" + id + "/claim", {
      method: "POST",
      actor,
      body: { alias: "Parcero " + actor },
    });
    assert.equal(r.status, 200, JSON.stringify(r));
  };
  const adminCall = async (
    path,
    { role = "admin", method = "GET", body = {} } = {},
  ) => {
    const res = {};
    await community.handleAdmin(
      { method, body },
      res,
      new URL("http://test/api/admin/planets/" + path),
      role ? { staff: { id: 99, username: "administrator", role } } : null,
    );
    return res;
  };
  const grant = async (
    id,
    visitor,
    owner,
    scopes = { publish: true, care: true },
  ) => {
    await call("/" + id + "/access", {
      method: "POST",
      actor: visitor,
      body: { alias: "Parcero " + visitor },
    });
    const idReq = (await call("/me", { actor: owner })).data.requests.find(
      (r) => r.alias === "Parcero " + visitor,
    ).id;
    const r = await call("/" + id + "/access/" + idReq, {
      method: "POST",
      actor: owner,
      body: { action: "approve", ...scopes },
    });
    assert.equal(r.status, 200);
    return idReq;
  };
  const approve = async (id) => {
    const res = {};
    await wall.handle(
      { method: "POST", body: { action: "aprobar" } },
      res,
      new URL(`http://test/api/admin/creative/${id}/moderate`),
      { staff: { role: "asesor", username: "local-test" } },
    );
    assert.equal(res.status, 200, JSON.stringify(res));
  };
  return {
    db,
    pool,
    wall,
    call,
    adminCall,
    claim,
    grant,
    approve,
    queued,
    moderation,
    queries,
    advance: (ms) => (time += ms),
  };
}
test("public search indexes claims atomically and never exposes account ids", async (t) => {
  const { call, claim, db } = await setup(t);
  assert.equal(
    (await call("/search?q=parcero", { actor: 0 })).data.items.length,
    0,
  );
  await claim("70000:-400:3", 1);
  const found = await call("/search?q=parcero", { actor: 0 });
  assert.equal(found.status, 200);
  assert.equal(found.data.items[0].planetId, "70000:-400:3");
  assert.equal(found.data.items[0].ownerAlias, "Parcero 1");
  assert.equal(JSON.stringify(found.data).includes("client_id"), false);
  assert.equal((await call("/search?q=p", { actor: 0 })).status, 400);
  assert.equal(
    (await call("/search", { actor: 0, method: "POST" })).status,
    401,
  );
  db.exec(
    "CREATE TRIGGER search_failure BEFORE INSERT ON planet_search_terms BEGIN SELECT RAISE(ABORT,'simulated_index_failure'); END",
  );
  const failed = await call("/0:0:0/claim", {
    actor: 2,
    method: "POST",
    body: { alias: "Luna" },
  });
  assert.equal(failed.status, 500);
  assert.equal(
    db
      .prepare(
        "SELECT COUNT(*) AS n FROM planet_owners WHERE planet_id='0:0:0'",
      )
      .get().n,
    0,
  );
});

test("planet presence synchronizes nearby walkers without exposing account identifiers", async (t) => {
  const { call, claim, grant, advance } = await setup(t);
  await claim("0:0:0", 1);
  const pose = {
    mode: "walk",
    normal: [0, 1, 0],
    heading: [0, 0, 1],
  };
  assert.equal(
    (await call("/0:0:0/presence", { actor: 0, method: "POST", body: pose }))
      .status,
    401,
  );
  const owner = await call("/0:0:0/presence", {
    actor: 1,
    method: "POST",
    body: pose,
  });
  assert.equal(owner.status, 200);
  assert.equal(owner.data.items.length, 0);
  await call("/me/profile", {
    actor: 2,
    method: "POST",
    body: { avatar: "woman" },
  });
  const visitor = await call("/0:0:0/presence", {
    actor: 2,
    method: "POST",
    body: { ...pose, normal: [0.02, 0.9998, 0] },
  });
  assert.equal(visitor.status, 200);
  assert.equal(visitor.data.items.length, 1);
  assert.equal(visitor.data.items[0].id, owner.data.selfId);
  assert.equal(visitor.data.items[0].alias, "Parcero 1");
  assert.equal(visitor.data.items[0].avatar, "man");
  assert.deepEqual(visitor.data.items[0].normal, [0, 1, 0]);
  assert.doesNotMatch(JSON.stringify(visitor.data), /client_id|visitor_id|email/);
  await grant("0:0:0", 2, 1);
  const visible = await call("/0:0:0/presence", {
    actor: 1,
    method: "POST",
    body: pose,
  });
  assert.equal(visible.data.items[0].id, visitor.data.selfId);
  assert.equal(visible.data.items[0].alias, "Parcero 2");
  assert.equal(visible.data.items[0].avatar, "woman");
  assert.equal(
    (
      await call("/0:0:0/presence", {
        actor: 1,
        method: "POST",
        body: { ...pose, avatar: "woman" },
      })
    ).status,
    400,
  );
  assert.equal(
    (await call("/0:0:0/presence", {
      actor: 1,
      method: "POST",
      body: { ...pose, heading: [0, 1, 0] },
    })).status,
    400,
  );
  advance(13000);
  assert.equal(
    (await call("/0:0:0/presence", {
      actor: 1,
      method: "POST",
      body: pose,
    })).data.items.length,
    0,
  );
  assert.equal(
    (await call("/0:0:0/presence", { actor: 2, method: "DELETE" })).status,
    200,
  );
});

test("administrative relocation rejects missing authentication and advisor roles", async (t) => {
  const { claim, adminCall, db } = await setup(t);
  await claim("3:1:0", 1);
  for (const [role, status] of [
    [null, 401],
    ["asesor", 403],
    ["client", 403],
  ]) {
    assert.equal(
      (await adminCall("3:1:0?destination=1:0:1", { role })).status,
      status,
    );
    assert.equal(
      (
        await adminCall("3:1:0/relocate", {
          role,
          method: "POST",
          body: {
            confirmed: true,
            expectedOwnerId: 1,
            expectedAlias: "Parcero 1",
            toPlanetId: "1:0:1",
          },
        })
      ).status,
      status,
    );
  }
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM planet_moves").get().n, 0);
});

test("administrator relocation preserves the same owner and records an idempotent audited move", async (t) => {
  const { claim, call, adminCall, db } = await setup(t);
  await claim("3:1:0", 1);
  const post = await call("/3:1:0/posts", {
    method: "POST",
    body: {
      alias: "Jhon",
      title: "Mi mensaje",
      text: "Contenido que no debe borrarse.",
      moderationConsent: true,
    },
  });
  assert.equal(post.status, 201);
  const preview = await adminCall("3:1:0?destination=1:0:1");
  assert.equal(preview.status, 200);
  assert.equal(preview.data.from.ownerId, 1);
  assert.equal(preview.data.from.posts, 1);
  assert.equal(preview.data.to.name, "Vormir");
  assert.equal(preview.data.to.claimed, false);
  const body = {
    confirmed: true,
    expectedOwnerId: preview.data.from.ownerId,
    expectedAlias: preview.data.from.ownerAlias,
    toPlanetId: preview.data.to.planetId,
  };
  const moved = await adminCall("3:1:0/relocate", { method: "POST", body });
  assert.equal(moved.status, 200, JSON.stringify(moved));
  assert.equal((await call("/me")).data.planetId, "1:0:1");
  assert.equal((await call("/3:1:0")).data.claimed, false);
  assert.equal(
    db
      .prepare("SELECT planet_id FROM planet_posts WHERE post_id=?")
      .get(post.data.id).planet_id,
    "1:0:1",
  );
  const audit = db
    .prepare(
      "SELECT m.*,o.staff_id,o.staff_username FROM planet_moves m JOIN planet_move_operators o ON o.move_id=m.id",
    )
    .get();
  assert.equal(audit.client_id, 1);
  assert.equal(audit.staff_id, "99");
  assert.equal(audit.staff_username, "administrator");
  assert.equal(
    (await adminCall("3:1:0/relocate", { method: "POST", body })).data.replayed,
    true,
  );
  assert.equal(
    db.prepare("SELECT COUNT(*) AS n FROM planet_move_operators").get().n,
    1,
  );
  assert.equal((await adminCall("1:0:1?destination=3:1:0")).data.from.posts, 1);
});

test("administrative moves recheck the exact owner, alias, confirmation and destination", async (t) => {
  const { claim, call, adminCall, db } = await setup(t);
  await claim("3:1:0", 1);
  await claim("0:0:0", 2);
  const valid = {
    confirmed: true,
    expectedOwnerId: 1,
    expectedAlias: "Parcero 1",
    toPlanetId: "1:0:1",
  };
  for (const [change, status] of [
    [{ expectedOwnerId: 2 }, 409],
    [{ expectedAlias: "Otra persona" }, 409],
    [{ confirmed: false }, 400],
    [{ expectedOwnerId: "1" }, 400],
    [{ toPlanetId: "0:0:0" }, 409],
    [{ toPlanetId: "3:1:0" }, 400],
    [{ toPlanetId: "invalid" }, 400],
  ])
    assert.equal(
      (
        await adminCall("3:1:0/relocate", {
          method: "POST",
          body: { ...valid, ...change },
        })
      ).status,
      status,
    );
  assert.equal((await adminCall("9:9:0?destination=1:0:1")).status, 404);
  assert.equal(
    (await adminCall("3:1:0/unknown", { method: "POST", body: valid })).status,
    404,
  );
  assert.equal((await call("/me")).data.planetId, "3:1:0");
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM planet_moves").get().n, 0);
});

test("administrative moves roll back ownership, content and directory when audit recording fails", async (t) => {
  const { claim, call, adminCall, db } = await setup(t);
  await claim("3:1:0", 1);
  const post = await call("/3:1:0/posts", {
    method: "POST",
    body: {
      alias: "Autor",
      title: "Conservar",
      text: "Este contenido no cambia si falla el traslado.",
      moderationConsent: true,
    },
  });
  const payload = db
    .prepare("SELECT payload FROM creative_posts WHERE id=?")
    .get(post.data.id).payload;
  db.exec(
    "CREATE TRIGGER operator_failure BEFORE INSERT ON planet_move_operators BEGIN SELECT RAISE(ABORT,'simulated_operator_failure'); END",
  );
  const moved = await adminCall("3:1:0/relocate", {
    method: "POST",
    body: {
      confirmed: true,
      expectedOwnerId: 1,
      expectedAlias: "Parcero 1",
      toPlanetId: "1:0:1",
    },
  });
  assert.equal(moved.status, 500);
  assert.equal((await call("/me")).data.planetId, "3:1:0");
  assert.equal((await call("/1:0:1")).data.claimed, false);
  assert.equal(
    db
      .prepare("SELECT payload FROM creative_posts WHERE id=?")
      .get(post.data.id).payload,
    payload,
  );
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM planet_moves").get().n, 0);
  assert.equal(
    (await call("/search?q=parcero")).data.items[0].planetId,
    "3:1:0",
  );
});

test("owner relocation preserves posts, progress, permissions and private history atomically", async (t) => {
  const { call, claim, grant, db, moderation, approve } = await setup(t);
  const from = "3:1:0",
    to = "1:0:1";
  await claim(from, 1);
  const access = await grant(from, 2, 1, {
    publish: true,
    care: true,
    build: true,
  });
  const date = "2026-12-01T12:00:00.000Z";
  db.prepare(
    "UPDATE planet_owners SET health=72,tree_count=4 WHERE planet_id=?",
  ).run(from);
  db.prepare(
    "UPDATE planet_inventory SET water=5,seeds=3,materials=7 WHERE client_id=1",
  ).run();
  db.prepare(
    "INSERT INTO planet_profiles(client_id,pet) VALUES(1,'cat')",
  ).run();
  const post = await call(`/${from}/posts`, {
    method: "POST",
    body: {
      alias: "Jhon",
      title: "Mi planeta",
      text: "Un mensaje que debe conservarse.",
      normal: [0, 1, 0],
      moderationConsent: true,
    },
  });
  assert.equal(post.status, 201);
  await approve(post.data.id);
  const comment = await call(`/${from}/posts/${post.data.id}/comments`, {
    actor: 2,
    method: "POST",
    body: {
      alias: "Visitante",
      text: "Una conversacion que sigue aqui.",
      moderationConsent: true,
    },
  });
  assert.equal(comment.status, 201);
  await approve(comment.data.id);
  await call(`/${from}/posts/${post.data.id}/reaction`, {
    actor: 2,
    method: "POST",
    body: { reaction: "love" },
  });
  db.prepare(
    "INSERT INTO planet_favors VALUES('favor',?,2,'plant','2026-12-01','done',?,?)",
  ).run(from, date, date);
  db.prepare(
    "INSERT INTO planet_objects VALUES('favor',?,'oak','[0,1,0]',?)",
  ).run(from, date);
  db.prepare(
    "INSERT INTO planet_work_sites VALUES('favor',?,'plant','[0,1,0]')",
  ).run(from);
  db.prepare(
    "INSERT INTO planet_chains VALUES('chain',1,2,'favor','active',?,NULL)",
  ).run(date);
  moderation.checkText = async () => {};
  const message = await call(`/${from}/dialogue`, {
    actor: 2,
    method: "POST",
    body: {
      text: "Hola propietario",
      requestId: "00000000-0000-4000-8000-000000000001",
      processingConsent: true,
    },
  });
  assert.equal(message.status, 200);
  const thread = message.data.threadId;
  const ownerBefore = db
    .prepare("SELECT * FROM planet_owners WHERE client_id=1")
    .get();
  const inventoryBefore = (await call("/me")).data.inventory;
  await call("/search?q=parcero"); // Prime directory cache before relocating.
  const move = () =>
    call(`/${to}/relocate`, {
      method: "POST",
      body: { fromPlanetId: from, confirmed: true },
    });
  const result = await move();
  assert.equal(result.status, 200, JSON.stringify(result));
  assert.equal(result.data.planetId, to);
  assert.deepEqual(
    { ...db.prepare("SELECT * FROM planet_owners WHERE client_id=1").get() },
    { ...ownerBefore, planet_id: to },
  );
  for (const table of [
    "planet_access",
    "planet_posts",
    "planet_objects",
    "planet_work_sites",
    "planet_favors",
    "planet_dialogues",
  ])
    assert.equal(
      db
        .prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE planet_id=?`)
        .get(from).n,
      0,
      table,
    );
  for (const id of [post.data.id, comment.data.id]) {
    const record = db
      .prepare("SELECT * FROM creative_posts WHERE id=?")
      .get(id);
    assert.equal(JSON.parse(record.payload).planetId, to);
    assert.equal(record.status, "activo");
    assert.equal(
      db.prepare("SELECT planet_id FROM planet_posts WHERE post_id=?").get(id)
        .planet_id,
      to,
    );
  }
  assert.equal(
    (await call(`/${to}/posts/${post.data.id}`)).data.reactions.love,
    1,
  );
  assert.equal(
    (await call(`/${to}/posts/${post.data.id}/comments`)).data.items[0].id,
    comment.data.id,
  );
  assert.equal((await call(`/${from}/posts/${post.data.id}`)).status, 404);
  const state = (await call(`/${to}`)).data;
  assert.equal(state.capabilities.owner, true);
  assert.equal(state.objects[0].id, "favor");
  assert.equal(
    (await call(`/${to}`, { actor: 2 })).data.capabilities.build,
    true,
  );
  assert.equal(
    db
      .prepare("SELECT allowed FROM planet_build_access WHERE access_id=?")
      .get(access).allowed,
    1,
  );
  assert.equal((await call("/me")).data.planetId, to);
  assert.deepEqual((await call("/me")).data.inventory, inventoryBefore);
  assert.equal(
    db.prepare("SELECT pet FROM planet_profiles WHERE client_id=1").get().pet,
    "cat",
  );
  assert.equal(
    db.prepare("SELECT source_favor FROM planet_chains WHERE id='chain'").get()
      .source_favor,
    "favor",
  );
  assert.equal(
    (await call(`/${to}/dialogue?thread=${thread}`)).data.items[0].text,
    "Hola propietario",
  );
  assert.equal(
    (await call(`/${to}/dialogue`, { actor: 2 })).data.threadId,
    thread,
  );
  const found = (await call("/search?q=parcero")).data.items;
  assert.ok(found.some((p) => p.planetId === to));
  assert.ok(!found.some((p) => p.planetId === from));
  assert.equal((await move()).data.replayed, true);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM planet_moves").get().n, 1);
  await claim(from, 3);
  assert.equal(
    (await call(`/${from}/dialogue?thread=${thread}`, { actor: 3 })).status,
    404,
  );
  assert.equal((await call(`/${from}`, { actor: 3 })).data.items.length, 0);
  assert.equal(
    (await call(`/${to}/dialogue?thread=${thread}`, { actor: 3 })).status,
    403,
  );
});

test("relocation requires authentication, explicit confirmation and current ownership", async (t) => {
  const { call, claim, db } = await setup(t);
  await claim("3:1:0", 1);
  await claim("0:0:0", 2);
  const body = { fromPlanetId: "3:1:0", confirmed: true };
  assert.equal(
    (await call("/1:0:1/relocate", { method: "POST", actor: 0, body })).status,
    401,
  );
  assert.equal(
    (await call("/1:0:1/relocate", { method: "POST", actor: 2, body })).status,
    409,
  );
  assert.equal(
    (await call("/1:0:1/relocate", { method: "POST", actor: 3, body })).status,
    409,
  );
  assert.equal(
    (
      await call("/1:0:1/relocate", {
        method: "POST",
        body: { fromPlanetId: "3:1:0" },
      })
    ).status,
    400,
  );
  assert.equal(
    (await call("/3:1:0/relocate", { method: "POST", body })).status,
    400,
  );
  assert.equal(
    (await call("/1:0:4/relocate", { method: "POST", body })).status,
    400,
  );
  assert.equal(
    (await call("/0:0:0/relocate", { method: "POST", body })).status,
    409,
  );
  assert.equal(
    (
      await call("/1:0:1/relocate", {
        method: "POST",
        body: { ...body, fromPlanetId: "2:0:0" },
      })
    ).status,
    409,
  );
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM planet_moves").get().n, 0);
  assert.equal((await call("/me")).data.planetId, "3:1:0");
});

test("relocation refuses residual destination data and rolls back every change on failure", async (t) => {
  const { call, claim, db } = await setup(t);
  await claim("3:1:0", 1);
  const body = { fromPlanetId: "3:1:0", confirmed: true };
  db.prepare(
    "INSERT INTO planet_dialogues VALUES('private','1:0:1',2,'date','date')",
  ).run();
  assert.equal(
    (await call("/1:0:1/relocate", { method: "POST", body })).status,
    409,
  );
  db.prepare("DELETE FROM planet_dialogues WHERE id='private'").run();
  const post = await call("/3:1:0/posts", {
    method: "POST",
    body: {
      title: "Conservar",
      text: "Mi contenido debe quedarse intacto.",
      alias: "Autor",
      moderationConsent: true,
    },
  });
  assert.equal(post.status, 201);
  const original = db
    .prepare("SELECT payload FROM creative_posts WHERE id=?")
    .get(post.data.id).payload;
  db.exec(
    "CREATE TRIGGER move_failure BEFORE INSERT ON planet_moves BEGIN SELECT RAISE(ABORT,'simulated_move_failure'); END",
  );
  assert.equal(
    (await call("/1:0:1/relocate", { method: "POST", body })).status,
    500,
  );
  assert.equal((await call("/me")).data.planetId, "3:1:0");
  assert.equal((await call("/1:0:1")).data.claimed, false);
  assert.equal(
    db
      .prepare("SELECT payload FROM creative_posts WHERE id=?")
      .get(post.data.id).payload,
    original,
  );
  assert.equal(
    db
      .prepare("SELECT planet_id FROM planet_posts WHERE post_id=?")
      .get(post.data.id).planet_id,
    "3:1:0",
  );
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM planet_moves").get().n, 0);
  assert.equal(
    (await call("/search?q=parcero")).data.items[0].planetId,
    "3:1:0",
  );
});

test("concurrent relocation attempts keep exactly one planet per account and destination", async (t) => {
  const { call, claim, db } = await setup(t);
  await claim("3:1:0", 1);
  await claim("3:1:1", 2);
  const result = await Promise.all(
    [1, 2].map((actor) =>
      call("/1:0:1/relocate", {
        actor,
        method: "POST",
        body: {
          fromPlanetId: actor === 1 ? "3:1:0" : "3:1:1",
          confirmed: true,
        },
      }),
    ),
  );
  assert.deepEqual(result.map((r) => r.status).sort(), [200, 409]);
  assert.equal(
    db.prepare("SELECT COUNT(*) AS n FROM planet_owners").get().n,
    2,
  );
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM planet_moves").get().n, 1);
});

test("work sites persist only after confirmation and invalid positions never spend supplies", async (t) => {
  const { call, claim, grant } = await setup(t);
  await claim("0:0:0", 1);
  await claim("1:0:0", 2);
  await grant("0:0:0", 2, 1);
  const bad = await call("/0:0:0/care", {
    actor: 2,
    method: "POST",
    body: { kind: "plant", normal: [0, 0, 0] },
  });
  assert.equal(bad.status, 400);
  assert.equal((await call("/me", { actor: 2 })).data.inventory.water, 16);
  const action = await call("/0:0:0/care", {
    actor: 2,
    method: "POST",
    body: { kind: "plant", normal: [0, 1, 0] },
  });
  assert.equal(action.data.status, "pending");
  assert.equal((await call("/0:0:0")).data.workSites.length, 0);
  await call("/0:0:0/favors/" + action.data.id, {
    method: "POST",
    body: { action: "confirm" },
  });
  const world = (await call("/0:0:0", { actor: 0 })).data;
  assert.deepEqual(world.workSites, [{ kind: "plant", normal: [0, 1, 0] }]);
  assert.equal((await call("/me", { actor: 2 })).data.inventory.water, 15);
  const again = await call("/0:0:0/care", {
    actor: 2,
    method: "POST",
    body: { kind: "plant", normal: [1, 0, 0] },
  });
  assert.equal(again.data.replayed, true);
  assert.equal((await call("/0:0:0")).data.workSites.length, 1);
});

test("one freely chosen planet per account, one owner per planet, no private ids in public availability", async (t) => {
  const { call, claim } = await setup(t);
  await claim("0:0:0", 1);
  assert.equal(
    (await call("/1:0:0/claim", { method: "POST", body: { alias: "Otro" } }))
      .status,
    409,
  );
  assert.equal(
    (
      await call("/0:0:0/claim", {
        method: "POST",
        actor: 2,
        body: { alias: "Otro" },
      })
    ).status,
    409,
  );
  await claim("0:0:0", 1);
  const state = (await call("/me")).data;
  assert.equal(state.inventory.water, 16);
  const publicRows = (await call("?ids=0:0:0,1:0:0", { actor: 0 })).data;
  assert.equal(publicRows.items.length, 1);
  assert.equal(publicRows.items[0].publications, 0);
  assert.doesNotMatch(JSON.stringify(publicRows), /client_id|author_id/);
  assert.equal(
    (await call("/2:0:0/claim", { actor: 0, method: "POST" })).status,
    401,
  );
});
test("daily supplies stack with saved resources and are granted once per Bogota day", async (t) => {
  const { call, claim, advance, db } = await setup(t);
  await claim("0:0:0", 1);
  const first = (await call("/me")).data;
  assert.deepEqual(first.inventory, { water: 16, seeds: 12, materials: 5 });
  assert.deepEqual(first.dailySupplies, {
    water: 8,
    seeds: 6,
    materials: 1,
    day: "2026-12-01",
    granted: true,
  });
  const sameDay = (await call("/me")).data;
  assert.deepEqual(sameDay.inventory, first.inventory);
  assert.equal(sameDay.dailySupplies.granted, false);

  db.prepare(
    "UPDATE planet_inventory SET water=water+3,seeds=seeds+2,materials=materials+4 WHERE client_id=1",
  ).run();
  advance(17 * 3600000);
  const nextDay = (await call("/me")).data;
  assert.deepEqual(nextDay.inventory, { water: 27, seeds: 20, materials: 10 });
  assert.equal(nextDay.dailySupplies.day, "2026-12-02");
  assert.equal(nextDay.dailySupplies.granted, true);
  assert.equal(
    db.prepare("SELECT COUNT(*) AS n FROM planet_daily_grants WHERE client_id=1").get().n,
    1,
  );
});
test("only owners approve visitors; revocation blocks new posts and pending care without spending supplies", async (t) => {
  const { call, claim, grant } = await setup(t);
  await claim("0:0:0", 1);
  await claim("1:0:0", 2);
  assert.equal(
    (
      await call("/0:0:0/care", {
        actor: 2,
        method: "POST",
        body: { kind: "clean" },
      })
    ).status,
    403,
  );
  const request = await grant("0:0:0", 2, 1);
  const favor = (
    await call("/0:0:0/care", {
      actor: 2,
      method: "POST",
      body: { kind: "water" },
    })
  ).data.id;
  assert.ok(favor);
  assert.equal(
    (
      await call("/0:0:0/access/" + request, {
        actor: 2,
        method: "POST",
        body: { action: "approve", care: true },
      })
    ).status,
    403,
  );
  await call("/0:0:0/access/" + request, {
    method: "POST",
    body: { action: "revoke" },
  });
  assert.equal(
    (
      await call("/0:0:0/favors/" + favor, {
        method: "POST",
        body: { action: "confirm" },
      })
    ).status,
    403,
  );
  assert.equal((await call("/me", { actor: 2 })).data.inventory.water, 16);
  assert.equal(
    (
      await call("/0:0:0/posts", {
        actor: 2,
        method: "POST",
        body: { title: "Hola", text: "Una idea", alias: "Parcero" },
      })
    ).status,
    403,
  );
});
test("publications use moderation, comments and one idempotent reaction per account", async (t) => {
  const { call, claim, queued, advance, wall, approve } = await setup(t);
  await claim("0:0:0", 1);
  const body = {
    title: "Cuidemos el jardin",
    text: "Compartamos un mensaje respetuoso.",
    alias: "Parcero",
    normal: [0, 1, 0],
    moderationConsent: true,
  };
  let r = await call("/0:0:0/posts", { method: "POST", body });
  assert.equal(r.status, 201, JSON.stringify(r));
  const id = r.data.id;
  assert.equal(queued.length, 1);
  assert.equal((await call("/0:0:0", { actor: 0 })).data.items.length, 0);
  const queue = {};
  await wall.handle(
    { method: "GET" },
    queue,
    new URL("http://test/api/admin/creative?status=pendiente"),
    { staff: { role: "asesor", username: "local-test" } },
  );
  assert.ok(queue.data.items.some((p) => p.id === id));
  await approve(id);
  assert.equal(
    (await call("?ids=0:0:0", { actor: 0 })).data.items[0].publications,
    1,
  );
  assert.equal((await call("/0:0:0/posts/" + id, { actor: 0 })).data.id, id);
  await call("/0:0:0/posts/" + id + "/reaction", {
    actor: 2,
    method: "POST",
    body: { reaction: "like" },
  });
  await call("/0:0:0/posts/" + id + "/reaction", {
    actor: 2,
    method: "POST",
    body: { reaction: "like" },
  });
  r = await call("/0:0:0");
  assert.equal(r.data.items[0].reactions.like, 1);
  await call("/0:0:0/posts/" + id + "/reaction", {
    actor: 2,
    method: "POST",
    body: { reaction: "love" },
  });
  r = await call("/0:0:0");
  assert.equal(r.data.items[0].reactions.like, 0);
  assert.equal(r.data.items[0].reactions.love, 1);
  advance(61000);
  r = await call("/0:0:0/posts/" + id + "/comments", {
    actor: 2,
    method: "POST",
    body: {
      text: "Buena iniciativa para conversar.",
      alias: "Visitante",
      moderationConsent: true,
    },
  });
  assert.equal(r.status, 201);
  assert.equal(
    (await call("/0:0:0/posts/" + id + "/comments", { actor: 0 })).data.items
      .length,
    0,
  );
  await approve(r.data.id);
  assert.equal(
    (await call("/0:0:0/posts/" + id + "/comments", { actor: 0 })).data.items
      .length,
    1,
  );
  const legacy = {};
  await wall.handle(
    { method: "GET" },
    legacy,
    new URL("http://test/api/creative?view=list"),
  );
  assert.equal(legacy.data.items.length, 0);
  assert.equal(
    (await call("/0:0:0/posts/" + id + "/delete", { actor: 2, method: "POST" }))
      .status,
    403,
  );
  await call("/0:0:0/posts/" + id + "/delete", { method: "POST" });
  assert.equal((await call("/0:0:0", { actor: 0 })).data.items.length, 0);
});

test("24-hour planet states expire from the feed and the spatial scene", async (t) => {
  const { call, claim, advance, approve } = await setup(t);
  await claim("0:0:0", 1);
  const result = await call("/0:0:0/posts", {
    method: "POST",
    body: {
      kind: "story",
      title: "Atardecer",
      text: "Una tarde tranquila en mi planeta.",
      alias: "Parcero",
      normal: [0, 1, 0],
      moderationConsent: true,
    },
  });
  assert.equal(result.status, 201);
  await approve(result.data.id);
  const current = await call("/0:0:0");
  assert.equal(current.data.items[0].kind, "story");
  assert.equal(current.data.items[0].timeRemainingMs, 86400000);
  assert.equal(Date.parse(current.data.items[0].expiresAt) - Date.parse("2026-12-01T12:00:00.000Z"), 86400000);
  advance(86400001);
  assert.equal((await call("/0:0:0")).data.items.length, 0);
});

test("short thoughts are capped at 180 characters and retain their own marker type", async (t) => {
  const { call, claim } = await setup(t);
  await claim("0:0:0", 1);
  const base = {
    kind: "thought",
    alias: "Parcero",
    normal: [0, 1, 0],
    moderationConsent: true,
  };
  const tooLong = await call("/0:0:0/posts", {
    method: "POST",
    body: { ...base, text: "x".repeat(181) },
  });
  assert.equal(tooLong.status, 400);
  assert.match(tooLong.data.error, /180/);
  const valid = await call("/0:0:0/posts", {
    method: "POST",
    body: { ...base, text: "Hoy agradezco este lugar." },
  });
  assert.equal(valid.status, 201);
  assert.equal((await call("/0:0:0")).data.items[0].kind, "thought");
});
test("invalid planet coordinates and inherited care keys are rejected without mutations", async (t) => {
  const { call, claim } = await setup(t);
  for (const id of [
    "-3000000001:0:0",
    "3000000003:0:0",
    "0:1000000001:0",
    "0:0:4",
  ])
    assert.throws(() => planetId(id), { status: 400 });
  assert.equal(planetId("-3000000000:0:0"), "-3000000000:0:0");
  assert.equal(planetId("3000000002:0:3"), "3000000002:0:3");
  await claim("0:0:0", 1);
  for (const kind of [
    "toString",
    "__proto__",
    "constructor",
    "unknown",
    null,
    ["water"],
    {},
  ]) {
    const r = await call("/0:0:0/care", { method: "POST", body: { kind } });
    assert.equal(r.status, 400, JSON.stringify(r));
  }
  assert.deepEqual((await call("/me")).data.inventory, {
    water: 16,
    seeds: 12,
    materials: 5,
  });
  assert.equal(
    (
      await call("/0:0:0/access/not-a-request", {
        method: "POST",
        body: { action: "approve", care: true },
      })
    ).status,
    404,
  );
});
test("planet publications never corrupt the legacy positive slot allocator", async (t) => {
  const { call, claim, wall, db } = await setup(t);
  await claim("0:0:0", 1);
  const r = await call("/0:0:0/posts", {
    method: "POST",
    body: {
      title: "Un planeta",
      text: "Un mensaje para compartir.",
      alias: "Parcero",
      moderationConsent: true,
    },
  });
  assert.equal(r.status, 201);
  const legacy = {};
  await wall.handle(
    {
      method: "POST",
      actor: 3,
      body: {
        text: "Mensaje historico",
        alias: "Autor",
        avatar: "violeta",
        background: "#18112c",
        strokes: [],
      },
    },
    legacy,
    new URL("http://test/api/creative"),
  );
  assert.equal(legacy.status, 201, JSON.stringify(legacy));
  assert.equal(
    db.prepare("SELECT slot FROM creative_posts WHERE id=?").get(legacy.data.id)
      .slot,
    0,
  );
});

test("planet publishing requires explicit automatic processing consent and does not create a manual backlog", async (t) => {
  const { call, claim, db, queued } = await setup(t);
  await claim("0:0:0", 1);
  for (const consent of [undefined, false, "true"]) {
    const result = await call("/0:0:0/posts", {
      method: "POST",
      body: {
        title: "Hola",
        text: "Un saludo",
        alias: "Parcero",
        moderationConsent: consent,
      },
    });
    assert.equal(result.status, 400);
  }
  assert.equal(
    db.prepare("SELECT COUNT(*) AS n FROM creative_posts").get().n,
    0,
  );
  assert.equal(queued.length, 0);
});

test("publication and automatic queue enrollment roll back together on database failure", async (t) => {
  const { call, claim, db, moderation } = await setup(t);
  await claim("0:0:0", 1);
  moderation.enqueue = async () => {
    throw new Error("simulated_queue_database_failure");
  };
  const result = await call("/0:0:0/posts", {
    method: "POST",
    body: {
      title: "Hola",
      text: "Un saludo",
      alias: "Parcero",
      moderationConsent: true,
    },
  });
  assert.equal(result.status, 500);
  assert.equal(
    db.prepare("SELECT COUNT(*) AS n FROM creative_posts").get().n,
    0,
  );
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM planet_posts").get().n, 0);
});
test("one thousand simultaneous availability reads share one bounded public query and writes invalidate it", async (t) => {
  const { call, claim, queries } = await setup(t);
  await claim("0:0:0", 1);
  queries.length = 0;
  const results = await Promise.all(
    Array.from({ length: 1000 }, () => call("?ids=0:0:0,1:0:0", { actor: 0 })),
  );
  assert.ok(
    results.every((r) => r.status === 200 && r.data.items.length === 1),
  );
  assert.equal(queries.length, 1);
  await claim("1:0:0", 2);
  assert.equal(
    (await call("?ids=0:0:0,1:0:0", { actor: 0 })).data.items.length,
    2,
  );
  assert.doesNotMatch(
    JSON.stringify(results[0].data),
    /client_id|inventory|visitor_id/,
  );
});
test("owners can page permissions and posts while unauthorized visitors cannot see the inbox", async (t) => {
  const { call, claim, db } = await setup(t);
  await claim("0:0:0", 1);
  const { randomUUID } = require("node:crypto");
  const insert = db.prepare(
    "INSERT INTO planet_access(id,planet_id,visitor_id,alias,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?)",
  );
  const post = db.prepare(
    "INSERT INTO creative_posts(id,author_id,slot,x,y,payload,status,created_at) VALUES(?,?,?,?,?,?,?,?)",
  );
  const attach = db.prepare(
    "INSERT INTO planet_posts(post_id,planet_id,normal) VALUES(?,?,?)",
  );
  for (let i = 0; i < 35; i++) {
    const date = new Date(
      Date.parse("2026-12-01T12:00:00Z") + i * 1000,
    ).toISOString();
    insert.run(
      randomUUID(),
      "0:0:0",
      i + 2,
      "Visitante",
      "pending",
      date,
      date,
    );
    const id = randomUUID();
    post.run(
      id,
      1,
      -i - 1,
      2000000000,
      2000000000,
      JSON.stringify({
        title: "Mensaje " + i,
        text: "Contenido",
        alias: "Parcero",
      }),
      "activo",
      date,
    );
    attach.run(id, "0:0:0", "[0,1,0]");
  }
  let r = await call("/0:0:0/access");
  assert.equal(r.status, 200);
  assert.equal(r.data.items.length, 30);
  assert.equal(r.data.nextPage, 1);
  assert.equal((await call("/0:0:0/access?page=1")).data.items.length, 5);
  assert.equal((await call("/0:0:0/access", { actor: 2 })).status, 403);
  r = await call("/0:0:0", { actor: 0 });
  assert.equal(r.data.items.length, 30);
  const next = await call("/0:0:0?before=" + encodeURIComponent(r.data.next), {
    actor: 0,
  });
  assert.equal(next.data.items.length, 5);
  assert.ok(
    !next.data.items.some((p) =>
      r.data.items.some((other) => other.id === p.id),
    ),
  );
  assert.equal((await call("/0:0:0?before=bad", { actor: 0 })).status, 400);
});
test("three distinct confirmed helps reward without first receiving help; self and duplicates never farm rewards", async (t) => {
  const { call, claim, grant, advance } = await setup(t);
  for (let i = 1; i <= 5; i++) await claim(i - 1 + ":0:0", i);
  await grant("1:0:0", 1, 2);
  const first = (
    await call("/1:0:0/care", {
      actor: 1,
      method: "POST",
      body: { kind: "clean" },
    })
  ).data.id;
  await call("/1:0:0/favors/" + first, {
    actor: 2,
    method: "POST",
    body: { action: "confirm" },
  });
  assert.equal((await call("/me", { actor: 2 })).data.chains.length, 0);
  assert.equal((await call("/me", { actor: 1 })).data.chains[0].progress, 1);
  await grant("0:0:0", 2, 1);
  const returned = (
    await call("/0:0:0/care", {
      actor: 2,
      method: "POST",
      body: { kind: "clean" },
    })
  ).data.id;
  await call("/0:0:0/favors/" + returned, {
    actor: 1,
    method: "POST",
    body: { action: "confirm" },
  });
  assert.equal(
    (await call("/me", { actor: 2 })).data.chains[0].progress,
    1,
    "An outgoing help counts even when helping the original helper",
  );
  for (let owner = 3; owner <= 4; owner++) {
    const world = owner - 1 + ":0:0";
    await grant(world, 2, owner);
    const f = (
      await call("/" + world + "/care", {
        actor: 2,
        method: "POST",
        body: { kind: "clean" },
      })
    ).data.id;
    const r = await call("/" + world + "/favors/" + f, {
      actor: owner,
      method: "POST",
      body: { action: "confirm" },
    });
    assert.equal(r.status, 200, JSON.stringify(r));
    await call("/" + world + "/favors/" + f, {
      actor: owner,
      method: "POST",
      body: { action: "confirm" },
    });
    if (owner === 3) {
      advance(21 * 3600000);
      const repeated = (
        await call("/" + world + "/care", {
          actor: 2,
          method: "POST",
          body: { kind: "clean" },
        })
      ).data.id;
      const confirmed = await call("/" + world + "/favors/" + repeated, {
        actor: owner,
        method: "POST",
        body: { action: "confirm" },
      });
      assert.equal(confirmed.status, 200);
      assert.equal(
        (await call("/me", { actor: 2 })).data.chains[0].progress,
        2,
        "A second favor for the same recipient must not increase the chain",
      );
    }
  }
  const dash = (await call("/me", { actor: 2 })).data;
  assert.equal(dash.chains[0].progress, 3);
  assert.equal(dash.chains[0].status, "complete");
  assert.deepEqual(dash.inventory, { water: 27, seeds: 20, materials: 7 });
  const own = await call("/1:0:0/care", {
    actor: 2,
    method: "POST",
    body: { kind: "plant" },
  });
  assert.equal(own.status, 200);
  const duplicate = await call("/1:0:0/care", {
    actor: 2,
    method: "POST",
    body: { kind: "plant" },
  });
  assert.equal(duplicate.data.id, own.data.id);
  assert.deepEqual((await call("/me", { actor: 2 })).data.inventory, {
    water: 26,
    seeds: 19,
    materials: 7,
  });
});
test("planet deterioration has a seven-day grace, is recoverable and preserves posts and trees", () => {
  const now = Date.now(),
    row = {
      health: 100,
      last_care: new Date(now - 7 * 86400000).toISOString(),
    };
  assert.equal(vitality(row, now), 100);
  assert.equal(
    vitality(
      { ...row, last_care: new Date(now - 32 * 86400000).toISOString() },
      now,
    ),
    0,
  );
  assert.equal(
    vitality({ health: 50, last_care: new Date(now).toISOString() }, now),
    50,
  );
});

test("typed seeds and buildings persist, use own supplies, reject overlap and retry without duplication", async (t) => {
  const { call, claim } = await setup(t),
    { randomUUID } = require("node:crypto");
  await claim("0:0:0", 1);
  assert.equal((await call("/me")).data.inventory.materials, 5);
  assert.equal(
    (await call("/me")).data.inventory.materials,
    5,
    "starter supplies are granted only once",
  );
  const normals = [
    [0, 1, 0],
    [1, 0, 0],
    [0, 0, 1],
    [-1, 0, 0],
    [0, -1, 0],
    [0, 0, -1],
  ];
  for (const [i, type] of [
    "tree",
    "grass",
    "flowers",
    "fruit",
    "bench",
    "shelter",
  ].entries()) {
    const body = { type, normal: normals[i], requestId: randomUUID() };
    const r = await call("/0:0:0/works", { method: "POST", body });
    assert.equal(r.status, 200, JSON.stringify(r));
    assert.equal(r.data.status, "done");
    assert.equal(
      (await call("/0:0:0/works", { method: "POST", body })).data.replayed,
      true,
    );
  }
  const publicState = (await call("/0:0:0", { actor: 0 })).data;
  assert.deepEqual(
    publicState.objects.map((o) => o.type).sort(),
    ["tree", "grass", "flowers", "fruit", "bench", "shelter"].sort(),
  );
  assert.deepEqual(
    publicState.objects.find((o) => o.type === "tree").normal,
    normals[0],
  );
  assert.doesNotMatch(
    JSON.stringify(publicState.objects),
    /actor_id|client_id/,
  );
  const before = (await call("/me")).data.inventory;
  assert.deepEqual(before, { water: 12, seeds: 8, materials: 2 });
  const overlap = await call("/0:0:0/works", {
    method: "POST",
    body: { type: "tree", normal: [0, 1, 0], requestId: randomUUID() },
  });
  assert.equal(overlap.status, 409);
  for (const type of ["__proto__", "toString", "unknown"])
    assert.equal(
      (
        await call("/0:0:0/works", {
          method: "POST",
          body: { type, normal: [0, 1, 0], requestId: randomUUID() },
        })
      ).status,
      400,
    );
  assert.deepEqual((await call("/me")).data.inventory, before);
});

test("building gifts need a separate permission and owner confirmation; revoked jobs cannot debit materials", async (t) => {
  const { call, claim, grant } = await setup(t),
    { randomUUID } = require("node:crypto");
  await claim("0:0:0", 1);
  await claim("1:0:0", 2);
  await call("/me", { actor: 2 });
  const request = await grant("0:0:0", 2, 1);
  const body = { type: "bench", normal: [0, 1, 0], requestId: randomUUID() };
  assert.equal(
    (await call("/0:0:0/works", { actor: 2, method: "POST", body })).status,
    403,
  );
  const permission = { action: "approve", build: true };
  assert.equal(
    (
      await call("/0:0:0/access/" + request, {
        method: "POST",
        body: permission,
      })
    ).status,
    200,
  );
  const caps = (await call("/0:0:0", { actor: 2 })).data.capabilities;
  assert.equal(caps.build, true);
  assert.equal(caps.care, false);
  const pending = await call("/0:0:0/works", {
    actor: 2,
    method: "POST",
    body,
  });
  assert.equal(pending.data.status, "pending");
  assert.equal((await call("/0:0:0")).data.objects.length, 0);
  assert.equal((await call("/me", { actor: 2 })).data.inventory.materials, 5);
  await call("/0:0:0/access/" + request, {
    method: "POST",
    body: { action: "revoke" },
  });
  assert.equal(
    (
      await call("/0:0:0/favors/" + pending.data.id, {
        method: "POST",
        body: { action: "confirm" },
      })
    ).status,
    403,
  );
  await call("/0:0:0/access/" + request, { method: "POST", body: permission });
  assert.equal(
    (
      await call("/0:0:0/favors/" + pending.data.id, {
        method: "POST",
        body: { action: "confirm" },
      })
    ).status,
    200,
  );
  assert.equal((await call("/0:0:0")).data.objects.length, 1);
  assert.equal((await call("/me", { actor: 2 })).data.inventory.materials, 4);
  assert.equal((await call("/me")).data.inventory.materials, 5);
});

test("soil recovery respects cooldown and daily supplies restore work after depletion", async (t) => {
  const { call, claim, advance, db } = await setup(t),
    { randomUUID } = require("node:crypto");
  await claim("0:0:0", 1);
  advance(20 * 86400000);
  const before = (await call("/0:0:0")).data.health;
  const body = { type: "restore", normal: [0, 1, 0], requestId: randomUUID() };
  assert.equal(
    (await call("/0:0:0/works", { method: "POST", body })).status,
    200,
  );
  assert.equal((await call("/0:0:0")).data.health, before + 25);
  assert.equal(
    (
      await call("/0:0:0/works", {
        method: "POST",
        body: { ...body, requestId: randomUUID() },
      })
    ).status,
    409,
  );
  assert.equal((await call("/me")).data.inventory.water, 14);
  db.exec("UPDATE planet_inventory SET water=0");
  advance(21 * 3600000);
  assert.equal(
    (
      await call("/0:0:0/works", {
        method: "POST",
        body: { ...body, requestId: randomUUID() },
      })
    ).status,
    200,
  );
  assert.equal((await call("/0:0:0")).data.health, before + 50);
  assert.equal((await call("/me")).data.inventory.water, 6);
});

test("old work sites beyond twenty four remain visible and capacity never silently removes existing objects", async (t) => {
  const { call, claim, db } = await setup(t);
  await claim("0:0:0", 1);
  const date = "2026-12-01T12:00:00.000Z";
  for (let i = 0; i < 96; i++) {
    db.prepare(
      "INSERT INTO planet_favors(id,planet_id,actor_id,kind,day_key,status,created_at,completed_at) VALUES(?,'0:0:0',1,'plant',?,'done',?,?)",
    ).run("old" + i, "day" + i, date, date);
    db.prepare(
      "INSERT INTO planet_work_sites(favor_id,planet_id,kind,normal) VALUES(?,'0:0:0','plant','[0,1,0]')",
    ).run("old" + i);
  }
  assert.equal((await call("/0:0:0", { actor: 0 })).data.workSites.length, 96);
  const r = await call("/0:0:0/works", {
    method: "POST",
    body: {
      type: "tree",
      normal: [1, 0, 0],
      requestId: require("node:crypto").randomUUID(),
    },
  });
  assert.equal(r.status, 409);
  assert.equal((await call("/0:0:0")).data.workSites.length, 96);
});

test("the pet belongs to the signed-in account and survives reloading without changing another account", async (t) => {
  const { call, claim } = await setup(t);
  await claim("0:0:0", 1);
  await claim("1:0:0", 2);
  assert.equal((await call("/me")).data.profile.pet, "dog");
  assert.equal((await call("/me")).data.profile.avatar, "man");
  assert.equal(
    (await call("/me/profile", { method: "POST", body: { pet: "cat" } }))
      .status,
    200,
  );
  assert.equal((await call("/me")).data.profile.pet, "cat");
  assert.equal(
    (await call("/me/profile", { method: "POST", body: { avatar: "woman" } }))
      .data.profile.avatar,
    "woman",
  );
  assert.equal((await call("/me")).data.profile.avatar, "woman");
  assert.equal((await call("/me", { actor: 2 })).data.profile.pet, "dog");
  assert.equal((await call("/me", { actor: 2 })).data.profile.avatar, "man");
  assert.equal(
    (
      await call("/me/profile", {
        actor: 0,
        method: "POST",
        body: { pet: "dog" },
      })
    ).status,
    401,
  );
  assert.equal(
    (await call("/me/profile", { method: "POST", body: { pet: "wolf" } }))
      .status,
    400,
  );
  assert.equal(
    (await call("/me/profile", { method: "POST", body: { avatar: "robot" } }))
      .status,
    400,
  );
  assert.equal(
    (
      await call("/me/profile", {
        method: "POST",
        body: { pet: "cat", avatar: "classic" },
      })
    ).status,
    400,
  );
});

test("private conversations are scoped to the owner and approved visitor, never public posts, and retries deliver once", async (t) => {
  const { call, claim, grant, moderation, db, advance } = await setup(t),
    { randomUUID } = require("node:crypto");
  const checked = [];
  moderation.checkText = async (text, consent) => {
    assert.equal(consent, true);
    checked.push(text);
  };
  await claim("0:0:0", 1);
  await claim("1:0:0", 2);
  const body = {
    text: "Hola, me gustaria ayudar con el jardin.",
    requestId: randomUUID(),
    processingConsent: true,
  };
  assert.equal((await call("/0:0:0/dialogue", { actor: 0 })).status, 401);
  assert.equal(
    (await call("/0:0:0/dialogue", { actor: 2, method: "POST", body })).status,
    403,
  );
  const permission = await grant("0:0:0", 2, 1);
  const presencePose = { mode: "walk", normal: [0, 1, 0], heading: [0, 0, 1] },
    ownerPresence = await call("/0:0:0/presence", {
      actor: 1,
      method: "POST",
      body: presencePose,
    }),
    visitorPresence = await call("/0:0:0/presence", {
      actor: 2,
      method: "POST",
      body: presencePose,
    });
  const r = await call("/0:0:0/dialogue", { actor: 2, method: "POST", body });
  assert.equal(r.status, 200, JSON.stringify(r));
  assert.equal(
    (await call("/0:0:0/dialogue", { actor: 2, method: "POST", body })).data
      .replayed,
    true,
  );
  assert.equal(checked.length, 1);
  const own = (await call("/0:0:0/dialogue")).data;
  assert.equal(own.threads.length, 1);
  const threadId = own.threads[0].id;
  const messages = (await call("/0:0:0/dialogue?thread=" + threadId)).data
    .items;
  const ownerThread = (await call("/0:0:0/dialogue?thread=" + threadId)).data;
  assert.equal(messages.length, 1);
  assert.equal(messages[0].mine, false);
  assert.equal(ownerThread.counterpartPresenceId, visitorPresence.data.selfId);
  assert.equal(
    (await call("/0:0:0/dialogue", { actor: 2 })).data.counterpartPresenceId,
    ownerPresence.data.selfId,
  );
  assert.doesNotMatch(JSON.stringify(messages), /sender_id|visitor_id|email/);
  assert.equal((await call("/0:0:0", { actor: 0 })).data.items.length, 0);
  assert.equal(
    db.prepare("SELECT COUNT(*) AS n FROM creative_posts").get().n,
    0,
  );
  await call("/0:0:0/dialogue", {
    method: "POST",
    body: {
      text: "Gracias, puedes regar las flores.",
      threadId,
      requestId: randomUUID(),
      processingConsent: true,
    },
  });
  assert.equal(
    (await call("/0:0:0/dialogue", { actor: 2 })).data.items.length,
    2,
  );
  await claim("2:0:0", 3);
  await grant("0:0:0", 3, 1);
  assert.equal(
    (await call("/0:0:0/dialogue?thread=" + threadId, { actor: 3 })).status,
    404,
  );
  assert.equal(
    (await call("/0:0:0/dialogue", { actor: 3 })).data.items.length,
    0,
  );
  await call("/0:0:0/access/" + permission, {
    method: "POST",
    body: { action: "revoke" },
  });
  advance(3000);
  assert.equal(
    (
      await call("/0:0:0/dialogue", {
        actor: 2,
        method: "POST",
        body: { ...body, requestId: randomUUID() },
      })
    ).status,
    403,
  );
});

test("private chat fails closed on filter errors, requires consent, rechecks revoked access and pages bounded histories", async (t) => {
  const { call, claim, grant, moderation, db, advance } = await setup(t),
    { randomUUID } = require("node:crypto");
  await claim("0:0:0", 1);
  await claim("1:0:0", 2);
  const permission = await grant("0:0:0", 2, 1);
  let checks = 0;
  moderation.checkText = async () => {
    checks++;
    throw Object.assign(new Error("Filtro temporalmente no disponible"), {
      status: 503,
    });
  };
  const body = {
    text: "Una propuesta para el jardin",
    requestId: randomUUID(),
    processingConsent: false,
  };
  assert.equal(
    (await call("/0:0:0/dialogue", { actor: 2, method: "POST", body })).status,
    400,
  );
  assert.equal(checks, 0);
  body.processingConsent = true;
  assert.equal(
    (await call("/0:0:0/dialogue", { actor: 2, method: "POST", body })).status,
    503,
  );
  assert.equal(
    db.prepare("SELECT COUNT(*) AS n FROM planet_dialogue_messages").get().n,
    0,
  );
  advance(3000);
  moderation.checkText = async () => {
    await call("/0:0:0/access/" + permission, {
      method: "POST",
      body: { action: "revoke" },
    });
  };
  assert.equal(
    (await call("/0:0:0/dialogue", { actor: 2, method: "POST", body })).status,
    403,
  );
  const thread = randomUUID(),
    date = "2026-12-03T12:00:00.000Z";
  db.prepare(
    "INSERT INTO planet_dialogues(id,planet_id,visitor_id,created_at,last_at) VALUES(?,'0:0:0',2,?,?)",
  ).run(thread, date, date);
  for (let i = 0; i < 65; i++)
    db.prepare(
      "INSERT INTO planet_dialogue_messages(id,thread_id,sender_id,text,created_at) VALUES(?,?,2,?,?)",
    ).run(randomUUID(), thread, "Mensaje privado " + i, date);
  const page = (await call("/0:0:0/dialogue?thread=" + thread)).data;
  assert.equal(page.items.length, 30);
  assert.ok(page.nextBefore);
  const older = (
    await call(
      "/0:0:0/dialogue?thread=" +
        thread +
        "&before=" +
        encodeURIComponent(page.nextBefore),
    )
  ).data;
  assert.equal(older.items.length, 30);
  assert.ok(!older.items.some((m) => page.items.some((n) => m.id === n.id)));
});
