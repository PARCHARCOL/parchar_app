const { canonicalPlanetId, planetName } = require("./planet-identity");
const { createCreativeReadCache } = require("./creative-read-cache");

function normalize(value) {
  return value
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}
function terms(id, alias) {
  const name = normalize(planetName(id)),
    owner = normalize(alias);
  const keys = new Set();
  for (const phrase of [name, owner]) {
    const words = phrase.split(" ");
    for (let i = 0; i < words.length; i++) {
      keys.add(words[i]);
      keys.add(words.slice(i).join(" "));
    }
  }
  return [...keys].filter((term) => term.length >= 2);
}

function createPlanetDirectory({ pool, now = Date.now }) {
  const cache = createCreativeReadCache({
    ttl: 5000,
    maxEntries: 64,
    maxBytes: 256 * 1024,
    now,
  });
  async function register(db, rows) {
    const values = [],
      placeholders = [];
    for (const row of rows) {
      if (!canonicalPlanetId(row.planet_id)) continue;
      for (const term of terms(row.planet_id, row.alias)) {
        const n = values.length;
        values.push(term, row.planet_id);
        placeholders.push(`($${n + 1},$${n + 2})`);
      }
    }
    if (values.length)
      await db.query(
        `INSERT INTO planet_search_terms(term,planet_id) VALUES ${placeholders.join(",")} ON CONFLICT(term,planet_id) DO NOTHING`,
        values,
      );
  }
  async function init() {
    // Both databases use byte ordering so accent-free prefix ranges use the index.
    const collation = pool.connect ? ' COLLATE "C"' : " COLLATE BINARY";
    await pool.query(
      `CREATE TABLE IF NOT EXISTS planet_search_terms (term TEXT${collation} NOT NULL,planet_id TEXT NOT NULL,PRIMARY KEY(term,planet_id))`,
    );
    await pool.query(
      "CREATE INDEX IF NOT EXISTS planet_search_world ON planet_search_terms(planet_id)",
    );
    // Existing owners are indexed once, in small batches; names and ownership stay unchanged.
    let cursor = "";
    for (;;) {
      const { rows } = await pool.query(
        "SELECT o.planet_id,o.alias FROM planet_owners o WHERE o.planet_id > $1 AND NOT EXISTS (SELECT 1 FROM planet_search_terms s WHERE s.planet_id=o.planet_id) ORDER BY o.planet_id LIMIT 200",
        [cursor],
      );
      if (!rows.length) break;
      await register(pool, rows);
      cursor = rows.at(-1).planet_id;
    }
  }
  async function search(raw) {
    if (typeof raw !== "string" || raw.length > 80) return invalid();
    raw = raw.trim();
    const id = canonicalPlanetId(raw),
      query = normalize(raw);
    if (!id && query.length < 2) return invalid();
    return cache.read(id ? `id:${id}` : `name:${query}`, async () => {
      if (id) {
        const own = (
          await pool.query(
            "SELECT alias FROM planet_owners WHERE planet_id=$1",
            [id],
          )
        ).rows[0];
        return {
          items: [
            {
              planetId: id,
              name: planetName(id),
              ownerAlias: own?.alias || "",
              claimed: !!own,
            },
          ],
          more: false,
        };
      }
      const chars = Array.from(query),
        last = chars.pop();
      const upper =
        chars.join("") + String.fromCodePoint(last.codePointAt(0) + 1);
      const { rows } = await pool.query(
        "SELECT DISTINCT o.planet_id,o.alias FROM planet_search_terms s JOIN planet_owners o ON o.planet_id=s.planet_id WHERE s.term >= $1 AND s.term < $2 ORDER BY o.planet_id LIMIT 21",
        [query, upper],
      );
      return {
        items: rows.slice(0, 20).map((row) => ({
          planetId: row.planet_id,
          name: planetName(row.planet_id),
          ownerAlias: row.alias,
          claimed: true,
        })),
        more: rows.length > 20,
      };
    });
  }
  function invalid() {
    const e = new Error(
      "Escribe al menos 2 letras del nombre o un codigo de planeta valido.",
    );
    e.status = 400;
    throw e;
  }
  return { init, register, search, invalidate: () => cache.invalidate() };
}
module.exports = { createPlanetDirectory };
