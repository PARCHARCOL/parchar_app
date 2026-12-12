/* Copyright (c) JOSIDIA. Parchar source attribution. */
const test = require("node:test");
const assert = require("node:assert/strict");
const { DatabaseSync } = require("node:sqlite");
const sharp = require("sharp");
const {
  createCreativeModeration,
  localChecks,
  fingerprint,
  rasterize,
  classifyResponse,
  CATEGORIES,
} = require("../lib/creative-moderation");
const creation = () => ({
  alias: "Parcero",
  text: "Un buen plan",
  background: "#18112c",
  strokes: [
    {
      color: "#36e5d0",
      width: 15,
      points: [
        [0.1, 0.1],
        [0.9, 0.9],
      ],
    },
  ],
});
function response(flagged = false, key = "violence", score = 0) {
  return {
    model: "omni-moderation-latest",
    results: [
      {
        flagged,
        categories: Object.fromEntries(
          CATEGORIES.map((k) => [k, flagged && k === key]),
        ),
        category_scores: Object.fromEntries(
          CATEGORIES.map((k) => [k, k === key ? score : 0]),
        ),
      },
    ],
  };
}
async function setup(
  t,
  fetchImpl = async () => ({ ok: true, json: async () => response() }),
  options = {},
) {
  const db = new DatabaseSync(":memory:");
  db.exec(
    "CREATE TABLE creative_posts (id TEXT PRIMARY KEY,author_id INTEGER,payload TEXT,status TEXT,created_at TEXT,reviewed_at TEXT,reviewed_by TEXT); CREATE TABLE creative_blocks (author_id INTEGER); CREATE TABLE creative_reports (post_id TEXT,created_at TEXT)",
  );
  const pool = {
    async query(sql, params = []) {
      const stmt = db.prepare(sql.replace(/\$\d+/g, "?"));
      if (/^SELECT/i.test(sql)) return { rows: stmt.all(...params) };
      stmt.run(...params);
      return { rows: [] };
    },
  };
  const env = options.env || {};
  let clock = Date.parse("2026-11-16T12:00:00Z");
  const moderation = createCreativeModeration({
    pool,
    env,
    fetchImpl,
    render: options.render || (async () => Buffer.from("test-image")),
    now: () => clock,
  });
  await moderation.init();
  t.after(() => {
    moderation.close();
    db.close();
  });
  async function seed(id = "post-1", value = creation(), disclosed = true) {
    db.prepare(
      "INSERT INTO creative_posts(id,author_id,payload,status,created_at) VALUES (?,1,?,'pendiente',?)",
    ).run(id, JSON.stringify(value), new Date(clock).toISOString());
    await moderation.enqueue(id, value, disclosed);
  }
  return {
    db,
    pool,
    env,
    moderation,
    seed,
    advance: (ms = 240000) => {
      clock += ms;
    },
  };
}
test("local filters route contacts, links, threats, spam and child-safety concerns to humans", () => {
  for (const text of [
    "https://example.com",
    "mi correo a@b.com",
    "llama al 300 123 4567",
    "calle 20 # 3",
    "aaaaaaaaaaaaa",
    "te voy a matar",
    "menor desnudo",
    "eres un idiota",
  ])
    assert.ok(localChecks({ alias: "P", text }).length, text);
  assert.equal(localChecks(creation()).length, 0);
  assert.equal(
    fingerprint(creation()),
    fingerprint({ ...creation(), alias: "Otro nombre" }),
  );
});

