/* Copyright (c) JOSIDIA. Parchar source attribution. */
const { randomUUID } = require("node:crypto");

const PRESENCE_TTL_MS = 12000;
const MAX_VISIBLE_PEERS = 24;

function fail(status, message) {
  const error = new Error(message);
  error.status = status;
  throw error;
}

function vector(value, name) {
  if (
    !Array.isArray(value) ||
    value.length !== 3 ||
    value.some((part) => !Number.isFinite(part) || Math.abs(part) > 1.001)
  )
    fail(400, `La posicion del avatar no es valida (${name}).`);
  const length = Math.hypot(...value);
  if (length < 0.8 || length > 1.2)
    fail(400, `La posicion del avatar no es valida (${name}).`);
  return value.map((part) => part / length);
}

function hashColor(id) {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) | 0;
  return ((hash >>> 0) % 6) + 1;
}

function createPlanetPresence({ pool, now = Date.now }) {
  let timer;

  async function init() {
    await pool.query(
      "CREATE TABLE IF NOT EXISTS planet_presence (client_id INTEGER PRIMARY KEY,presence_id TEXT UNIQUE NOT NULL,planet_id TEXT NOT NULL,normal TEXT NOT NULL,heading TEXT NOT NULL,updated_ms BIGINT NOT NULL)",
    );
    await pool.query(
      "CREATE INDEX IF NOT EXISTS planet_presence_world_active ON planet_presence(planet_id,updated_ms)",
    );
    timer = setInterval(() => {
      pool
        .query("DELETE FROM planet_presence WHERE updated_ms<$1", [
          now() - PRESENCE_TTL_MS * 2,
        ])
        .catch((error) => console.error("Limpieza de presencia planetaria:", error.message));
    }, 30000);
    timer.unref?.();
  }

  async function update(id, actor, body) {
    if (!Number.isSafeInteger(actor) || actor <= 0)
      fail(401, "Inicia sesion para aparecer en el planeta.");
    if (!body || Array.isArray(body) || body.mode !== "walk") {
      await leave(actor);
      return { selfId: null, items: [] };
    }
    if (Object.keys(body).some((key) => !["mode", "normal", "heading"].includes(key)))
      fail(400, "Actualizacion de presencia invalida.");
    const normal = vector(body.normal, "normal"),
      rawHeading = vector(body.heading, "orientacion"),
      dot = rawHeading.reduce((sum, value, i) => sum + value * normal[i], 0),
      heading = rawHeading.map((value, i) => value - normal[i] * dot),
      headingLength = Math.hypot(...heading);
    if (headingLength < 0.25)
      fail(400, "La orientacion del avatar no es valida.");
    const timestamp = now();
    await pool.query(
      "INSERT INTO planet_presence(client_id,presence_id,planet_id,normal,heading,updated_ms) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(client_id) DO UPDATE SET planet_id=$3,normal=$4,heading=$5,updated_ms=$6",
      [
        actor,
        randomUUID(),
        id,
        JSON.stringify(normal),
        JSON.stringify(heading.map((value) => value / headingLength)),
        timestamp,
      ],
    );
    const self = (
        await pool.query(
          "SELECT presence_id FROM planet_presence WHERE client_id=$1 AND planet_id=$2",
          [actor, id],
        )
      ).rows[0],
      peers = (
        await pool.query(
        "SELECT p.presence_id,p.normal,p.heading,CASE WHEN o.client_id=p.client_id THEN o.alias WHEN a.status='approved' THEN a.alias ELSE 'Visitante' END AS alias,CASE WHEN o.client_id=p.client_id THEN 'owner' ELSE 'visitor' END AS role,COALESCE(ap.avatar,'man') AS avatar FROM planet_presence p LEFT JOIN planet_owners o ON o.planet_id=p.planet_id LEFT JOIN planet_access a ON a.planet_id=p.planet_id AND a.visitor_id=p.client_id LEFT JOIN planet_avatar_preferences ap ON ap.client_id=p.client_id WHERE p.planet_id=$1 AND p.client_id<>$2 AND p.updated_ms>$3 ORDER BY p.updated_ms DESC,p.presence_id LIMIT $4",
          [id, actor, timestamp - PRESENCE_TTL_MS, MAX_VISIBLE_PEERS + 1],
        )
      ).rows;
    return {
      selfId: self?.presence_id || null,
      items: peers.slice(0, MAX_VISIBLE_PEERS).map((peer) => ({
        id: peer.presence_id,
        alias: peer.alias || "Visitante",
        role: peer.role,
        color: hashColor(peer.presence_id),
        avatar: ["man", "woman", "classic"].includes(peer.avatar)
          ? peer.avatar
          : "man",
        normal: JSON.parse(peer.normal),
        heading: JSON.parse(peer.heading),
      })),
      more: peers.length > MAX_VISIBLE_PEERS,
    };
  }

  async function leave(actor) {
    if (Number.isSafeInteger(actor) && actor > 0)
      await pool.query("DELETE FROM planet_presence WHERE client_id=$1", [actor]);
  }

  async function peerId(id, actor) {
    if (!Number.isSafeInteger(Number(actor)) || Number(actor) <= 0) return null;
    const row = (
      await pool.query(
        "SELECT presence_id FROM planet_presence WHERE client_id=$1 AND planet_id=$2 AND updated_ms>$3",
        [Number(actor), id, now() - PRESENCE_TTL_MS],
      )
    ).rows[0];
    return row?.presence_id || null;
  }

  return { init, update, leave, peerId, close: () => clearInterval(timer) };
}

module.exports = { createPlanetPresence, PRESENCE_TTL_MS, MAX_VISIBLE_PEERS };
