/* Copyright (c) JOSIDIA. Parchar source attribution. */
const { randomUUID } = require("node:crypto");
const uuid = (value) =>
  typeof value === "string" &&
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(value);
function createPlanetDialogue({
  pool,
  transaction,
  owner,
  capabilities,
  problem,
  stamp,
  now,
  moderation,
  presenceIdForClient = async () => null,
}) {
  async function init() {
    for (const sql of [
      "CREATE TABLE IF NOT EXISTS planet_dialogues (id TEXT PRIMARY KEY,planet_id TEXT NOT NULL,visitor_id INTEGER NOT NULL,created_at TEXT NOT NULL,last_at TEXT NOT NULL,UNIQUE(planet_id,visitor_id))",
      "CREATE INDEX IF NOT EXISTS planet_dialogues_inbox ON planet_dialogues(planet_id,last_at)",
      "CREATE TABLE IF NOT EXISTS planet_dialogue_messages (id TEXT PRIMARY KEY,thread_id TEXT NOT NULL,sender_id INTEGER NOT NULL,text TEXT NOT NULL,created_at TEXT NOT NULL)",
      "CREATE INDEX IF NOT EXISTS planet_dialogue_history ON planet_dialogue_messages(thread_id,created_at,id)",
      "CREATE TABLE IF NOT EXISTS planet_dialogue_limits (client_id INTEGER PRIMARY KEY,window_at TEXT NOT NULL,attempts INTEGER NOT NULL,next_at TEXT NOT NULL)",
    ])
      await pool.query(sql);
  }
  async function access(db, id, actor, threadId, writing = false) {
    if (!actor) problem(401, "Inicia sesion para conversar.");
    const own = await owner(db, id, writing);
    if (!own) problem(409, "Este planeta aun no tiene propietario.");
    const isOwner = Number(own.client_id) === actor;
    if (
      writing &&
      (
        await db.query(
          "SELECT author_id FROM creative_blocks WHERE author_id=$1",
          [actor],
        )
      ).rows.length
    )
      problem(403, "Esta cuenta no puede enviar mensajes.");
    let thread;
    if (isOwner && threadId) {
      if (!uuid(threadId)) problem(400, "Conversacion invalida.");
      thread = (
        await db.query(
          "SELECT * FROM planet_dialogues WHERE id=$1 AND planet_id=$2",
          [threadId, id],
        )
      ).rows[0];
      if (!thread) problem(404, "Conversacion no disponible.");
      if (
        writing &&
        (await capabilities(db, id, Number(thread.visitor_id), own)).request !==
          "approved"
      )
        problem(403, "El visitante ya no tiene autorizacion.");
    } else if (!isOwner) {
      const caps = await capabilities(db, id, actor, own);
      if (caps.request !== "approved")
        problem(
          403,
          "Solicita autorizacion al propietario antes de conversar.",
        );
      thread = (
        await db.query(
          "SELECT * FROM planet_dialogues WHERE planet_id=$1 AND visitor_id=$2",
          [id, actor],
        )
      ).rows[0];
      if (threadId && thread?.id !== threadId)
        problem(404, "Conversacion no disponible.");
    }
    return { own, isOwner, thread };
  }
  function cursor(value) {
    if (!value) return null;
    if (String(value).length > 120)
      problem(400, "Pagina de conversacion invalida.");
    const parts = String(value).split("|");
    if (
      parts.length !== 2 ||
      !Number.isFinite(Date.parse(parts[0])) ||
      !uuid(parts[1])
    )
      problem(400, "Pagina de conversacion invalida.");
    return parts;
  }
  async function get(id, actor, threadId, options = {}) {
    const { isOwner, thread, own } = await access(pool, id, actor, threadId);
    const contacts = cursor(options.contactsBefore),
      older = cursor(options.before);
    const threads = isOwner
      ? (
          await pool.query(
            "SELECT d.id,d.last_at,COALESCE(a.alias,'Visitante') AS alias FROM planet_dialogues d LEFT JOIN planet_access a ON a.planet_id=d.planet_id AND a.visitor_id=d.visitor_id WHERE d.planet_id=$1" +
              (contacts
                ? " AND (d.last_at<$2 OR (d.last_at=$2 AND d.id<$3))"
                : "") +
              " ORDER BY d.last_at DESC,d.id DESC LIMIT 31",
            contacts ? [id, ...contacts] : [id],
          )
        ).rows
      : [];
    const rows = thread
      ? (
          await pool.query(
            "SELECT id,sender_id,text,created_at FROM planet_dialogue_messages WHERE thread_id=$1" +
              (older
                ? " AND (created_at<$2 OR (created_at=$2 AND id<$3))"
                : "") +
              " ORDER BY created_at DESC,id DESC LIMIT 31",
            older ? [thread.id, ...older] : [thread.id],
          )
        ).rows
      : [];
    const messages = rows
      .slice(0, 30)
      .reverse()
      .map((m) => ({
        id: m.id,
        text: m.text,
        createdAt: m.created_at,
        mine: Number(m.sender_id) === actor,
      }));
    const peerClientId = thread
        ? Number(isOwner ? thread.visitor_id : own.client_id)
        : 0,
      counterpartPresenceId = peerClientId
        ? await presenceIdForClient(id, peerClientId)
        : null;
    return {
      owner: isOwner,
      threads: threads.slice(0, 30),
      nextContacts:
        threads.length > 30 ? threads[29].last_at + "|" + threads[29].id : null,
      threadId: thread?.id || null,
      counterpartPresenceId,
      items: messages,
      nextBefore:
        rows.length > 30 ? rows[29].created_at + "|" + rows[29].id : null,
    };
  }
  async function send(id, actor, body) {
    const text = typeof body.text === "string" ? body.text.trim() : "";
    if (!text || text.length > 800 || !uuid(body.requestId))
      problem(400, "Escribe un mensaje de hasta 800 caracteres.");
    const scope = await access(pool, id, actor, body.threadId, true);
    if (scope.isOwner && !scope.thread) problem(400, "Elige una conversacion.");
    const existing = (
      await pool.query(
        "SELECT m.id,m.thread_id,m.sender_id,m.text,d.planet_id,d.visitor_id FROM planet_dialogue_messages m JOIN planet_dialogues d ON d.id=m.thread_id WHERE m.id=$1",
        [body.requestId],
      )
    ).rows[0];
    if (existing) {
      if (
        Number(existing.sender_id) !== actor ||
        existing.planet_id !== id ||
        existing.text !== text ||
        (scope.thread && existing.thread_id !== scope.thread.id)
      )
        problem(409, "Este identificador de envio ya fue utilizado.");
      return { ok: true, threadId: existing.thread_id, replayed: true };
    }
    if (body.processingConsent !== true)
      problem(400, "Autoriza la revision automatica antes de enviar.");
    const date = stamp(),
      cutoff = new Date(now() - 60000).toISOString(),
      next = new Date(now() + 2000).toISOString();
    // Reserve the rate-limit slot atomically before calling the external filter.
    const rate = await pool.query(
      "INSERT INTO planet_dialogue_limits(client_id,window_at,attempts,next_at) VALUES($1,$2,1,$3) ON CONFLICT(client_id) DO UPDATE SET window_at=CASE WHEN planet_dialogue_limits.window_at<=$4 THEN $2 ELSE planet_dialogue_limits.window_at END,attempts=CASE WHEN planet_dialogue_limits.window_at<=$4 THEN 1 ELSE planet_dialogue_limits.attempts+1 END,next_at=$3 WHERE planet_dialogue_limits.next_at<=$2 AND (planet_dialogue_limits.window_at<=$4 OR planet_dialogue_limits.attempts<12)",
      [actor, date, next, cutoff],
    );
    if (!rate.rowCount)
      problem(429, "Espera un momento antes de enviar otro mensaje.");
    if (!moderation?.checkText)
      problem(
        503,
        "La revision automatica no esta disponible. Conserva tu borrador e intenta de nuevo.",
      );
    await moderation.checkText(text, true);
    return transaction(async (db) => {
      const current = await access(db, id, actor, body.threadId, true);
      if (!current.thread) {
        const threadId = randomUUID();
        await db.query(
          "INSERT INTO planet_dialogues(id,planet_id,visitor_id,created_at,last_at) VALUES($1,$2,$3,$4,$4) ON CONFLICT(planet_id,visitor_id) DO NOTHING",
          [threadId, id, actor, date],
        );
        current.thread = (
          await db.query(
            "SELECT * FROM planet_dialogues WHERE planet_id=$1 AND visitor_id=$2",
            [id, actor],
          )
        ).rows[0];
      }
      const inserted = await db.query(
        "INSERT INTO planet_dialogue_messages(id,thread_id,sender_id,text,created_at) VALUES($1,$2,$3,$4,$5) ON CONFLICT(id) DO NOTHING",
        [body.requestId, current.thread.id, actor, text, stamp()],
      );
      if (inserted.rowCount)
        await db.query("UPDATE planet_dialogues SET last_at=$1 WHERE id=$2", [
          stamp(),
          current.thread.id,
        ]);
      return {
        ok: true,
        threadId: current.thread.id,
        replayed: !inserted.rowCount,
      };
    });
  }
  return { init, get, send };
}
module.exports = { createPlanetDialogue };