test("private text checks require consent, transmit text only and never create public moderation records", async (t) => {
  const bodies = [];
  const { moderation, db } = await setup(
    t,
    async (_, options) => {
      bodies.push(JSON.parse(options.body));
      return { ok: true, json: async () => response() };
    },
    { env: { OPENAI_API_KEY: "test-only" } },
  );
  bodies.length = 0;
  await assert.rejects(moderation.checkText("Un saludo amistoso", false), {
    status: 400,
  });
  await assert.rejects(moderation.checkText("llama al 3001234567", true), {
    status: 400,
  });
  assert.equal(bodies.length, 0);
  assert.equal(await moderation.checkText("Un saludo amistoso", true), true);
  assert.deepEqual(bodies[0].input, ["Un saludo amistoso"]);
  assert.equal(
    db.prepare("SELECT COUNT(*) AS n FROM creative_posts").get().n,
    0,
  );
  assert.equal(
    db.prepare("SELECT COUNT(*) AS n FROM creative_moderation").get().n,
    0,
  );
});
test("server rasterizes validated strokes without accepting a client-supplied image", async () => {
  const image = await rasterize(creation());
  const metadata = await sharp(image).metadata();
  assert.equal(metadata.width, 512);
  assert.equal(metadata.height, 384);
  const stats = await sharp(image).stats();
  assert.ok(stats.channels.some((channel) => channel.max > channel.min));
});
test("model results are validated and ambiguous scores never approve", () => {
  assert.equal(classifyResponse(response()).status, "activo");
  assert.equal(
    classifyResponse(response(false, "violence", 0.21)).status,
    "pendiente",
  );
  assert.equal(
    classifyResponse(response(true, "harassment", 0.7)).status,
    "pendiente",
  );
  assert.equal(
    classifyResponse(response(true, "violence/graphic", 0.99)).status,
    "retirado",
  );
  for (const bad of [
    {},
    { model: "x", results: [{ flagged: false }] },
    { ...response(), results: [] },
  ])
    assert.throws(() => classifyResponse(bad));
});
test("missing key, old clients and local flags never auto-publish or transmit", async (t) => {
  let calls = 0;
  const s = await setup(t, async () => {
    calls++;
    throw new Error();
  });
  await s.seed();
  await s.moderation.drain();
  assert.equal(calls, 0);
  await s.seed("old", creation(), false);
  await s.seed("protected", { ...creation(), text: "menor desnudo" });
  assert.equal((await s.moderation.decision("old")).state, "manual");
  assert.equal((await s.moderation.decision("protected")).state, "manual");
  assert.equal(
    s.db
      .prepare("SELECT COUNT(*) AS n FROM creative_posts WHERE status='activo'")
      .get().n,
    0,
  );
});
test("clean analysis publishes and sends only the public creation", async (t) => {
  let request;
  const s = await setup(t, async (url, options) => {
    request = { url, body: JSON.parse(options.body) };
    return { ok: true, json: async () => response() };
  });
  await s.seed();
  s.env.OPENAI_API_KEY = "mock";
  await s.moderation.drain();
  assert.equal(
    s.db.prepare("SELECT status FROM creative_posts").get().status,
    "activo",
  );
  assert.equal(request.url, "https://api.openai.com/v1/moderations");
  assert.equal(request.body.input[0].text, "Parcero\nUn buen plan");
  assert.equal(request.body.input.length, 2);
  assert.equal(request.body.author_id, undefined);
  assert.equal((await s.moderation.decision("post-1")).source, "openai");
});
test("provider errors keep retrying automatically, fail closed and never flood the human queue", async (t) => {
  let calls = 0;
  const s = await setup(t, async () => {
    calls++;
    return { ok: false, status: 429 };
  });
  await s.seed();
  s.env.OPENAI_API_KEY = "mock";
  for (let i = 0; i < 5; i++) {
    await s.moderation.drain();
    s.advance(1000000);
  }
  assert.equal(calls, 5);
  assert.equal((await s.moderation.decision("post-1")).state, "queued");
  assert.equal(
    s.db.prepare("SELECT status FROM creative_posts").get().status,
    "pendiente",
  );
  const summary = await s.moderation.summary();
  assert.equal(summary.pending, 0);
  assert.equal(summary.automatic, 1);
  assert.equal(summary.retrying, 1);
});
test("human removal while analysis runs cannot be reversed by AI", async (t) => {
  let s;
  s = await setup(t, async () => {
    s.db
      .prepare("UPDATE creative_posts SET status='retirado',reviewed_at=?")
      .run(new Date().toISOString());
    return { ok: true, json: async () => response() };
  });
  await s.seed();
  s.env.OPENAI_API_KEY = "mock";
  await s.moderation.drain();
  assert.equal(
    s.db.prepare("SELECT status FROM creative_posts").get().status,
    "retirado",
  );
});
test("summary includes pending submissions and only unresolved reports", async (t) => {
  const s = await setup(t);
  await s.seed();
  let info = await s.moderation.summary();
  assert.equal(info.pending, 0);
  assert.equal(info.automatic, 1);
  assert.equal(info.configured, false);
  s.db
    .prepare(
      "UPDATE creative_posts SET status='activo',reviewed_at='2026-11-16T10:00:00Z'",
    )
    .run();
  s.db
    .prepare(
      "INSERT INTO creative_reports VALUES ('post-1','2026-11-16T11:00:00Z')",
    )
    .run();
  assert.equal((await s.moderation.summary()).reports, 1);
  s.db
    .prepare("UPDATE creative_posts SET reviewed_at='2026-11-16T12:00:00Z'")
    .run();
  assert.equal((await s.moderation.summary()).reports, 0);
});

