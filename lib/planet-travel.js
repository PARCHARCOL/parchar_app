/* Copyright (c) JOSIDIA. Parchar source attribution. */
const { createCreativeReadCache } = require("./creative-read-cache");
const { MAX_TRAVEL_MS } = require("./planet-travel-rules");
const BASE = "/api/planets/travels";
const MAX_TRAVELS = 128;
function fail(status, message) {
  const e = new Error(message);
  e.status = status;
  throw e;
}
function sector(value) {
  const n = Number(value);
  if (
    value == null ||
    value === "" ||
    !Number.isSafeInteger(n) ||
    Math.abs(n) > 1000000000
  )
    fail(400, "Selecciona una zona valida del universo.");
  return n;
}
function expose(row) {
  return {
    id: row.id,
    fromId: row.from_id,
    toId: row.to_id,
    startedAt: Number(row.started_ms),
    endsAt: Number(row.ends_ms),
  };
}
function createPlanetTravel({
  pool,
  sendJson,
  parseJsonBody,
  requireClientAuth,
  validatePlanetId,
  now = Date.now,
}) {
  const cache = createCreativeReadCache({
    ttl: 1000,
    maxEntries: 32,
    maxBytes: 512 * 1024,
    now,
  });
  let timer;
  const sweep = async () => {
    try {
      await pool.query("DELETE FROM planet_travels WHERE ends_ms<$1", [
        now() - 60000,
      ]);
    } catch (e) {
      console.error("Limpieza de viajes:", e.message);
    }
  };
  async function init() {
    await pool.query(
      "CREATE TABLE IF NOT EXISTS planet_travels (client_id INTEGER PRIMARY KEY,id TEXT UNIQUE NOT NULL,from_id TEXT NOT NULL,to_id TEXT NOT NULL,from_x INTEGER NOT NULL,from_z INTEGER NOT NULL,to_x INTEGER NOT NULL,to_z INTEGER NOT NULL,started_ms BIGINT NOT NULL,ends_ms BIGINT NOT NULL)",
    );
    await pool.query(
      "CREATE INDEX IF NOT EXISTS planet_travels_active ON planet_travels(ends_ms)",
    );
    await sweep();
    timer = setInterval(sweep, 60000);
    timer.unref?.();
  }
  async function handle(req, res, url) {
    res.setHeader?.("Cache-Control", "no-store");
    try {
      const tail = url.pathname.slice(BASE.length);
      if (req.method === "GET" && !tail) {
        const x = sector(url.searchParams.get("sx")),
          z = sector(url.searchParams.get("sz"));
        const result = await cache.read(`${x}:${z}`, async () => {
          // Filter by the current interpolated sector, not just the two endpoints.
          const p = "(($1-started_ms)*1.0/NULLIF(ends_ms-started_ms,0))";
          const eased = `(${p}*${p}*${p}*(10+${p}*(-15+${p}*6)))`;
          const px = `(from_x+(to_x-from_x)*${eased})`;
          const pz = `(from_z+(to_z-from_z)*${eased})`;
          const rows = (
            await pool.query(
              `SELECT id,from_id,to_id,started_ms,ends_ms FROM planet_travels WHERE started_ms<=$1 AND ends_ms>$1 AND ABS(${px}-$2)<=2 AND ABS(${pz}-$3)<=2 ORDER BY ABS(${px}-$2)+ABS(${pz}-$3),id LIMIT ${MAX_TRAVELS + 1}`,
              [now(), x, z],
            )
          ).rows;
          return {
            items: rows.slice(0, MAX_TRAVELS).map(expose),
            more: rows.length > MAX_TRAVELS,
          };
        });
        return sendJson(res, 200, { ...result, serverNow: now() });
      }
      if (req.method !== "POST") fail(404, "Viaje no disponible.");
      const auth = await requireClientAuth(req, res);
      if (!auth) return;
      const actor = Number(auth.client.id);
      if (/^\/[a-f0-9-]{36}\/end$/.test(tail)) {
        await pool.query(
          "UPDATE planet_travels SET ends_ms=$1 WHERE id=$2 AND client_id=$3 AND ends_ms>$1",
          [now(), tail.split("/")[1], actor],
        );
        cache.invalidate();
        return sendJson(res, 200, { ok: true });
      }
      if (tail) fail(404, "Viaje no disponible.");
      const body = await parseJsonBody(req);
      if (
        !body ||
        Array.isArray(body) ||
        Buffer.byteLength(JSON.stringify(body)) > 1500 ||
        typeof body.id !== "string" ||
        !/^[a-f0-9-]{36}$/.test(body.id)
      )
        fail(400, "Selecciona un viaje valido.");
      const from = validatePlanetId(body.fromId),
        to = validatePlanetId(body.toId);
      if (
        from === to ||
        !Number.isInteger(body.duration) ||
        body.duration < 300 ||
        body.duration > MAX_TRAVEL_MS
      )
        fail(400, "Selecciona dos planetas diferentes para viajar.");
      const previous = (
        await pool.query("SELECT * FROM planet_travels WHERE client_id=$1", [
          actor,
        ])
      ).rows[0];
      if (previous?.id === body.id)
        return sendJson(res, 200, { ...expose(previous), serverNow: now() });
      const [fx, fz] = from.split(":").map(Number),
        [tx, tz] = to.split(":").map(Number),
        time = now();
      const result = await pool.query(
        "INSERT INTO planet_travels(client_id,id,from_id,to_id,from_x,from_z,to_x,to_z,started_ms,ends_ms) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT(client_id) DO UPDATE SET id=$2,from_id=$3,to_id=$4,from_x=$5,from_z=$6,to_x=$7,to_z=$8,started_ms=$9,ends_ms=$10 WHERE planet_travels.started_ms<=$11 AND planet_travels.ends_ms<=$9",
        [
          actor,
          body.id,
          from,
          to,
          Math.floor(fx / 3),
          fz,
          Math.floor(tx / 3),
          tz,
          time,
          time + body.duration,
          time - 8000,
        ],
      );
      if (!result.rowCount)
        fail(429, "Espera un momento antes de compartir otro viaje.");
      cache.invalidate();
      return sendJson(res, 201, {
        id: body.id,
        fromId: from,
        toId: to,
        startedAt: time,
        endsAt: time + body.duration,
        serverNow: time,
      });
    } catch (e) {
      if (e.status) return sendJson(res, e.status, { error: e.message });
      if (e.code === "23505" || /unique constraint/i.test(e.message))
        return sendJson(res, 409, { error: "Este viaje ya fue registrado." });
      console.error("Viajes del universo:", e.message);
      return sendJson(res, 500, { error: "No pudimos compartir el viaje." });
    }
  }
  return {
    init,
    handle,
    close: () => {
      clearInterval(timer);
      cache.invalidate();
    },
  };
}
module.exports = { createPlanetTravel, MAX_TRAVELS };
