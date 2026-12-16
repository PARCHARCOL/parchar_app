/* Copyright (c) JOSIDIA. Parchar source attribution. */
const { randomUUID, randomInt } = require("node:crypto");
const { normalizeCreation } = require("./creative-wall");
const { localChecks } = require("./creative-moderation");
const { WORKS, MAX_OBJECTS, validNormal } = require("./planet-works");
const { canonicalPlanetId, planetName } = require("./planet-identity");
const { relocatePlanet } = require("./planet-relocation");
const REACTIONS = ["like", "love", "wow", "care"];
const DAILY_SUPPLIES = Object.freeze({ water: 8, seeds: 6, materials: 1 });
const CARE = {
  water: { water: 1, seeds: 0, gain: 7 },
  plant: { water: 1, seeds: 1, gain: 12 },
  cultivate: { water: 0, seeds: 1, gain: 9 },
  clean: { water: 0, seeds: 0, gain: 5 },
  ...Object.fromEntries(
    Object.entries(WORKS).map(([type, spec]) => ["work_" + type, spec]),
  ),
};
function problem(status, message) {
  const e = new Error(message);
  e.status = status;
  throw e;
}
function planetId(value) {
  const id = canonicalPlanetId(value);
  if (!id) problem(400, "Selecciona un planeta valido.");
  return id;
}
function alias(value) {
  const s = String(value || "").trim();
  if (
    !s ||
    s.length > 24 ||
    localChecks({ alias: s, text: s, strokes: [] }).length
  )
    problem(
      400,
      "Escribe un nombre publico de hasta 24 caracteres, sin datos personales ni lenguaje ofensivo.",
    );
  return s;
}
function vitality(row, now = Date.now()) {
  if (!row) return 100;
  const days = Math.max(0, (now - Date.parse(row.last_care)) / 86400000 - 7);
  return Math.max(0, Math.min(100, Number(row.health) - days * 4));
}
function createPlanetCommunity({
  pool,
  sendJson,
  parseJsonBody,
  requireClientAuth,
  moderation,
  uploadMedia,
  now = () => Date.now(),
}) {
  const directory = require("./planet-directory").createPlanetDirectory({
    pool,
    now,
  });
  const availabilityCache =
    require("./creative-read-cache").createCreativeReadCache({
      ttl: 1000,
      maxBytes: 1024 * 1024,
      now,
    });
  const travel = require("./planet-travel").createPlanetTravel({
    pool,
    sendJson,
    parseJsonBody,
    requireClientAuth,
    validatePlanetId: planetId,
    now,
  });
  const presence = require("./planet-presence").createPlanetPresence({
    pool,
    now,
  });
  let queue = Promise.resolve();
  const serial = (fn) => {
    const r = queue.then(fn);
    queue = r.catch(() => {});
    return r;
  };
  async function transaction(fn) {
    const execute = async () => {
      const db = pool.connect ? await pool.connect() : pool;
      try {
        await db.query("BEGIN");
        const out = await fn(db);
        await db.query("COMMIT");
        return out;
      } catch (e) {
        await db.query("ROLLBACK").catch(() => {});
        throw e;
      } finally {
        db.release?.();
      }
    };
    return pool.connect ? execute() : serial(execute);
  }
  const stamp = () => new Date(now()).toISOString(),
    lock = pool.connect ? " FOR UPDATE" : "";
  function bogotaDayKey() {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat("en-US", {
        timeZone: "America/Bogota",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      })
        .formatToParts(new Date(now()))
        .map(({ type, value }) => [type, value]),
    );
    return `${parts.year}-${parts.month}-${parts.day}`;
  }
  async function grantDailySupplies(db, clientId) {
    const granted = await db.query(
      "INSERT INTO planet_daily_grants(client_id,day_key) SELECT client_id,$2 FROM planet_inventory WHERE client_id=$1 ON CONFLICT(client_id) DO UPDATE SET day_key=EXCLUDED.day_key WHERE planet_daily_grants.day_key<EXCLUDED.day_key",
      [clientId, bogotaDayKey()],
    );
    if (!granted.rowCount) return false;
    await db.query(
      "UPDATE planet_inventory SET water=water+$1,seeds=seeds+$2,materials=materials+$3 WHERE client_id=$4",
      [DAILY_SUPPLIES.water, DAILY_SUPPLIES.seeds, DAILY_SUPPLIES.materials, clientId],
    );
    return true;
  }
  const dialogue = require("./planet-dialogue").createPlanetDialogue({
    pool,
    transaction,
    owner,
    capabilities,
    problem,
    stamp,
    now,
    moderation,
    presenceIdForClient: presence.peerId,
  });
  async function init() {
    for (const sql of [
      "CREATE TABLE IF NOT EXISTS planet_owners (planet_id TEXT PRIMARY KEY,client_id INTEGER UNIQUE NOT NULL,alias TEXT NOT NULL,health REAL NOT NULL DEFAULT 100,tree_count INTEGER NOT NULL DEFAULT 0,last_care TEXT NOT NULL,created_at TEXT NOT NULL)",
      "CREATE TABLE IF NOT EXISTS planet_inventory (client_id INTEGER PRIMARY KEY,water INTEGER NOT NULL DEFAULT 8,seeds INTEGER NOT NULL DEFAULT 6,materials INTEGER NOT NULL DEFAULT 0)",
      "CREATE TABLE IF NOT EXISTS planet_daily_grants (client_id INTEGER PRIMARY KEY,day_key TEXT NOT NULL)",
      "CREATE TABLE IF NOT EXISTS planet_access (id TEXT PRIMARY KEY,planet_id TEXT NOT NULL,visitor_id INTEGER NOT NULL,alias TEXT NOT NULL,status TEXT NOT NULL,can_publish INTEGER NOT NULL DEFAULT 0,can_care INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL,updated_at TEXT NOT NULL,UNIQUE(planet_id,visitor_id))",
      "CREATE INDEX IF NOT EXISTS planet_access_owner ON planet_access(planet_id,status,created_at)",
      "CREATE TABLE IF NOT EXISTS planet_posts (post_id TEXT PRIMARY KEY,planet_id TEXT NOT NULL,parent_id TEXT,normal TEXT NOT NULL)",
      "CREATE TABLE IF NOT EXISTS planet_post_formats (post_id TEXT PRIMARY KEY,kind TEXT NOT NULL,expires_at TEXT)",
      "CREATE INDEX IF NOT EXISTS planet_post_formats_expiry ON planet_post_formats(expires_at)",
      "CREATE TABLE IF NOT EXISTS planet_media_uploads (id TEXT PRIMARY KEY,client_id INTEGER NOT NULL,media_url TEXT NOT NULL,created_at TEXT NOT NULL,consumed_at TEXT)",
      "CREATE INDEX IF NOT EXISTS planet_media_uploads_owner ON planet_media_uploads(client_id,created_at)",
      "CREATE TABLE IF NOT EXISTS planet_work_sites (favor_id TEXT PRIMARY KEY,planet_id TEXT NOT NULL,kind TEXT NOT NULL,normal TEXT NOT NULL)",
      "CREATE INDEX IF NOT EXISTS planet_work_sites_world ON planet_work_sites(planet_id)",
      "CREATE TABLE IF NOT EXISTS planet_objects (favor_id TEXT PRIMARY KEY,planet_id TEXT NOT NULL,type TEXT NOT NULL,normal TEXT NOT NULL,created_at TEXT NOT NULL)",
      "CREATE INDEX IF NOT EXISTS planet_objects_world ON planet_objects(planet_id)",
      "CREATE TABLE IF NOT EXISTS planet_build_access (access_id TEXT PRIMARY KEY,allowed INTEGER NOT NULL DEFAULT 0)",
      "CREATE TABLE IF NOT EXISTS planet_starter (client_id INTEGER PRIMARY KEY)",
      "CREATE TABLE IF NOT EXISTS planet_profiles (client_id INTEGER PRIMARY KEY,pet TEXT NOT NULL DEFAULT 'dog')",
      "CREATE TABLE IF NOT EXISTS planet_avatar_preferences (client_id INTEGER PRIMARY KEY,avatar TEXT NOT NULL DEFAULT 'man')",
      "CREATE TABLE IF NOT EXISTS planet_moves (id TEXT PRIMARY KEY,client_id INTEGER NOT NULL,from_id TEXT NOT NULL,to_id TEXT NOT NULL,created_at TEXT NOT NULL)",
      "CREATE INDEX IF NOT EXISTS planet_moves_actor ON planet_moves(client_id,from_id,to_id)",
      "CREATE TABLE IF NOT EXISTS planet_move_operators (move_id TEXT PRIMARY KEY,staff_id TEXT NOT NULL,staff_username TEXT NOT NULL)",
      "CREATE INDEX IF NOT EXISTS planet_posts_world ON planet_posts(planet_id,parent_id)",
      "CREATE TABLE IF NOT EXISTS planet_reactions (post_id TEXT NOT NULL,client_id INTEGER NOT NULL,reaction TEXT NOT NULL,PRIMARY KEY(post_id,client_id))",
      "CREATE TABLE IF NOT EXISTS planet_favors (id TEXT PRIMARY KEY,planet_id TEXT NOT NULL,actor_id INTEGER NOT NULL,kind TEXT NOT NULL,day_key TEXT NOT NULL,status TEXT NOT NULL,created_at TEXT NOT NULL,completed_at TEXT,UNIQUE(planet_id,actor_id,kind,day_key))",
      "CREATE INDEX IF NOT EXISTS planet_favors_pending ON planet_favors(planet_id,status,created_at)",
      "CREATE TABLE IF NOT EXISTS planet_chains (id TEXT PRIMARY KEY,client_id INTEGER NOT NULL,source_author INTEGER NOT NULL,source_favor TEXT UNIQUE NOT NULL,status TEXT NOT NULL,created_at TEXT NOT NULL,completed_at TEXT)",
      "CREATE INDEX IF NOT EXISTS planet_chain_actor ON planet_chains(client_id,status,created_at)",
      "CREATE TABLE IF NOT EXISTS planet_chain_steps (chain_id TEXT NOT NULL,recipient_id INTEGER NOT NULL,favor_id TEXT UNIQUE NOT NULL,PRIMARY KEY(chain_id,recipient_id))",
    ])
      await pool.query(sql);
    await directory.init();
    await travel.init();
    await dialogue.init();
    await presence.init();
  }
  async function owner(db, id, locked = false) {
    return (
      (
        await db.query(
          "SELECT * FROM planet_owners WHERE planet_id=$1" +
            (locked ? lock : ""),
          [id],
        )
      ).rows[0] || null
    );
  }
  async function capabilities(db, id, actor, own) {
    if (!own)
      return { owner: false, publish: false, care: false, build: false };
    if (Number(own.client_id) === actor)
      return { owner: true, publish: true, care: true, build: true };
    const row = (
      await db.query(
        "SELECT a.*,b.allowed AS can_build FROM planet_access a LEFT JOIN planet_build_access b ON b.access_id=a.id WHERE a.planet_id=$1 AND a.visitor_id=$2",
        [id, actor],
      )
    ).rows[0];
    return {
      owner: false,
      publish: row?.status === "approved" && !!Number(row.can_publish),
      care: row?.status === "approved" && !!Number(row.can_care),
      build: row?.status === "approved" && !!Number(row.can_build),
      request: row?.status || "",
    };
  }
  function expose(row, actor) {
    const p = JSON.parse(row.payload);
    return {
      id: row.id,
      title: p.title,
      text: p.text,
      mediaUrl: p.mediaUrl || null,
      mediaType: p.mediaType || null,
      alias: p.alias,
      createdAt: row.created_at,
      status: row.status,
      ...(row.status === "pendiente" && Number(row.author_id) === actor
        ? {
            moderation: ["queued", "processing"].includes(row.moderation_state)
              ? "automatic"
              : "exception",
          }
        : {}),
      mine: Number(row.author_id) === actor,
      normal: JSON.parse(row.normal),
      reactions: Object.fromEntries(
        REACTIONS.map((k) => [k, Number(row[k + "_count"] || 0)]),
      ),
      myReaction: row.my_reaction || null,
      comments: Number(row.comments || 0),
      kind: row.post_kind || "post",
      expiresAt: row.expires_at || null,
      timeRemainingMs: row.expires_at
        ? Math.max(0, Date.parse(row.expires_at) - now())
        : null,
    };
  }
  async function posts(
    db,
    id,
    actor,
    parent = null,
    before = null,
    onlyId = null,
  ) {
    const extra = parent ? "pp.parent_id=$3" : "pp.parent_id IS NULL",
      values = parent ? [id, actor, parent] : [id, actor];
    let cursor = "";
    if (onlyId) {
      values.push(onlyId);
      cursor += ` AND p.id=$${values.length}`;
    }
    const expiryIndex = values.length + 1;
    values.push(stamp());
    cursor += ` AND (pf.expires_at IS NULL OR pf.expires_at>$${expiryIndex})`;
    if (before) {
      const parts = String(before).split("|");
      if (
        parts.length !== 2 ||
        String(before).length > 100 ||
        !Number.isFinite(Date.parse(parts[0])) ||
        !/^[a-f0-9-]{36}$/.test(parts[1])
      )
        problem(400, "Selecciona una pagina valida.");
      const n = values.length + 1;
      values.push(...parts);
      cursor += ` AND (p.created_at<$${n} OR (p.created_at=$${n} AND p.id<$${n + 1}))`;
    }
    const sql = `SELECT p.*,pp.normal,m.state AS moderation_state,pf.kind AS post_kind,pf.expires_at,${REACTIONS.map((k) => `(SELECT COUNT(*) FROM planet_reactions r WHERE r.post_id=p.id AND r.reaction='${k}') AS ${k}_count`).join(",")},(SELECT reaction FROM planet_reactions r WHERE r.post_id=p.id AND r.client_id=$2) AS my_reaction,(SELECT COUNT(*) FROM planet_posts c JOIN creative_posts cp ON cp.id=c.post_id WHERE c.parent_id=p.id AND cp.status='activo') AS comments FROM planet_posts pp JOIN creative_posts p ON p.id=pp.post_id LEFT JOIN creative_moderation m ON m.post_id=p.id LEFT JOIN planet_post_formats pf ON pf.post_id=p.id WHERE pp.planet_id=$1 AND ${extra} AND (p.status='activo' OR (p.author_id=$2 AND p.status='pendiente'))${cursor} ORDER BY p.created_at DESC,p.id DESC LIMIT 31`;
    const rows = (await db.query(sql, values)).rows;
    return {
      items: rows.slice(0, 30).map((r) => expose(r, actor)),
      more: rows.length > 30,
      next: rows.length > 30 ? `${rows[29].created_at}|${rows[29].id}` : null,
    };
  }
  async function state(id, actor, before = null) {
    const own = await owner(pool, id),
      caps = await capabilities(pool, id, actor, own),
      mine = actor
        ? (
            await pool.query(
              "SELECT planet_id FROM planet_owners WHERE client_id=$1",
              [actor],
            )
          ).rows[0]
        : null;
    return {
      planetId: id,
      claimed: !!own,
      ownerAlias: own?.alias || "",
      health: Math.round(vitality(own, now())),
      trees: Number(own?.tree_count || 0),
      capabilities: caps,
      myPlanetId: mine?.planet_id || null,
      workSites: (
        await pool.query(
          "SELECT s.normal,s.kind FROM planet_work_sites s JOIN planet_favors f ON f.id=s.favor_id WHERE s.planet_id=$1 AND f.status='done' ORDER BY f.completed_at ASC,f.id ASC",
          [id],
        )
      ).rows.map((s) => ({ kind: s.kind, normal: JSON.parse(s.normal) })),
      objects: (
        await pool.query(
          "SELECT o.favor_id,o.type,o.normal,o.created_at FROM planet_objects o JOIN planet_favors f ON f.id=o.favor_id WHERE o.planet_id=$1 AND f.status='done' ORDER BY o.created_at ASC,o.favor_id ASC",
          [id],
        )
      ).rows.map((o) => ({
        id: o.favor_id,
        type: o.type,
        normal: JSON.parse(o.normal),
        createdAt: o.created_at,
      })),
      objectCapacity: MAX_OBJECTS,
      ...(await posts(pool, id, actor, null, before)),
    };
  }
  async function accessPage(id, page = 0) {
    if (!Number.isInteger(page) || page < 0 || page > 10000)
      problem(400, "Selecciona una pagina valida.");
    const rows = (
      await pool.query(
        "SELECT a.id,a.alias,a.status,a.can_publish,a.can_care,b.allowed AS can_build FROM planet_access a LEFT JOIN planet_build_access b ON b.access_id=a.id WHERE a.planet_id=$1 AND a.status IN ('pending','approved') ORDER BY a.created_at DESC,a.id DESC LIMIT 31 OFFSET $2",
        [id, page * 30],
      )
    ).rows;
    return {
      items: rows.slice(0, 30),
      nextPage: rows.length > 30 ? page + 1 : null,
    };
  }
  async function dashboard(actor) {
    const dailyGranted = await transaction(async (db) => {
      const granted = await db.query(
        "INSERT INTO planet_starter(client_id) SELECT client_id FROM planet_inventory WHERE client_id=$1 ON CONFLICT(client_id) DO NOTHING",
        [actor],
      );
      if (granted.rowCount)
        await db.query(
          "UPDATE planet_inventory SET materials=materials+4 WHERE client_id=$1",
          [actor],
        );
      return grantDailySupplies(db, actor);
    });
    const own = (
        await pool.query("SELECT * FROM planet_owners WHERE client_id=$1", [
          actor,
        ])
      ).rows[0],
      inventory = (
        await pool.query(
          "SELECT water,seeds,materials FROM planet_inventory WHERE client_id=$1",
          [actor],
        )
      ).rows[0] || { water: 0, seeds: 0, materials: 0 };
    const requestPage = own
        ? await accessPage(own.planet_id)
        : { items: [], nextPage: null },
      requests = requestPage.items;
    const favors = own
      ? (
          await pool.query(
            "SELECT f.id,f.kind,f.status,f.created_at,COALESCE(a.alias,'Visitante') AS alias FROM planet_favors f LEFT JOIN planet_access a ON a.planet_id=f.planet_id AND a.visitor_id=f.actor_id WHERE f.planet_id=$1 AND f.status='pending' ORDER BY f.created_at ASC LIMIT 30",
            [own.planet_id],
          )
        ).rows
      : [];
    const chains = (
      await pool.query(
        "SELECT c.id,c.status,c.created_at,(SELECT COUNT(*) FROM planet_chain_steps s WHERE s.chain_id=c.id) AS progress FROM planet_chains c WHERE c.client_id=$1 ORDER BY c.created_at DESC LIMIT 20",
        [actor],
      )
    ).rows.map((c) => ({ ...c, progress: Number(c.progress) }));
    return {
      planetId: own?.planet_id || null,
      dailySupplies: {
        ...DAILY_SUPPLIES,
        day: bogotaDayKey(),
        granted: dailyGranted,
      },
      inventory: Object.fromEntries(
        ["water", "seeds", "materials"].map((k) => [k, Number(inventory[k])]),
      ),
      requests,
      requestsNextPage: requestPage.nextPage,
      favors,
      chains,
      profile: {
        pet:
          (
            await pool.query(
              "SELECT pet FROM planet_profiles WHERE client_id=$1",
              [actor],
            )
          ).rows[0]?.pet || "dog",
        avatar:
          (
            await pool.query(
              "SELECT avatar FROM planet_avatar_preferences WHERE client_id=$1",
              [actor],
            )
          ).rows[0]?.avatar || "man",
      },
    };
  }
  async function complete(db, favor, own) {
    if (favor.status !== "pending") return { ok: true, status: favor.status };
    const actor = Number(favor.actor_id),
      recipient = Number(own.client_id),
      caps = await capabilities(db, favor.planet_id, actor, own);
    if (!(CARE[favor.kind]?.group === "build" ? caps.build : caps.care))
      problem(
        403,
        "El visitante ya no tiene permiso para cuidar este planeta.",
      );
    await grantDailySupplies(db, actor);
    const previous = (
      await db.query(
        "SELECT completed_at FROM planet_favors WHERE planet_id=$1 AND kind=$2 AND status='done' ORDER BY completed_at DESC LIMIT 1",
        [favor.planet_id, favor.kind],
      )
    ).rows[0];
    if (
      previous &&
      (!favor.kind.startsWith("work_") || favor.kind === "work_restore") &&
      now() - Date.parse(previous.completed_at) < 20 * 3600000
    )
      problem(409, "Esta labor ya fue realizada. Deja descansar el planeta.");
    const cost = CARE[favor.kind],
      debit = await db.query(
        "UPDATE planet_inventory SET water=water-$1,seeds=seeds-$2,materials=materials-$4 WHERE client_id=$3 AND water>=$1 AND seeds>=$2 AND materials>=$4",
        [cost.water, cost.seeds, actor, cost.materials || 0],
      );
    if (!debit.rowCount) problem(409, "No tienes los insumos necesarios.");
    const date = stamp();
    await db.query(
      "UPDATE planet_favors SET status='done',completed_at=$1 WHERE id=$2 AND status='pending'",
      [date, favor.id],
    );
    await db.query(
      "UPDATE planet_owners SET health=$1,last_care=$2,tree_count=tree_count+$3 WHERE planet_id=$4",
      [
        Math.min(100, vitality(own, now()) + cost.gain),
        date,
        ["plant", "work_tree", "work_fruit"].includes(favor.kind) ? 1 : 0,
        favor.planet_id,
      ],
    );
    if (actor !== recipient) {
      let chain = (
        await db.query(
          "SELECT * FROM planet_chains WHERE client_id=$1 AND status='active' ORDER BY created_at ASC,id ASC LIMIT 1" +
            lock,
          [actor],
        )
      ).rows[0];
      if (!chain) {
        chain = { id: randomUUID() };
        await db.query(
          "INSERT INTO planet_chains(id,client_id,source_author,source_favor,status,created_at) VALUES($1,$2,0,$3,'active',$4)",
          [chain.id, actor, "help:" + favor.id, date],
        );
      }
      if (chain) {
        await db.query(
          "INSERT INTO planet_chain_steps(chain_id,recipient_id,favor_id) VALUES($1,$2,$3) ON CONFLICT(chain_id,recipient_id) DO NOTHING",
          [chain.id, recipient, favor.id],
        );
        const count = Number(
          (
            await db.query(
              "SELECT COUNT(*) AS total FROM planet_chain_steps WHERE chain_id=$1",
              [chain.id],
            )
          ).rows[0].total,
        );
        if (count >= 3) {
          const changed = await db.query(
            "UPDATE planet_chains SET status='complete',completed_at=$1 WHERE id=$2 AND status='active'",
            [date, chain.id],
          );
          if (changed.rowCount)
            await db.query(
              "UPDATE planet_inventory SET water=water+3,seeds=seeds+2,materials=materials+1 WHERE client_id=$1",
              [actor],
            );
        }
      }
    }
    return { ok: true, status: "done" };
  }
  async function handle(req, res, url, uploadedFile = null) {
    if (/^\/api\/planets\/travels(?:\/|$)/.test(url.pathname))
      return travel.handle(req, res, url);
    res.setHeader?.("Cache-Control", "no-store");
    try {
      const parts = url.pathname
          .slice("/api/planets".length)
          .split("/")
          .filter(Boolean)
          .map(decodeURIComponent),
        hasToken = !!(
          req.headers?.authorization || req.headers?.["x-client-token"]
        );
      let auth = null;
      if (req.method !== "GET" || parts[0] === "me" || hasToken) {
        auth = await requireClientAuth(req, res);
        if (!auth) return;
      }
      const actor = auth ? Number(auth.client.id) : 0;
      if (req.method === "POST" && parts.length === 2 && parts[1] === "media") {
        if (!uploadedFile) problem(400, "Selecciona una imagen para publicar.");
        const uploadPlanetId = planetId(parts[0]),
          own = await owner(pool, uploadPlanetId),
          caps = await capabilities(pool, uploadPlanetId, actor, own);
        if (!own || !caps.publish)
          problem(403, "Necesitas autorizacion para publicar en este planeta.");
        const recentUploads = Number((await pool.query(
          "SELECT COUNT(*) AS total FROM planet_media_uploads WHERE client_id=$1 AND created_at>$2",
          [actor, new Date(now() - 60 * 60 * 1000).toISOString()],
        )).rows[0]?.total || 0);
        if (recentUploads >= 5)
          problem(429, "Alcanzaste el limite temporal de carga de imagenes. Intenta mas tarde.");
        if (typeof uploadMedia !== "function")
          problem(503, "La carga de imagenes no esta disponible.");
        const mediaUrl = await uploadMedia(uploadedFile);
        const id = randomUUID();
        await pool.query(
          "INSERT INTO planet_media_uploads(id,client_id,media_url,created_at) VALUES($1,$2,$3,$4)",
          [id, actor, mediaUrl, stamp()],
        );
        return sendJson(res, 201, { id, mediaType: "image/webp" });
      }
      if (req.method === "GET" && parts[0] === "search" && parts.length === 1)
        return sendJson(
          res,
          200,
          await directory.search(url.searchParams.get("q")),
        );
      if (
        req.method === "POST" &&
        parts[0] === "me" &&
        parts[1] === "profile" &&
        parts.length === 2
      ) {
        const body = await parseJsonBody(req);
        const keys = body && typeof body === "object" ? Object.keys(body) : [];
        if (keys.length !== 1 || !["pet", "avatar"].includes(keys[0]))
          problem(400, "Elige una mascota o un avatar valido.");
        if (keys[0] === "pet") {
          if (!["dog", "cat"].includes(body.pet))
            problem(400, "Elige perro o gato como mascota.");
          await pool.query(
            "INSERT INTO planet_profiles(client_id,pet) VALUES($1,$2) ON CONFLICT(client_id) DO UPDATE SET pet=$2",
            [actor, body.pet],
          );
          return sendJson(res, 200, { ok: true, profile: { pet: body.pet } });
        }
        if (!["man", "woman", "classic"].includes(body.avatar))
          problem(400, "Elige uno de los tres avatares disponibles.");
        await pool.query(
          "INSERT INTO planet_avatar_preferences(client_id,avatar) VALUES($1,$2) ON CONFLICT(client_id) DO UPDATE SET avatar=$2",
          [actor, body.avatar],
        );
        return sendJson(res, 200, { ok: true, profile: { avatar: body.avatar } });
      }
      if (req.method === "GET" && parts[0] === "me")
        return sendJson(res, 200, await dashboard(actor));
      if (req.method === "GET" && !parts.length) {
        const raw = String(url.searchParams.get("ids") || "")
          .split(",")
          .filter(Boolean);
        if (raw.length > 108)
          problem(400, "Acerca el mapa para consultar estos planetas.");
        const ids = [...new Set(raw.map(planetId))];
        if (!ids.length) return sendJson(res, 200, { items: [] });
        const result = await availabilityCache.read(
          ids.slice().sort().join(","),
          async () => {
            const rows = (
              await pool.query(
                `SELECT o.planet_id,o.alias,o.health,o.last_care,(SELECT COUNT(*) FROM planet_posts pp JOIN creative_posts cp ON cp.id=pp.post_id LEFT JOIN planet_post_formats pf ON pf.post_id=cp.id WHERE pp.planet_id=o.planet_id AND pp.parent_id IS NULL AND cp.status='activo' AND (pf.expires_at IS NULL OR pf.expires_at>$${ids.length + 1})) AS publications FROM planet_owners o WHERE o.planet_id IN (${ids.map((_, i) => "$" + (i + 1)).join(",")})`,
                [...ids, new Date(now()).toISOString()],
              )
            ).rows;
            return {
              items: rows.map((row) => ({
                planetId: row.planet_id,
                alias: row.alias,
                health: Math.round(vitality(row, now())),
                publications: Number(row.publications || 0),
              })),
            };
          },
        );
        return sendJson(res, 200, result);
      }
      const id = planetId(parts[0]);
      if (parts[1] === "presence" && parts.length === 2) {
        if (req.method === "POST")
          return sendJson(
            res,
            200,
            await presence.update(id, actor, await parseJsonBody(req)),
          );
        if (req.method === "DELETE") {
          await presence.leave(actor);
          return sendJson(res, 200, { ok: true });
        }
        problem(405, "Accion de presencia no disponible.");
      }
      if (parts[1] === "dialogue" && parts.length === 2) {
        if (req.method === "GET")
          return sendJson(
            res,
            200,
            await dialogue.get(id, actor, url.searchParams.get("thread"), {
              before: url.searchParams.get("before"),
              contactsBefore: url.searchParams.get("contactsBefore"),
            }),
          );
        if (req.method === "POST") {
          const body = await parseJsonBody(req);
          if (
            !body ||
            Array.isArray(body) ||
            Buffer.byteLength(JSON.stringify(body)) > 5000
          )
            problem(400, "Mensaje invalido.");
          return sendJson(res, 200, await dialogue.send(id, actor, body));
        }
        problem(405, "Accion no disponible.");
      }
      if (req.method === "GET" && parts.length === 1)
        return sendJson(
          res,
          200,
          await state(id, actor, url.searchParams.get("before")),
        );
      if (
        req.method === "GET" &&
        parts[1] === "posts" &&
        parts[3] === "comments"
      ) {
        const parent = (
          await pool.query(
            "SELECT p.id FROM creative_posts p JOIN planet_posts pp ON pp.post_id=p.id WHERE p.id=$1 AND pp.planet_id=$2 AND p.status='activo'",
            [parts[2], id],
          )
        ).rows[0];
        if (!parent) problem(404, "Publicacion no disponible.");
        return sendJson(
          res,
          200,
          await posts(
            pool,
            id,
            actor,
            parent.id,
            url.searchParams.get("before"),
          ),
        );
      }
      if (req.method === "GET" && parts[1] === "access") {
        const own = await owner(pool, id);
        if (!own || Number(own.client_id) !== actor)
          problem(403, "Solo el propietario consulta los permisos.");
        return sendJson(
          res,
          200,
          await accessPage(id, Number(url.searchParams.get("page") || 0)),
        );
      }
      if (req.method === "GET" && parts[1] === "posts" && parts.length === 3) {
        const result = await posts(pool, id, actor, null, null, parts[2]);
        if (!result.items.length) problem(404, "Publicacion no disponible.");
        return sendJson(res, 200, result.items[0]);
      }
      if (req.method !== "POST") problem(404, "Accion no disponible.");
      const body = await parseJsonBody(req);
      if (Buffer.byteLength(JSON.stringify(body)) > 12000)
        problem(400, "La solicitud es demasiado grande.");
      if (parts[1] === "relocate" && parts.length === 2) {
        if (!body || body.confirmed !== true)
          problem(400, "Confirma el cambio de planeta antes de continuar.");
        const from = planetId(body.fromPlanetId);
        if (from === id) problem(400, "Elige un planeta diferente al actual.");
        const result = await transaction((db) =>
          relocatePlanet({
            db,
            actor,
            from,
            to: id,
            postgres: !!pool.connect,
            stamp,
            directory,
            problem,
          }),
        );
        directory.invalidate();
        return sendJson(res, 200, result);
      }
      if (parts[1] === "claim") {
        const name = alias(body.alias);
        const result = await transaction(async (db) => {
          const mine = (
            await db.query(
              "SELECT planet_id FROM planet_owners WHERE client_id=$1",
              [actor],
            )
          ).rows[0];
          if (mine && mine.planet_id !== id)
            problem(
              409,
              "Ya tienes un planeta. Solo se permite uno gratis por cuenta.",
            );
          const existing = await owner(db, id, true);
          if (existing && Number(existing.client_id) !== actor)
            problem(
              409,
              "Otra persona ya eligio este planeta. Selecciona uno disponible.",
            );
          if (!existing) {
            await db.query(
              "INSERT INTO planet_owners(planet_id,client_id,alias,last_care,created_at) VALUES($1,$2,$3,$4,$4)",
              [id, actor, name, stamp()],
            );
            await directory.register(db, [{ planet_id: id, alias: name }]);
          }
          await db.query(
            "INSERT INTO planet_inventory(client_id) VALUES($1) ON CONFLICT(client_id) DO NOTHING",
            [actor],
          );
          return { ok: true, planetId: id };
        });
        directory.invalidate();
        return sendJson(res, 200, result);
      }
      if (parts[1] === "access")
        return sendJson(
          res,
          200,
          await transaction(async (db) => {
            const own = await owner(db, id, true);
            if (!own) problem(409, "Este planeta aun no tiene propietario.");
            if (parts[2]) {
              if (Number(own.client_id) !== actor)
                problem(403, "Solo el propietario decide los permisos.");
              const action = body.action;
              if (
                action === "approve" &&
                body.publish !== true &&
                body.care !== true &&
                body.build !== true
              )
                problem(400, "Selecciona al menos un permiso.");
              if (!["approve", "deny", "revoke"].includes(action))
                problem(400, "Selecciona una decision valida.");
              const status =
                action === "approve"
                  ? "approved"
                  : action === "deny"
                    ? "denied"
                    : "revoked";
              const changed = await db.query(
                "UPDATE planet_access SET status=$1,can_publish=$2,can_care=$3,updated_at=$4 WHERE id=$5 AND planet_id=$6",
                [
                  status,
                  action === "approve" && body.publish === true ? 1 : 0,
                  action === "approve" && body.care === true ? 1 : 0,
                  stamp(),
                  parts[2],
                  id,
                ],
              );
              if (!changed.rowCount) problem(404, "Solicitud no disponible.");
              await db.query(
                "INSERT INTO planet_build_access(access_id,allowed) VALUES($1,$2) ON CONFLICT(access_id) DO UPDATE SET allowed=$2",
                [parts[2], action === "approve" && body.build === true ? 1 : 0],
              );
              return { ok: true };
            }
            if (Number(own.client_id) === actor)
              problem(400, "Ya eres el propietario.");
            const existing = (
              await db.query(
                "SELECT * FROM planet_access WHERE planet_id=$1 AND visitor_id=$2",
                [id, actor],
              )
            ).rows[0];
            if (existing && ["pending", "approved"].includes(existing.status))
              return { ok: true, status: existing.status };
            if (existing && now() - Date.parse(existing.updated_at) < 86400000)
              problem(
                429,
                "Espera un dia antes de volver a solicitar permiso.",
              );
            const date = stamp();
            const outgoing = Number(
                (
                  await db.query(
                    "SELECT COUNT(*) AS total FROM planet_access WHERE visitor_id=$1 AND status='pending'",
                    [actor],
                  )
                ).rows[0].total,
              ),
              incoming = Number(
                (
                  await db.query(
                    "SELECT COUNT(*) AS total FROM planet_access WHERE planet_id=$1 AND status='pending'",
                    [id],
                  )
                ).rows[0].total,
              );
            if (outgoing >= 10 || incoming >= 100)
              problem(
                429,
                "Hay solicitudes pendientes. Espera antes de enviar otra.",
              );
            await db.query(
              "INSERT INTO planet_access(id,planet_id,visitor_id,alias,status,created_at,updated_at) VALUES($1,$2,$3,$4,'pending',$5,$5) ON CONFLICT(planet_id,visitor_id) DO UPDATE SET status='pending',alias=$4,updated_at=$5,can_publish=0,can_care=0",
              [randomUUID(), id, actor, alias(body.alias), date],
            );
            return { ok: true, status: "pending" };
          }),
        );
      if (parts[1] === "works")
        return sendJson(
          res,
          200,
          await transaction(async (db) => {
            const own = await owner(db, id, true);
            if (!own) problem(409, "Este planeta aun no tiene propietario.");
            const type = body.type,
              spec = WORKS[type];
            if (typeof type !== "string" || !Object.hasOwn(WORKS, type))
              problem(400, "Selecciona una semilla o construccion valida.");
            const caps = await capabilities(db, id, actor, own);
            if (!(spec.group === "build" ? caps.build : caps.care))
              problem(
                403,
                "Necesitas permiso del propietario para esta labor.",
              );
            await grantDailySupplies(db, actor);
            if (!validNormal(body.normal))
              problem(400, "Selecciona un lugar valido.");
            if (
              typeof body.requestId !== "string" ||
              !/^[a-f0-9-]{36}$/.test(body.requestId)
            )
              problem(400, "Identificador de labor invalido.");
            const kind = "work_" + type,
              key = "request:" + body.requestId;
            const prior = (
              await db.query(
                "SELECT * FROM planet_favors WHERE planet_id=$1 AND actor_id=$2 AND kind=$3 AND day_key=$4",
                [id, actor, kind, key],
              )
            ).rows[0];
            if (prior)
              return {
                ok: true,
                id: prior.id,
                status: prior.status,
                replayed: true,
              };
            const inventory = (
              await db.query(
                "SELECT * FROM planet_inventory WHERE client_id=$1" + lock,
                [actor],
              )
            ).rows[0];
            if (!inventory)
              problem(403, "Elige tu planeta gratis antes de ayudar.");
            if (
              ["water", "seeds", "materials"].some(
                (k) => Number(inventory[k]) < spec[k],
              )
            )
              problem(409, "No tienes los insumos necesarios.");
            const pending = Number(
              (
                await db.query(
                  "SELECT COUNT(*) AS total FROM planet_favors WHERE actor_id=$1 AND status='pending'",
                  [actor],
                )
              ).rows[0].total,
            );
            if (pending >= 10)
              problem(429, "Espera a que confirmen tus ayudas pendientes.");
            const normal = body.normal.map(
              (n) => n / Math.hypot(...body.normal),
            );
            if (spec.group !== "repair") {
              const sites = (
                await db.query(
                  "SELECT o.normal,o.type FROM planet_objects o JOIN planet_favors f ON f.id=o.favor_id WHERE o.planet_id=$1 AND f.status IN ('pending','done')",
                  [id],
                )
              ).rows;
              const legacy = (
                await db.query(
                  "SELECT s.normal FROM planet_work_sites s JOIN planet_favors f ON f.id=s.favor_id WHERE s.planet_id=$1 AND f.status IN ('pending','done')",
                  [id],
                )
              ).rows;
              if (sites.length + legacy.length >= MAX_OBJECTS)
                problem(
                  409,
                  "Este planeta ya tiene 96 siembras y construcciones. Conservamos todas las existentes.",
                );
              for (const site of [...sites, ...legacy]) {
                const other = JSON.parse(site.normal),
                  spacing =
                    spec.group === "build" ||
                    WORKS[site.type]?.group === "build"
                      ? 0.2
                      : 0.09;
                if (
                  normal.reduce((sum, n, i) => sum + n * other[i], 0) >
                  Math.cos(spacing)
                )
                  problem(
                    409,
                    "Hay una siembra o construccion muy cerca. Camina a otro espacio libre.",
                  );
              }
            } else if (vitality(own, now()) >= 100)
              problem(409, "El suelo ya esta recuperado.");
            const f = {
                id: randomUUID(),
                planet_id: id,
                actor_id: actor,
                kind,
                status: "pending",
              },
              date = stamp();
            await db.query(
              "INSERT INTO planet_favors(id,planet_id,actor_id,kind,day_key,status,created_at) VALUES($1,$2,$3,$4,$5,'pending',$6)",
              [f.id, id, actor, kind, key, date],
            );
            if (spec.group !== "repair")
              await db.query(
                "INSERT INTO planet_objects(favor_id,planet_id,type,normal,created_at) VALUES($1,$2,$3,$4,$5)",
                [f.id, id, type, JSON.stringify(normal), date],
              );
            return caps.owner
              ? { ...(await complete(db, f, own)), id: f.id }
              : { ok: true, id: f.id, status: "pending" };
          }),
        );
      if (parts[1] === "care")
        return sendJson(
          res,
          200,
          await transaction(async (db) => {
            const own = await owner(db, id, true);
            if (!own) problem(409, "Elige primero un planeta.");
            const caps = await capabilities(db, id, actor, own);
            if (!caps.care)
              problem(403, "Necesitas autorizacion del propietario.");
            if (
              typeof body.kind !== "string" ||
              !["water", "plant", "cultivate", "clean"].includes(body.kind)
            )
              problem(400, "Selecciona una labor valida.");
            await grantDailySupplies(db, actor);
            const mine = (
              await db.query(
                "SELECT planet_id FROM planet_owners WHERE client_id=$1",
                [actor],
              )
            ).rows[0];
            if (!mine) problem(403, "Elige tu planeta gratis antes de ayudar.");
            const date = stamp(),
              day = date.slice(0, 10),
              old = (
                await db.query(
                  "SELECT * FROM planet_favors WHERE planet_id=$1 AND actor_id=$2 AND kind=$3 AND day_key=$4",
                  [id, actor, body.kind, day],
                )
              ).rows[0];
            if (old)
              return {
                ok: true,
                id: old.id,
                status: old.status,
                replayed: true,
              };
            let normal = null;
            if (body.normal != null) {
              const n = body.normal;
              if (
                !Array.isArray(n) ||
                n.length !== 3 ||
                !n.every(Number.isFinite) ||
                Math.hypot(...n) < 0.5 ||
                Math.hypot(...n) > 1.5
              )
                problem(400, "Selecciona un lugar valido para la labor.");
              normal = n.map((value) => value / Math.hypot(...n));
            }
            const pending = Number(
              (
                await db.query(
                  "SELECT COUNT(*) AS total FROM planet_favors WHERE actor_id=$1 AND status='pending'",
                  [actor],
                )
              ).rows[0].total,
            );
            if (pending >= 10)
              problem(429, "Espera a que confirmen tus ayudas pendientes.");
            const f = {
              id: randomUUID(),
              planet_id: id,
              actor_id: actor,
              kind: body.kind,
              status: "pending",
            };
            await db.query(
              "INSERT INTO planet_favors(id,planet_id,actor_id,kind,day_key,status,created_at) VALUES($1,$2,$3,$4,$5,'pending',$6)",
              [f.id, id, actor, body.kind, day, date],
            );
            if (normal && ["plant", "cultivate"].includes(body.kind)) {
              const count =
                Number(
                  (
                    await db.query(
                      "SELECT COUNT(*) AS total FROM planet_work_sites s JOIN planet_favors f ON f.id=s.favor_id WHERE s.planet_id=$1 AND f.status IN ('pending','done')",
                      [id],
                    )
                  ).rows[0].total,
                ) +
                Number(
                  (
                    await db.query(
                      "SELECT COUNT(*) AS total FROM planet_objects o JOIN planet_favors f ON f.id=o.favor_id WHERE o.planet_id=$1 AND f.status IN ('pending','done')",
                      [id],
                    )
                  ).rows[0].total,
                );
              if (count >= MAX_OBJECTS)
                problem(
                  409,
                  "Este planeta ya tiene 96 siembras y construcciones. Conservamos todas las existentes.",
                );
              await db.query(
                "INSERT INTO planet_work_sites(favor_id,planet_id,kind,normal) VALUES($1,$2,$3,$4)",
                [f.id, id, body.kind, JSON.stringify(normal)],
              );
            }
            if (caps.owner)
              return { ...(await complete(db, f, own)), id: f.id };
            return { ok: true, id: f.id, status: "pending" };
          }),
        );
      if (parts[1] === "favors" && parts[2])
        return sendJson(
          res,
          200,
          await transaction(async (db) => {
            const own = await owner(db, id, true);
            if (!own || Number(own.client_id) !== actor)
              problem(403, "Solo el propietario confirma las ayudas.");
            const favor = (
              await db.query(
                "SELECT * FROM planet_favors WHERE id=$1 AND planet_id=$2",
                [parts[2], id],
              )
            ).rows[0];
            if (!favor) problem(404, "Ayuda no disponible.");
            if (body.action === "reject") {
              await db.query(
                "UPDATE planet_favors SET status='rejected' WHERE id=$1 AND status='pending'",
                [favor.id],
              );
              return { ok: true };
            }
            if (body.action !== "confirm")
              problem(400, "Selecciona una decision valida.");
            return complete(db, favor, own);
          }),
        );
      if (parts[1] === "posts") {
        const postId = parts[2],
          action = parts[3];
        if (postId) {
          const p = (
            await pool.query(
              "SELECT p.*,pp.planet_id,pp.parent_id FROM creative_posts p JOIN planet_posts pp ON pp.post_id=p.id LEFT JOIN planet_post_formats pf ON pf.post_id=p.id WHERE p.id=$1 AND pp.planet_id=$2 AND (pf.expires_at IS NULL OR pf.expires_at>$3)",
              [postId, id, stamp()],
            )
          ).rows[0];
          if (
            !p ||
            (p.status !== "activo" &&
              !(action === "delete" && Number(p.author_id) === actor))
          )
            problem(404, "Publicacion no disponible.");
          if (action === "reaction") {
            if (body.reaction != null && !REACTIONS.includes(body.reaction))
              problem(400, "Selecciona una reaccion valida.");
            if (body.reaction == null)
              await pool.query(
                "DELETE FROM planet_reactions WHERE post_id=$1 AND client_id=$2",
                [postId, actor],
              );
            else
              await pool.query(
                "INSERT INTO planet_reactions(post_id,client_id,reaction) VALUES($1,$2,$3) ON CONFLICT(post_id,client_id) DO UPDATE SET reaction=$3",
                [postId, actor, body.reaction],
              );
            return sendJson(res, 200, { ok: true });
          }
          if (action === "report") {
            if (
              ![
                "Acoso",
                "Contenido ofensivo",
                "Datos personales",
                "Publicidad no autorizada",
                "Otro",
              ].includes(body.reason)
            )
              problem(400, "Selecciona un motivo valido.");
            await pool.query(
              "INSERT INTO creative_reports(post_id,author_id,reason,created_at) VALUES($1,$2,$3,$4) ON CONFLICT(post_id,author_id) DO NOTHING",
              [postId, actor, body.reason, stamp()],
            );
            return sendJson(res, 200, { ok: true });
          }
          if (action === "delete") {
            const own = await owner(pool, id);
            if (
              Number(p.author_id) !== actor &&
              Number(own?.client_id) !== actor
            )
              problem(403, "No puedes retirar esta publicacion.");
            await pool.query(
              "UPDATE creative_posts SET status='retirado',reviewed_at=$1,reviewed_by=$2 WHERE id=$3",
              [stamp(), "Retiro en planeta", postId],
            );
            return sendJson(res, 200, { ok: true });
          }
          if (action !== "comments" || p.parent_id)
            problem(400, "Accion no disponible.");
        }
        const own = await owner(pool, id),
          caps = await capabilities(pool, id, actor, own);
        if (!own || (!postId && !caps.publish))
          problem(403, "Necesitas autorizacion para publicar en este planeta.");
        if (body.moderationConsent !== true)
          problem(
            400,
            "Autoriza el analisis automatico del mensaje antes de enviarlo. No se enviara a una cola manual.",
          );
        const blocked = (
          await pool.query(
            "SELECT author_id FROM creative_blocks WHERE author_id=$1",
            [actor],
          )
        ).rows[0];
        if (blocked) problem(403, "Tu cuenta no puede publicar.");
        const recent = (
          await pool.query(
            "SELECT created_at FROM creative_posts WHERE author_id=$1 ORDER BY created_at DESC LIMIT 31",
            [actor],
          )
        ).rows;
        if (
          (recent[0] &&
            now() - Date.parse(recent[0].created_at) <
              (postId ? 10000 : 60000)) ||
          recent.filter((p) => now() - Date.parse(p.created_at) < 3600000)
            .length >= (postId ? 30 : 5)
        )
          problem(429, "Espera un momento antes de volver a publicar.");
        const postKind = postId ? "comment" : String(body.kind || "post");
        if (!postId && !["post", "story", "thought"].includes(postKind))
          problem(400, "Selecciona publicacion, estado o pensamiento breve.");
        const text = String(body.text || "").trim();
        if (postKind === "thought" && text.length > 180)
          problem(400, "El pensamiento breve no puede superar 180 caracteres.");
        const mediaId = !postId ? String(body.mediaId || "") : "";
        if (mediaId && !/^[a-f0-9-]{36}$/i.test(mediaId))
          problem(400, "La imagen adjunta no es valida.");
        let mediaUrl = null;
        if (mediaId) {
          const staged = (await pool.query(
            "SELECT media_url,created_at,consumed_at FROM planet_media_uploads WHERE id=$1 AND client_id=$2",
            [mediaId, actor],
          )).rows[0];
          if (!staged || staged.consumed_at || now() - Date.parse(staged.created_at) > 30 * 60 * 1000)
            problem(400, "La imagen vencio. Vuelve a seleccionarla.");
          mediaUrl = staged.media_url;
        }
        const creation = normalizeCreation({
          format: "spatial-v1",
          kind: "node",
          title: postId
            ? "Comentario"
            : postKind === "thought"
              ? "Pensamiento"
              : String(body.title || (postKind === "story" ? "Estado" : "")).trim(),
          text,
          alias: alias(body.alias),
          topic: "reflexiones",
          depth: 50,
          city: "",
          lifetime: "permanent",
          avatar: "violeta",
          background: "#18112c",
          strokes: [],
        });
        if (mediaUrl) {
          creation.mediaUrl = mediaUrl;
          creation.mediaType = "image/webp";
        }
        if (creation.text.length > 1200)
          problem(400, "El mensaje no puede superar 1200 caracteres.");
        if (await moderation.duplicate(actor, creation))
          problem(409, "Ya enviaste esta publicacion.");
        const normal = body.normal || [0, 1, 0];
        if (
          !Array.isArray(normal) ||
          normal.length !== 3 ||
          !normal.every(Number.isFinite) ||
          Math.hypot(...normal) < 0.5 ||
          Math.hypot(...normal) > 1.5
        )
          problem(400, "Selecciona un lugar valido del planeta.");
        const length = Math.hypot(...normal),
          norm = normal.map((n) => n / length),
          newId = randomUUID(),
          payload = { ...creation, planetId: id };
        await transaction(async (db) => {
          const fresh = await owner(db, id, true),
            perm = await capabilities(db, id, actor, fresh);
          if (!fresh || (!postId && !perm.publish))
            problem(403, "Ya no tienes permiso para publicar.");
          if (mediaId) {
            const used = await db.query(
              "UPDATE planet_media_uploads SET consumed_at=$1 WHERE id=$2 AND client_id=$3 AND consumed_at IS NULL AND created_at>$4",
              [stamp(), mediaId, actor, new Date(now() - 30 * 60 * 1000).toISOString()],
            );
            if (!used.rowCount) problem(400, "La imagen vencio o ya fue usada. Vuelve a seleccionarla.");
          }
          await db.query(
            "INSERT INTO creative_posts(id,author_id,slot,x,y,payload,status,created_at) VALUES($1,$2,$3,2000000000,2000000000,$4,'pendiente',$5)",
            [
              newId,
              actor,
              -randomInt(1, 2147483647),
              JSON.stringify(payload),
              stamp(),
            ],
          );
          await db.query(
            "INSERT INTO planet_posts(post_id,planet_id,parent_id,normal) VALUES($1,$2,$3,$4)",
            [newId, id, postId || null, JSON.stringify(norm)],
          );
          if (!postId)
            await db.query(
              "INSERT INTO planet_post_formats(post_id,kind,expires_at) VALUES($1,$2,$3)",
              [
                newId,
                postKind,
                postKind === "story"
                  ? new Date(now() + 24 * 60 * 60 * 1000).toISOString()
                  : null,
              ],
            );
          await moderation.enqueue(newId, creation, true, db);
        });
        return sendJson(res, 201, {
          id: newId,
          status: "pendiente",
          moderation: localChecks(creation).length ? "exception" : "automatic",
        });
      }
      problem(404, "Accion no disponible.");
    } catch (e) {
      if (e.status) return sendJson(res, e.status, { error: e.message });
      if (e.code === "23505" || /unique constraint/i.test(e.message))
        return sendJson(res, 409, {
          error:
            "La solicitud ya fue procesada o el planeta ya fue elegido. Actualiza y revisa.",
        });
      if (/Escribe|Selecciona|creaci[oó]n|mensaje|t[ií]tulo/.test(e.message))
        return sendJson(res, 400, { error: e.message });
      console.error("Comunidad de planetas:", e);
      return sendJson(res, 500, {
        error: "No pudimos completar la operacion del planeta.",
      });
    } finally {
      if (req.method === "POST") availabilityCache.invalidate();
    }
  }
  async function handleAdmin(req, res, url, auth) {
    res.setHeader?.("Cache-Control", "no-store");
    if (!auth?.staff)
      return sendJson(res, 401, { error: "Inicia sesion en Admin." });
    if (auth.staff.role !== "admin")
      return sendJson(res, 403, {
        error: "Solo un administrador puede trasladar planetas.",
      });
    try {
      const parts = url.pathname
        .slice("/api/admin/planets/".length)
        .split("/")
        .map(decodeURIComponent);
      const from = planetId(parts[0]);
      if (req.method === "GET" && parts.length === 1) {
        const own = await owner(pool, from);
        if (!own) problem(404, "El planeta de origen no tiene propietario.");
        const to = planetId(url.searchParams.get("destination"));
        if (from === to) problem(400, "Elige un destino diferente al origen.");
        const target = await owner(pool, to);
        const counts = (
          await pool.query(
            "SELECT (SELECT COUNT(*) FROM planet_posts WHERE planet_id=$1) AS posts,(SELECT COUNT(*) FROM planet_objects WHERE planet_id=$1) AS objects",
            [from],
          )
        ).rows[0];
        return sendJson(res, 200, {
          from: {
            planetId: from,
            name: planetName(from),
            ownerAlias: own.alias,
            ownerId: Number(own.client_id),
            posts: Number(counts.posts),
            objects: Number(counts.objects),
          },
          to: {
            planetId: to,
            name: planetName(to),
            claimed: !!target,
            ownerAlias: target?.alias || "",
          },
        });
      }
      if (
        req.method !== "POST" ||
        parts.length !== 2 ||
        parts[1] !== "relocate"
      )
        problem(404, "Accion no disponible.");
      const body = await parseJsonBody(req);
      if (
        !body ||
        body.confirmed !== true ||
        !Number.isSafeInteger(body.expectedOwnerId) ||
        body.expectedOwnerId <= 0 ||
        typeof body.expectedAlias !== "string" ||
        body.expectedAlias.length > 24
      )
        problem(400, "Comprueba y confirma el propietario antes del traslado.");
      const to = planetId(body.toPlanetId);
      if (from === to) problem(400, "Elige un destino diferente al origen.");
      const result = await transaction(async (db) => {
        const own = await owner(db, from, true);
        if (
          own &&
          (Number(own.client_id) !== body.expectedOwnerId ||
            own.alias !== body.expectedAlias)
        )
          problem(
            409,
            "El propietario ha cambiado. Comprueba el traslado de nuevo.",
          );
        if (!own) {
          const target = await owner(db, to);
          if (
            Number(target?.client_id) !== body.expectedOwnerId ||
            target?.alias !== body.expectedAlias
          )
            problem(
              409,
              "El propietario ha cambiado. Comprueba el traslado de nuevo.",
            );
        }
        return relocatePlanet({
          db,
          actor: body.expectedOwnerId,
          from,
          to,
          postgres: !!pool.connect,
          stamp,
          directory,
          problem,
          operator: {
            id: String(auth.staff.id),
            username: auth.staff.username,
          },
        });
      });
      directory.invalidate();
      availabilityCache.invalidate();
      return sendJson(res, 200, result);
    } catch (e) {
      if (e.status) return sendJson(res, e.status, { error: e.message });
      if (e.code === "23505" || /unique constraint/i.test(e.message))
        return sendJson(res, 409, {
          error: "El destino ya fue elegido. Comprueba el traslado de nuevo.",
        });
      console.error("Traslado administrativo de planeta:", e);
      return sendJson(res, 500, {
        error:
          "No se pudo completar el traslado. No se aplicaron cambios parciales.",
      });
    }
  }
  return {
    init,
    handle,
    handleAdmin,
    state,
    dashboard,
    close: () => {
      travel.close();
      presence.close();
    },
  };
}
module.exports = { createPlanetCommunity, planetId, vitality, CARE, REACTIONS };