test("text batches are bounded, mapped independently and never rasterized", async (t) => {
  let calls = 0,
    rendered = 0;
  const seen = [];
  const s = await setup(
    t,
    async (_, options) => {
      calls++;
      const { input } = JSON.parse(options.body);
      assert.ok(
        input.length <= 16 && input.every((item) => typeof item === "string"),
      );
      seen.push(...input);
      return {
        ok: true,
        json: async () => ({
          model: "omni-moderation-latest",
          results: input.map(
            (text) =>
              response(
                text.includes("alerta especial"),
                "violence/graphic",
                text.includes("alerta especial") ? 0.99 : 0,
              ).results[0],
          ),
        }),
      };
    },
    {
      render: async () => {
        rendered++;
        throw new Error("Text must not render");
      },
    },
  );
  for (let i = 0; i < 100; i++)
    await s.seed(`batch-${String(i).padStart(3, "0")}`, {
      ...creation(),
      text: i === 41 ? "alerta especial" : `Mensaje numero ${i}`,
      strokes: [],
    });
  s.env.OPENAI_API_KEY = "mock";
  await s.moderation.drain();
  await s.moderation.drain();
  assert.equal(calls, 7);
  assert.equal(rendered, 0);
  assert.equal(new Set(seen).size, 100);
  assert.equal(
    s.db
      .prepare("SELECT COUNT(*) AS n FROM creative_posts WHERE status='activo'")
      .get().n,
    99,
  );
  assert.equal(
    s.db.prepare("SELECT status FROM creative_posts WHERE id='batch-041'").get()
      .status,
    "retirado",
  );
});

test("a partial batch result never approves mismatched messages", async (t) => {
  const s = await setup(t, async () => ({
    ok: true,
    json: async () => response(),
  }));
  for (const id of ["one", "two", "three"])
    await s.seed(id, { ...creation(), strokes: [] });
  s.env.OPENAI_API_KEY = "mock";
  await s.moderation.drain();
  assert.equal(
    s.db
      .prepare("SELECT COUNT(*) AS n FROM creative_posts WHERE status='activo'")
      .get().n,
    0,
  );
  assert.equal((await s.moderation.summary()).retrying, 3);
});

test("image publications are screened with their image and isolated from text batches", async (t) => {
  const inputs = [];
  const s = await setup(t, async (_, options) => {
    const { input } = JSON.parse(options.body);
    inputs.push(input);
    return { ok: true, json: async () => response() };
  });
  await s.seed("photo-post", {
    ...creation(),
    strokes: [],
    mediaUrl: "https://media.example.test/post.webp",
  });
  await s.seed("plain-post", { ...creation(), strokes: [] });
  s.env.OPENAI_API_KEY = "mock";
  await s.moderation.drain();
  const imageInput = inputs.find((input) => input.some((part) => typeof part === "object"));
  assert.equal(imageInput.length, 2);
  assert.equal(imageInput[1].image_url.url, "https://media.example.test/post.webp");
  assert.ok(inputs.some((input) => input.every((part) => typeof part === "string")));
  assert.equal(s.db.prepare("SELECT status FROM creative_posts WHERE id='photo-post'").get().status, "activo");
});

