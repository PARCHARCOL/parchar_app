/* Copyright (c) JOSIDIA. Parchar source attribution. */
const { createHash, randomUUID } = require("node:crypto");
const sharp = require("sharp");
const CATEGORIES = [
  "harassment",
  "harassment/threatening",
  "hate",
  "hate/threatening",
  "illicit",
  "illicit/violent",
  "self-harm",
  "self-harm/intent",
  "self-harm/instructions",
  "sexual",
  "sexual/minors",
  "violence",
  "violence/graphic",
];
const normalize = (text) =>
  String(text || "")
    .normalize("NFKD")
    .replace(
      /[\u0300-\u036f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g,
      "",
    )
    .toLowerCase();
function localChecks(creation) {
  const text = normalize(
      `${creation.alias} ${creation.title || ""} ${creation.text}`,
    ),
    reasons = [];
  if (
    /https?:|www\.|(?:[a-z0-9-]+\.)+(?:com|co|net|org|io|app|xyz)\b/i.test(text)
  )
    reasons.push("Enlace o promoción externa");
  if (/[\w.+-]+\s*@\s*[\w.-]+\s*\.[a-z]{2,}/i.test(text))
    reasons.push("Posible correo personal");
  if (/(?:\+?\d[\s().-]*){7,}/.test(text))
    reasons.push("Posible teléfono, identificación o cuenta");
  if (
    /\b(?:calle|carrera|avenida|transversal|diagonal|cra|cl)\s*\d+[^\n]{0,30}(?:#|numero|nro)/.test(
      text,
    )
  )
    reasons.push("Posible dirección particular");
  if (/(.)\1{9,}/u.test(text) || /(.{5,})\1{3,}/u.test(text))
    reasons.push("Texto repetitivo o spam");
  if (
    /\b(?:te voy a matar|voy a matarte|maten a|hay que matar a|violarte|te voy a violar)\b/.test(
      text,
    )
  )
    reasons.push("Amenaza o violencia dirigida");
  if (
    /\b(?:idiota|imbecil|maricon|puto|puta|malparido|hijueputa|gonorrea)\b/.test(
      text,
    )
  )
    reasons.push("Lenguaje que requiere contexto humano");
  if (
    /\b(?:menor|nino|nina|infantil|bebe)\b/.test(text) &&
    /\b(?:sexual|porno|desnud[oa]|sexo|violar)\b/.test(text)
  )
    reasons.push(
      "Protección de menores: revisión humana restringida, sin envío externo",
    );
  return [...new Set(reasons)];
}
function fingerprint(creation) {
  return createHash("sha256")
    .update(
      JSON.stringify({
        text: normalize(creation.text).replace(/\s+/g, " ").trim(),
        title: creation.title,
        mediaUrl: creation.mediaUrl || "",
        parentId: creation.parentId,
        background: creation.background,
        strokes: creation.strokes,
      }),
    )
    .digest("hex");
}
async function rasterize(creation) {
  const paths = creation.strokes
    .map((s) => {
      const points = s.points
        .map(([x, y]) => `${(x * 800).toFixed(2)},${(y * 600).toFixed(2)}`)
        .join(" ");
      if (s.points.length === 1)
        return `<circle cx="${s.points[0][0] * 800}" cy="${s.points[0][1] * 600}" r="${s.width / 2}" fill="${s.color}"/>`;
      return `<polyline points="${points}" fill="none" stroke="${s.color}" stroke-width="${s.width}" stroke-linecap="round" stroke-linejoin="round"/>`;
    })
    .join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="800" height="600" fill="${creation.background}"/>${paths}</svg>`;
  return sharp(Buffer.from(svg), { limitInputPixels: 800 * 600 })
    .resize(512, 384)
    .png()
    .toBuffer();
}
function classifyResponse(data, threshold = 0.2, index = 0) {
  const result = data?.results?.[index];
  if (
    typeof data?.model !== "string" ||
    typeof result?.flagged !== "boolean" ||
    !CATEGORIES.every(
      (key) =>
        typeof result.categories?.[key] === "boolean" &&
        Number.isFinite(result.category_scores?.[key]) &&
        result.category_scores[key] >= 0 &&
        result.category_scores[key] <= 1,
    )
  )
    throw new Error("invalid_response");
  const reasons = CATEGORIES.filter(
    (key) => result.categories[key] || result.category_scores[key] >= threshold,
  );
  const severe = [
    "sexual/minors",
    "hate/threatening",
    "harassment/threatening",
    "violence/graphic",
    "illicit/violent",
  ].some((key) => result.categories[key] && result.category_scores[key] >= 0.9);
  return {
    status: severe
      ? "retirado"
      : result.flagged || reasons.length
        ? "pendiente"
        : "activo",
    reasons,
    model: data.model,
    scores: result.category_scores,
  };
}
function createCreativeModeration({
  pool,
  fetchImpl = fetch,
  env = process.env,
  render = rasterize,
  now = () => Date.now(),
}) {
  let running = false,
    timer,
    wakeTimer,
    closed = false;
  let providerState = "checking",
    providerCheckedAt = "",
    providerError = "";
  const configured = () =>
    Boolean(env.OPENAI_API_KEY?.trim()) && env.WALL_AI_MODERATION !== "off";
  const stamp = () => new Date(now()).toISOString();
  const policy = () => ({
    automaticConfigured: configured(),
    automaticAvailable: configured() && providerState === "ready",
    providerState: configured() ? providerState : "disabled",
    providerCheckedAt,
    provider: "OpenAI",
    policyVersion: 2,
  });
  function wake(delay = 0) {
    if (closed || wakeTimer) return;
    wakeTimer = setTimeout(() => {
      wakeTimer = null;
      drain().catch(() => {});
    }, delay);
    wakeTimer.unref();
  }
  async function request(input) {
    const response = await fetchImpl("https://api.openai.com/v1/moderations", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.OPENAI_API_KEY.trim()}`,
        "Content-Type": "application/json",
      },
      signal: AbortSignal.timeout(20000),
      body: JSON.stringify({ model: "omni-moderation-latest", input }),
    });
    if (!response.ok) {
      const error = new Error(`provider_${response.status}`);
      const retry = response.headers?.get?.("retry-after");
      if (retry) {
        const seconds = Number(retry);
        error.retryAfter = Number.isFinite(seconds)
          ? seconds * 1000
          : Date.parse(retry) - now();
      }
      throw error;
    }
    return response.json();
  }
  function validated(data, count) {
    if (!Array.isArray(data?.results) || data.results.length !== count)
      throw new Error("invalid_response");
    const value = Number(env.WALL_MODERATION_REVIEW_THRESHOLD || 0.2);
    return data.results.map((_, index) =>
      classifyResponse(
        data,
        Number.isFinite(value) ? Math.max(0.05, Math.min(0.8, value)) : 0.2,
        index,
      ),
    );
  }
  function providerResult(ok, error) {
    const code = ok
      ? ""
      : /^provider_\d+$/.test(error?.message || "")
        ? error.message
        : error?.message === "invalid_response"
          ? "invalid_response"
          : "analysis_unavailable";
    if (code && code !== providerError)
      console.warn("Moderacion automatica en reintento:", code);
    providerState = ok ? "ready" : "retrying";
    providerCheckedAt = stamp();
    providerError = code;
  }
  async function probe() {
    if (closed || !configured()) return;
    try {
      validated(await request(["Un saludo respetuoso a la comunidad."]), 1);
      providerResult(true);
    } catch (error) {
      providerResult(false, error);
    }
  }
  async function init() {
    await pool.query(
      "CREATE TABLE IF NOT EXISTS creative_moderation (post_id TEXT PRIMARY KEY, fingerprint TEXT NOT NULL, state TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, next_at TEXT NOT NULL, updated_at TEXT NOT NULL, lease TEXT, decision TEXT NOT NULL)",
    );
    await pool.query(
      "CREATE INDEX IF NOT EXISTS creative_moderation_queue ON creative_moderation(state, next_at)",
    );
    await pool.query(
      "CREATE INDEX IF NOT EXISTS creative_moderation_hash ON creative_moderation(fingerprint)",
    );
    // One fixed, non-personal probe distinguishes a saved key from a working connection.
    if (configured()) await probe();
    timer = setInterval(() => drain().catch(() => {}), 15000);
    timer.unref();
    if (configured()) wake();
  }
  async function duplicate(author, creation) {
    const result = await pool.query(
      "SELECT p.id FROM creative_posts p JOIN creative_moderation m ON m.post_id=p.id WHERE p.author_id=$1 AND m.fingerprint=$2 AND p.status<>$3 AND p.created_at>$4 LIMIT 1",
      [
        author,
        fingerprint(creation),
        "retirado",
        new Date(now() - 86400000).toISOString(),
      ],
    );
    return result.rows.length > 0;
  }
  async function enqueue(id, creation, disclosed, db = pool) {
    const reasons = localChecks(creation);
    const stamp = new Date(now()).toISOString();
    const state = reasons.length || !disclosed ? "manual" : "queued";
    await db.query(
      "INSERT INTO creative_moderation (post_id,fingerprint,state,attempts,next_at,updated_at,decision) VALUES ($1,$2,$3,0,$4,$5,$6)",
      [
        id,
        fingerprint(creation),
        state,
        stamp,
        stamp,
        JSON.stringify({
          reasons: reasons.length
            ? reasons
            : !disclosed
              ? ["Cliente anterior: requiere revisión manual"]
              : [],
          status: "pendiente",
          source: "local",
        }),
      ],
    );
    if (configured() && state === "queued") wake();
  }
  async function finish(job, lease, decision) {
    const date = stamp();
    // Human decisions, ownership removals and account blocks always win over late AI results.
    await pool.query(
      "UPDATE creative_posts SET status=$1,reviewed_by=$2,reviewed_at=$3 WHERE id=$4 AND status=$5 AND reviewed_at IS NULL AND NOT EXISTS (SELECT 1 FROM creative_blocks b WHERE b.author_id=creative_posts.author_id) AND EXISTS (SELECT 1 FROM creative_moderation m WHERE m.post_id=creative_posts.id AND m.lease=$6 AND m.state=$7)",
      [
        decision.status,
        "IA OpenAI / política 2",
        date,
        job.post_id,
        "pendiente",
        lease,
        "processing",
      ],
    );
    await pool.query(
      "UPDATE creative_moderation SET state=$1,decision=$2,updated_at=$3 WHERE post_id=$4 AND lease=$5 AND state=$6",
      [
        "done",
        JSON.stringify({ ...decision, source: "openai", policy: 2 }),
        date,
        job.post_id,
        lease,
        "processing",
      ],
    );
  }
  async function retry(jobs, lease, error) {
    providerResult(false, error);
    const code = /^provider_\d+$/.test(error.message)
      ? error.message
      : error.message === "invalid_response"
        ? "invalid_response"
        : "analysis_unavailable";
    for (const job of jobs) {
      const attempts = Math.min(1000, Number(job.attempts) + 1);
      const backoff = Math.min(900000, 60000 * 2 ** Math.min(4, attempts - 1));
      const delay = Math.max(
        backoff,
        Number.isFinite(error.retryAfter)
          ? Math.max(0, Math.min(86400000, error.retryAfter))
          : 0,
      );
      // Provider outages remain in the automatic queue, never in the human inbox.
      await pool.query(
        "UPDATE creative_moderation SET state=$1,attempts=$2,next_at=$3,updated_at=$4,decision=$5 WHERE post_id=$6 AND lease=$7 AND state=$8",
        [
          "queued",
          attempts,
          new Date(now() + delay).toISOString(),
          stamp(),
          JSON.stringify({
            source: "openai",
            status: "pendiente",
            reasons: ["Análisis automático pendiente de reintento"],
            error: code,
          }),
          job.post_id,
          lease,
          "processing",
        ],
      );
    }
  }
  async function analyze(jobs, lease, drawing = false) {
    try {
      const texts = jobs.map((job) => {
        const creation = JSON.parse(job.payload);
        return `${creation.alias}\n${creation.title ? creation.title + "\n" : ""}${creation.text}`;
      });
      let input = texts;
      if (drawing) {
        const image = await render(JSON.parse(jobs[0].payload));
        input = [
          { type: "text", text: texts[0] },
          {
            type: "image_url",
            image_url: {
              url: `data:image/png;base64,${image.toString("base64")}`,
            },
          },
        ];
      } else if (jobs.length === 1 && JSON.parse(jobs[0].payload).mediaUrl) {
        input = [
          { type: "text", text: texts[0] },
          {
            type: "image_url",
            image_url: { url: JSON.parse(jobs[0].payload).mediaUrl },
          },
        ];
      }
      const decisions = validated(await request(input), jobs.length);
      providerResult(true);
      for (let i = 0; i < jobs.length; i++)
        await finish(jobs[i], lease, decisions[i]);
    } catch (error) {
      await retry(jobs, lease, error);
    }
  }
  async function recoverTechnicalFailures() {
    const result = await pool.query(
      "SELECT m.post_id,m.decision FROM creative_moderation m JOIN creative_posts p ON p.id=m.post_id WHERE m.state=$1 AND m.decision LIKE $2 AND p.status=$3 AND p.reviewed_at IS NULL ORDER BY m.post_id ASC LIMIT 100",
      ["manual", '%"source":"openai"%', "pendiente"],
    );
    const ids = result.rows
      .filter((job) => {
        try {
          const decision = JSON.parse(job.decision);
          return (
            decision.source === "openai" &&
            /^(provider_\d+|invalid_response|analysis_unavailable)$/.test(
              decision.error || "",
            )
          );
        } catch {
          return false;
        }
      })
      .map((job) => job.post_id);
    // Only previous provider failures prove prior disclosure. Legacy/local holds stay private.
    if (ids.length)
      await pool.query(
        `UPDATE creative_moderation SET state=$1,next_at=$2,updated_at=$3,lease=NULL WHERE state=$4 AND post_id IN (${ids.map((_, index) => "$" + (index + 5)).join(",")})`,
        ["queued", stamp(), stamp(), "manual", ...ids],
      );
    return ids.length === 100;
  }
  async function drain() {
    if (closed || running || !configured()) return;
    running = true;
    let more = false,
      recovering = false;
    try {
      const date = stamp();
      recovering = await recoverTechnicalFailures();
      await pool.query(
        "UPDATE creative_moderation SET state=$1 WHERE state=$2 AND updated_at<$3",
        ["queued", "processing", new Date(now() - 120000).toISOString()],
      );
      await pool.query(
        "UPDATE creative_moderation SET state=$1 WHERE state=$2 AND EXISTS (SELECT 1 FROM creative_posts p WHERE p.id=creative_moderation.post_id AND p.status<>$3)",
        ["cancelled", "queued", "pendiente"],
      );
      for (let i = 0; i < 4; i++) {
        const lease = randomUUID();
        // The conditional UPDATE atomically claims a bounded batch on PostgreSQL and SQLite.
        await pool.query(
          "UPDATE creative_moderation SET state=$1,lease=$2,updated_at=$3 WHERE post_id IN (SELECT m.post_id FROM creative_moderation m JOIN creative_posts p ON p.id=m.post_id WHERE m.state=$4 AND m.next_at<=$5 AND p.status=$6 ORDER BY m.next_at ASC,m.post_id ASC LIMIT 16) AND state=$7",
          ["processing", lease, stamp(), "queued", date, "pendiente", "queued"],
        );
        const result = await pool.query(
          "SELECT m.*,p.payload FROM creative_moderation m JOIN creative_posts p ON p.id=m.post_id WHERE m.lease=$1 AND m.state=$2 ORDER BY m.post_id ASC",
          [lease, "processing"],
        );
        const jobs = result.rows;
        if (!jobs.length) {
          more = false;
          if (
            providerState !== "ready" &&
            (!providerCheckedAt ||
              now() - Date.parse(providerCheckedAt) >= 60000)
          )
            await probe();
          break;
        }
        more = jobs.length === 16;
        const texts = [],
          tasks = [];
        for (const job of jobs) {
          try {
            const creation = JSON.parse(job.payload);
            if (!Array.isArray(creation.strokes))
              throw new Error("invalid_payload");
            if (creation.strokes.length)
              tasks.push(() => analyze([job], lease, true));
            else if (creation.mediaUrl)
              tasks.push(() => analyze([job], lease));
            else texts.push(job);
          } catch {
            await retry([job], lease, new Error("invalid_payload"));
          }
        }
        if (texts.length) tasks.unshift(() => analyze(texts, lease));
        // Renew the entire lease between short waves; at most two provider calls run together.
        for (let offset = 0; offset < tasks.length && !closed; offset += 2) {
          await pool.query(
            "UPDATE creative_moderation SET updated_at=$1 WHERE lease=$2 AND state=$3",
            [stamp(), lease, "processing"],
          );
          await Promise.all(
            tasks.slice(offset, offset + 2).map((task) => task()),
          );
        }
        if (!more || closed) break;
      }
    } finally {
      running = false;
      if (more || recovering) wake(25);
    }
  }
  async function decision(id) {
    const result = await pool.query(
      "SELECT state,decision FROM creative_moderation WHERE post_id=$1",
      [id],
    );
    return result.rows[0]
      ? { ...JSON.parse(result.rows[0].decision), state: result.rows[0].state }
      : {
          state: "manual",
          reasons: ["Publicación anterior a los filtros automáticos"],
        };
  }
  async function summary() {
    const counts = await pool.query(
      "SELECT COUNT(*) AS total,SUM(CASE WHEN m.state IN ('queued','processing') THEN 1 ELSE 0 END) AS automatic,SUM(CASE WHEN m.state='queued' AND m.attempts>0 THEN 1 ELSE 0 END) AS retrying,MAX(CASE WHEN m.state IS NULL OR m.state NOT IN ('queued','processing') THEN p.created_at ELSE NULL END) AS latest FROM creative_posts p LEFT JOIN creative_moderation m ON m.post_id=p.id WHERE p.status=$1",
      ["pendiente"],
    );
    const reports = await pool.query(
      "SELECT COUNT(*) AS reports,MAX(r.created_at) AS latest FROM creative_reports r JOIN creative_posts p ON p.id=r.post_id WHERE p.status=$1 AND (p.reviewed_at IS NULL OR r.created_at>p.reviewed_at)",
      ["activo"],
    );
    const automatic = Number(counts.rows[0]?.automatic || 0);
    return {
      configured: configured(),
      ...policy(),
      providerError,
      pending: Number(counts.rows[0]?.total || 0) - automatic,
      automatic,
      retrying: Number(counts.rows[0]?.retrying || 0),
      reports: Number(reports.rows[0]?.reports || 0),
      latestPending: counts.rows[0]?.latest || "",
      latestReport: reports.rows[0]?.latest || "",
    };
  }
  let textChecks = 0;
  async function checkText(text, consent) {
    const fail = (status, message) => {
      const error = new Error(message);
      error.status = status;
      throw error;
    };
    if (consent !== true)
      fail(400, "Autoriza la revision automatica del texto antes de enviarlo.");
    if (localChecks({ alias: "", text, strokes: [] }).length)
      fail(
        400,
        "Revisa el texto: no envies datos personales, enlaces ni contenido ofensivo.",
      );
    if (!configured() || closed || textChecks >= 8)
      fail(
        503,
        "La comprobacion automatica no esta disponible. Tu borrador no se ha enviado; intenta de nuevo.",
      );
    textChecks++;
    try {
      const result = validated(await request([text]), 1)[0];
      if (result.status !== "activo")
        fail(
          400,
          "Este mensaje no supera los filtros de seguridad. Revisa el texto antes de enviarlo.",
        );
      return true;
    } catch (error) {
      if (error.status) throw error;
      fail(
        503,
        "No pudimos comprobar el mensaje. Tu borrador no se ha enviado; intenta de nuevo.",
      );
    } finally {
      textChecks--;
    }
  }
  return {
    init,
    duplicate,
    enqueue,
    drain,
    decision,
    summary,
    policy,
    checkText,
    close: () => {
      closed = true;
      clearInterval(timer);
      clearTimeout(wakeTimer);
    },
  };
}
module.exports = {
  createCreativeModeration,
  localChecks,
  fingerprint,
  rasterize,
  classifyResponse,
  CATEGORIES,
};
