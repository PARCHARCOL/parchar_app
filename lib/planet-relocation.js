/* Copyright (c) JOSIDIA. Parchar source attribution. */
const { randomUUID } = require("node:crypto");

const WORLD_TABLES = [
  "planet_access",
  "planet_posts",
  "planet_work_sites",
  "planet_objects",
  "planet_favors",
  "planet_dialogues",
];

async function relocatePlanet({
  db,
  actor,
  from,
  to,
  postgres,
  stamp,
  directory,
  problem,
  operator,
}) {
  const lock = postgres ? " FOR UPDATE" : "";
  const own = (
    await db.query("SELECT * FROM planet_owners WHERE client_id=$1" + lock, [
      actor,
    ])
  ).rows[0];
  if (own?.planet_id === to) {
    const previous = (
      await db.query(
        "SELECT id FROM planet_moves WHERE client_id=$1 AND from_id=$2 AND to_id=$3 LIMIT 1",
        [actor, from, to],
      )
    ).rows[0];
    if (previous) return { ok: true, planetId: to, replayed: true };
  }
  if (!own || own.planet_id !== from)
    problem(409, "Tu planeta ha cambiado. Actualiza antes de trasladarte.");
  const occupied = (
    await db.query("SELECT client_id FROM planet_owners WHERE planet_id=$1", [
      to,
    ])
  ).rows[0];
  if (occupied)
    problem(409, "Este planeta ya tiene propietario. Elige otro disponible.");
  for (const table of WORLD_TABLES) {
    if (
      (
        await db.query(`SELECT 1 FROM ${table} WHERE planet_id=$1 LIMIT 1`, [
          to,
        ])
      ).rows.length
    )
      problem(
        409,
        "Este planeta conserva datos anteriores y no admite un traslado.",
      );
  }

  // Keep post/thread ids: reactions, moderation, dialogue history and favor chains stay intact.
  const payload = postgres
    ? "jsonb_set(payload::jsonb,'{planetId}',to_jsonb($1::text))::text"
    : "json_set(payload,'$.planetId',$1)";
  await db.query(
    `UPDATE creative_posts SET payload=${payload} WHERE id IN (SELECT post_id FROM planet_posts WHERE planet_id=$2)`,
    [to, from],
  );
  for (const table of WORLD_TABLES)
    await db.query(`UPDATE ${table} SET planet_id=$1 WHERE planet_id=$2`, [
      to,
      from,
    ]);
  await db.query(
    "UPDATE planet_owners SET planet_id=$1 WHERE client_id=$2 AND planet_id=$3",
    [to, actor, from],
  );
  await db.query("DELETE FROM planet_search_terms WHERE planet_id IN ($1,$2)", [
    from,
    to,
  ]);
  await db.query(
    "DELETE FROM planet_search_versions WHERE planet_id IN ($1,$2)",
    [from, to],
  );
  await directory.register(db, [{ planet_id: to, alias: own.alias }]);
  const moveId = randomUUID();
  await db.query(
    "INSERT INTO planet_moves(id,client_id,from_id,to_id,created_at) VALUES($1,$2,$3,$4,$5)",
    [moveId, actor, from, to, stamp()],
  );
  if (operator)
    await db.query(
      "INSERT INTO planet_move_operators(move_id,staff_id,staff_username) VALUES($1,$2,$3)",
      [moveId, operator.id, operator.username],
    );
  return { ok: true, planetId: to };
}

module.exports = { relocatePlanet };