test("concurrent workers claim distinct jobs and crashed leases are recoverable", async (t) => {
  const sent = [];
  const fetchImpl = async (_, options) => {
    const { input } = JSON.parse(options.body);
    sent.push(...input);
    await new Promise((resolve) => setImmediate(resolve));
    return {
      ok: true,
      json: async () => ({
        model: "omni-moderation-latest",
        results: input.map(() => response().results[0]),
      }),
    };
  };
  const s = await setup(t, fetchImpl);
  const other = createCreativeModeration({
    pool: s.pool,
    env: s.env,
    fetchImpl,
  });
  t.after(() => other.close());
  for (let i = 0; i < 25; i++)
    await s.seed(`worker-${i}`, {
      ...creation(),
      text: `Mensaje numero ${i}`,
      strokes: [],
    });
  s.db
    .prepare(
      "UPDATE creative_moderation SET state='processing',lease='crashed',updated_at='2020-01-01T00:00:00Z' WHERE post_id='worker-0'",
    )
    .run();
  s.env.OPENAI_API_KEY = "mock";
  await Promise.all([s.moderation.drain(), other.drain()]);
  assert.equal(sent.length, 25);
  assert.equal(new Set(sent).size, 25);
  assert.equal(
    s.db
      .prepare("SELECT COUNT(*) AS n FROM creative_posts WHERE status='activo'")
      .get().n,
    25,
  );
});

test("stale results cannot overwrite a job reclaimed with another lease", async (t) => {
  let s;
  s = await setup(t, async () => {
    s.db.prepare("UPDATE creative_moderation SET lease='new-worker'").run();
    return { ok: true, json: async () => response() };
  });
  await s.seed();
  s.env.OPENAI_API_KEY = "mock";
  await s.moderation.drain();
  assert.equal(
    s.db.prepare("SELECT status FROM creative_posts").get().status,
    "pendiente",
  );
  assert.equal((await s.moderation.decision("post-1")).state, "processing");
});

test("retry-after is respected and readiness is distinct from key configuration", async (t) => {
  const s = await setup(t, async () => ({
    ok: false,
    status: 429,
    headers: { get: () => "600" },
  }));
  await s.seed();
  s.env.OPENAI_API_KEY = "mock";
  await s.moderation.drain();
  assert.equal(s.moderation.policy().automaticConfigured, true);
  assert.equal(s.moderation.policy().automaticAvailable, false);
  assert.equal(
    s.db.prepare("SELECT next_at FROM creative_moderation").get().next_at,
    "2026-11-16T12:10:00.000Z",
  );
  assert.doesNotMatch(JSON.stringify(s.moderation.policy()), /mock|Bearer/);
});

test("startup verifies the actual provider using only a fixed non-personal phrase", async (t) => {
  let sent;
  const s = await setup(
    t,
    async (_, options) => {
      sent = JSON.parse(options.body);
      return { ok: true, json: async () => response() };
    },
    { env: { OPENAI_API_KEY: "mock" } },
  );
  assert.deepEqual(sent.input, ["Un saludo respetuoso a la comunidad."]);
  assert.equal(s.moderation.policy().automaticAvailable, true);
  assert.equal(
    s.db.prepare("SELECT COUNT(*) AS n FROM creative_posts").get().n,
    0,
  );
});

test("previous provider failures resume, but undisclosed messages and human decisions never do", async (t) => {
  const sent = [];
  const s = await setup(t, async (_, options) => {
    const { input } = JSON.parse(options.body);
    sent.push(...input);
    return {
      ok: true,
      json: async () => ({
        model: "omni-moderation-latest",
        results: input.map(() => response().results[0]),
      }),
    };
  });
  await s.seed("failure", { ...creation(), strokes: [] });
  await s.seed("legacy", { ...creation(), strokes: [] }, false);
  await s.seed("human", { ...creation(), strokes: [] });
  const decision = JSON.stringify({ source: "openai", error: "provider_429" });
  s.db
    .prepare(
      "UPDATE creative_moderation SET state='manual',decision=? WHERE post_id IN ('failure','human')",
    )
    .run(decision);
  s.db
    .prepare(
      "UPDATE creative_posts SET reviewed_at='2026-11-16T11:00:00Z' WHERE id='human'",
    )
    .run();
  s.env.OPENAI_API_KEY = "mock";
  await s.moderation.drain();
  assert.equal(sent.length, 1);
  assert.equal(
    s.db.prepare("SELECT status FROM creative_posts WHERE id='failure'").get()
      .status,
    "activo",
  );
  assert.equal((await s.moderation.decision("legacy")).state, "manual");
  assert.equal((await s.moderation.decision("human")).state, "manual");
});
