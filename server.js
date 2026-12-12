/* Copyright (c) JOSIDIA. Parchar source attribution. */
const http = require(
  "node:http"
);
const fs = require(
  "node:fs"
);
const path = require(
  "node:path"
);
const {
  randomBytes,
  scryptSync,
  timingSafeEqual,
  createHash,
} = require("node:crypto");

const multer = require(
  "multer"
);
const sharp = require("sharp");
const cloudinary = require(
  "cloudinary"
).v2;
const {
  S3Client,
  PutObjectCommand,
} = require("@aws-sdk/client-s3");
const { Pool } = require(
  "pg"
);
const bikeRoutes = require("./bike-routes");
const { rankTrendingRecommendations } = require("./recommendation-ranking");
const {
  STANDARD_DESIGNS,
  getStandardDesign,
  normalizeStandardDesignId,
} = require("./lib/standard-design");

const PORT = Number(
  process.env.PORT || 8080
);
let lastRecommendationCleanupDay = "";
const ROOT_DIR = __dirname;
const PUBLIC_DIR = path.resolve(
  ROOT_DIR,
  "public"
);
const configuredUploadsDir =
  process.env.UPLOADS_DIR ||
  "uploads";
const configuredDataDir =
  process.env.DATA_DIR ||
  "data";
const UPLOADS_DIR =
  path.isAbsolute(
    configuredUploadsDir
  )
    ? configuredUploadsDir
    : path.resolve(
        ROOT_DIR,
        configuredUploadsDir
      );
const DATA_DIR =
  path.isAbsolute(
    configuredDataDir
  )
    ? configuredDataDir
    : path.resolve(
        ROOT_DIR,
        configuredDataDir
      );
const DB_PATH = path.join(
  DATA_DIR,
  "parchar.db"
);
const DATABASE_MODE = String(
  process.env.DATABASE_MODE ||
    "auto"
)
  .trim()
  .toLowerCase();
const DATABASE_URL = String(
  process.env.DATABASE_URL || ""
).trim();
const CLOUDINARY_CONFIGURED =
  Boolean(
    process.env
      .CLOUDINARY_CLOUD_NAME &&
      process.env
        .CLOUDINARY_API_KEY &&
      process.env
        .CLOUDINARY_API_SECRET
  );
const STORAGE_DRIVER = String(
  process.env.STORAGE_DRIVER ||
    "auto"
)
  .trim()
  .toLowerCase();
const R2_ACCOUNT_ID = String(
  process.env.R2_ACCOUNT_ID || ""
).trim();
const R2_ACCESS_KEY_ID = String(
  process.env.R2_ACCESS_KEY_ID || ""
).trim();
const R2_SECRET_ACCESS_KEY = String(
  process.env.R2_SECRET_ACCESS_KEY || ""
).trim();
const R2_BUCKET = String(
  process.env.R2_BUCKET || ""
).trim();
const R2_PUBLIC_BASE_URL = String(
  process.env.R2_PUBLIC_BASE_URL || ""
)
  .trim()
  .replace(/\/+$/g, "");
const R2_ENDPOINT = String(
  process.env.R2_ENDPOINT ||
    (R2_ACCOUNT_ID
      ? `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`
      : "")
).trim();
const R2_CONFIGURED = Boolean(
  R2_ACCOUNT_ID &&
    R2_ACCESS_KEY_ID &&
    R2_SECRET_ACCESS_KEY &&
    R2_BUCKET &&
    R2_PUBLIC_BASE_URL &&
    R2_ENDPOINT
);
const IS_RENDER_HOST =
  Boolean(
    process.env.RENDER ||
      process.env.RENDER_SERVICE_ID ||
      process.env.RENDER_EXTERNAL_URL
  );
const ALLOW_RENDER_SQLITE =
  String(
    process.env
      .ALLOW_RENDER_SQLITE || ""
  )
    .trim()
    .toLowerCase() === "true";
const ALLOW_RENDER_LOCAL_UPLOADS =
  String(
    process.env
      .ALLOW_RENDER_LOCAL_UPLOADS || ""
  )
    .trim()
    .toLowerCase() === "true";

if (
  !["auto", "sqlite", "postgres"].includes(
    DATABASE_MODE
  )
) {
  throw new Error(
    "DATABASE_MODE debe ser auto, sqlite o postgres."
  );
}

if (
  ![
    "auto",
    "cloudinary",
    "r2",
    "local",
  ].includes(STORAGE_DRIVER)
) {
  throw new Error(
    "STORAGE_DRIVER debe ser auto, cloudinary, r2 o local."
  );
}

if (
  STORAGE_DRIVER === "r2" &&
  !R2_CONFIGURED
) {
  throw new Error(
    "STORAGE_DRIVER=r2 requiere R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET y R2_PUBLIC_BASE_URL."
  );
}

if (
  STORAGE_DRIVER === "cloudinary" &&
  !CLOUDINARY_CONFIGURED
) {
  throw new Error(
    "STORAGE_DRIVER=cloudinary requiere CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY y CLOUDINARY_API_SECRET."
  );
}

if (
  DATABASE_MODE === "postgres" &&
  !DATABASE_URL
) {
  throw new Error(
    "DATABASE_MODE=postgres requiere DATABASE_URL."
  );
}

if (
  DATABASE_MODE === "sqlite" &&
  DATABASE_URL
) {
  console.warn(
    "DATABASE_MODE=sqlite: se ignora DATABASE_URL y se usa el disco persistente."
  );
}

if (
  IS_RENDER_HOST &&
  !ALLOW_RENDER_SQLITE &&
  (!DATABASE_URL ||
    DATABASE_MODE === "sqlite")
) {
  throw new Error(
    "Proteccion de datos: en Render no uses SQLite para produccion. Configura DATABASE_MODE=postgres y DATABASE_URL de Neon/Supabase. Si realmente tienes un disco persistente pago y quieres asumir el riesgo, define ALLOW_RENDER_SQLITE=true."
  );
}

if (
  IS_RENDER_HOST &&
  !ALLOW_RENDER_LOCAL_UPLOADS &&
  !CLOUDINARY_CONFIGURED &&
  !R2_CONFIGURED
) {
  throw new Error(
    "Proteccion de archivos: en Render gratis los uploads locales se pueden borrar. Configura STORAGE_DRIVER=r2 con R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET y R2_PUBLIC_BASE_URL, o configura Cloudinary. Si realmente tienes disco persistente pago y quieres asumir el riesgo, define ALLOW_RENDER_LOCAL_UPLOADS=true."
  );
}

const USE_POSTGRES =
  DATABASE_MODE !== "sqlite" &&
  Boolean(DATABASE_URL);
const ACTIVE_STORAGE_DRIVER =
  STORAGE_DRIVER === "auto"
    ? R2_CONFIGURED
      ? "r2"
      : CLOUDINARY_CONFIGURED
      ? "cloudinary"
      : "local"
    : STORAGE_DRIVER;
const USE_R2 =
  ACTIVE_STORAGE_DRIVER === "r2";
const USE_CLOUDINARY =
  ACTIVE_STORAGE_DRIVER ===
  "cloudinary";

if (
  IS_RENDER_HOST &&
  !ALLOW_RENDER_LOCAL_UPLOADS &&
  ACTIVE_STORAGE_DRIVER === "local"
) {
  throw new Error(
    "Proteccion de archivos: STORAGE_DRIVER=local no es seguro en Render gratis porque los archivos se pueden borrar. Usa STORAGE_DRIVER=r2 o cloudinary."
  );
}
const VIDEO_MIN_SECONDS = 15;
const VIDEO_MAX_SECONDS = 20;
const REVIEW_VIDEO_SECONDS = 15;
const REVIEW_VIDEO_TOLERANCE_SECONDS = 1;
const REVIEW_ACTIVE_DAYS = 15;
const WEATHER_CACHE_TTL_MS =
  20 * 60 * 1000;
const WEATHER_CACHE_MAX_ITEMS = 500;
const AD_MEDIA_MAX_BYTES =
  15 * 1024 * 1024;
const SITE_MEDIA_MAX_BYTES =
  50 * 1024 * 1024;
const REVIEW_VIDEO_MAX_BYTES =
  25 * 1024 * 1024;
const BURGERMASTER_PROMO_START_DATE = String(
  process.env
    .BURGERMASTER_PROMO_START_DATE ||
    "2026-04-20"
).trim();
const BURGERMASTER_PROMO_END_DATE = String(
  process.env
    .BURGERMASTER_PROMO_END_DATE ||
    "2026-04-26"
).trim();
const BURGERMASTER_PROMO_ENABLED = String(
  process.env
    .BURGERMASTER_PROMO_ENABLED ||
    "true"
)
  .trim()
  .toLowerCase() !== "false";
const BURGERMASTER_PROMO_CITY = String(
  process.env
    .BURGERMASTER_PROMO_CITY ||
    "Medellin"
).trim();
const BURGERMASTER_PROMO_SOURCE_URL =
  "https://www.tropicanafm.com/2026/burger-master-2026-fecha-de-inicio-y-restaurantes-que-participan-en-bogota-y-medellin-463644.html";
const ALLOWED_CATEGORIES =
  new Set([
    "restaurante",
    "bar",
    "moto",
    "carro",
    "romantico",
    "bbb",
  ]);
const ALLOWED_AD_MEDIA_TYPES =
  new Set([
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/gif",
    "video/mp4",
    "video/webm",
    "video/quicktime",
  ]);
const ALLOWED_SITE_TYPES =
  new Set([
    "charco",
    "cicloruta",
    "mirador",
    "parada_ciclista",
    "parque",
    "pueblo",
    "burgermaster",
    "naturaleza",
    "ruta_pueblo",
    "ruta_moto",
    "ruta_bici",
  ]);
const ALLOWED_SITE_MEDIA_TYPES =
  ALLOWED_AD_MEDIA_TYPES;
const ALLOWED_AD_IMAGE_TYPES =
  new Set([
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/gif",
  ]);
const BRAND_LOGO_MAX_BYTES =
  25 * 1024 * 1024;
const BRAND_ICON_MAX_BYTES =
  10 * 1024 * 1024;
const ALLOWED_BRAND_LOGO_TYPES =
  ALLOWED_AD_MEDIA_TYPES;
const ALLOWED_BRAND_ICON_TYPES =
  ALLOWED_AD_IMAGE_TYPES;
const DEFAULT_BRAND_HOME_LOGO_PATH =
  "/assets/parchar-logo.png";
const DEFAULT_BRAND_APP_ICON_PATH =
  "/assets/icons/icon-512.png";
const DEFAULT_BRAND_APPLE_ICON_PATH =
  "/assets/icons/apple-touch-icon-180.png";
const AD_TEMPLATE_STYLES =
  new Set([
    "spotlight",
    "slide",
    "premium",
    "food",
    "event",
  ]);
const ALLOWED_DOCUMENT_TYPES =
  new Set([
    "application/pdf",
  ]);
const ALLOWED_REVIEW_VIDEO_TYPES =
  new Set([
    "video/mp4",
    "video/webm",
    "video/quicktime",
  ]);
const AD_CAMPAIGN_STATUSES =
  new Set([
    "activa",
    "pausada",
  ]);
const STAFF_ROLES = new Set([
  "admin",
  "asesor",
  "publicidad",
]);
const ANTIOQUIA_BOUNDS = {
  minLatitude: 5.35,
  maxLatitude: 8.95,
  minLongitude: -77.35,
  maxLongitude: -73.65,
};
const COVERAGE_ZONES = [
  {
    slug: "medellin",
    label: "Medellin",
    type: "municipio",
    municipality: "Medellin",
    department: "Antioquia",
    latitude: 6.2442,
    longitude: -75.5812,
    radiusKm: 14,
    aliases: [
      "medellin",
      "medallo",
    ],
  },
  {
    slug: "el-poblado",
    label: "El Poblado",
    type: "sector",
    municipality: "Medellin",
    department: "Antioquia",
    latitude: 6.209,
    longitude: -75.567,
    radiusKm: 4,
    aliases: [
      "poblado",
      "el poblado",
      "provenza",
      "manila",
    ],
  },
  {
    slug: "laureles",
    label: "Laureles",
    type: "sector",
    municipality: "Medellin",
    department: "Antioquia",
    latitude: 6.245,
    longitude: -75.596,
    radiusKm: 4,
    aliases: [
      "laureles",
      "estadio",
    ],
  },
  {
    slug: "belen",
    label: "Belen",
    type: "sector",
    municipality: "Medellin",
    department: "Antioquia",
    latitude: 6.226,
    longitude: -75.603,
    radiusKm: 4,
    aliases: [
      "belen",
    ],
  },
  {
    slug: "bello",
    label: "Bello",
    type: "municipio",
    municipality: "Bello",
    department: "Antioquia",
    latitude: 6.3373,
    longitude: -75.5579,
    radiusKm: 10,
    aliases: [
      "bello",
      "niquia",
      "cabanas",
    ],
  },
  {
    slug: "sabaneta",
    label: "Sabaneta",
    type: "municipio",
    municipality: "Sabaneta",
    department: "Antioquia",
    latitude: 6.1515,
    longitude: -75.6166,
    radiusKm: 8,
    aliases: [
      "sabaneta",
    ],
  },
  {
    slug: "envigado",
    label: "Envigado",
    type: "municipio",
    municipality: "Envigado",
    department: "Antioquia",
    latitude: 6.1719,
    longitude: -75.5833,
    radiusKm: 9,
    aliases: [
      "envigado",
    ],
  },
  {
    slug: "itagui",
    label: "Itagui",
    type: "municipio",
    municipality: "Itagui",
    department: "Antioquia",
    latitude: 6.171,
    longitude: -75.611,
    radiusKm: 8,
    aliases: [
      "itagui",
      "itagüi",
    ],
  },
  {
    slug: "la-estrella",
    label: "La Estrella",
    type: "municipio",
    municipality: "La Estrella",
    department: "Antioquia",
    latitude: 6.1577,
    longitude: -75.6432,
    radiusKm: 8,
    aliases: [
      "la estrella",
    ],
  },
  {
    slug: "rionegro",
    label: "Rionegro",
    type: "municipio",
    municipality: "Rionegro",
    department: "Antioquia",
    latitude: 6.153,
    longitude: -75.374,
    radiusKm: 14,
    aliases: [
      "rionegro",
    ],
  },
  {
    slug: "guatape",
    label: "Guatape",
    type: "municipio",
    municipality: "Guatape",
    department: "Antioquia",
    latitude: 6.234,
    longitude: -75.159,
    radiusKm: 10,
    aliases: [
      "guatape",
      "guatapé",
    ],
  },
  {
    slug: "santa-fe-antioquia",
    label: "Santa Fe de Antioquia",
    type: "municipio",
    municipality: "Santa Fe de Antioquia",
    department: "Antioquia",
    latitude: 6.5569,
    longitude: -75.8278,
    radiusKm: 12,
    aliases: [
      "santa fe",
      "santa fe de antioquia",
    ],
  },
];
const DEFAULT_STAFF_ACCOUNTS = [
  {
    username:
      process.env.PARCHAR_ADMIN_USERNAME ||
      "admin",
    password:
      process.env.PARCHAR_ADMIN_PASSWORD ||
      "ParcharAdmin2026!",
    displayName: "Administrador Parchar",
    role: "admin",
  },
  {
    username:
      process.env.PARCHAR_ADVISOR_USERNAME ||
      "asesor",
    password:
      process.env.PARCHAR_ADVISOR_PASSWORD ||
      "ParcharAsesor2026!",
    displayName: "Asesor Parchar",
    role: "asesor",
  },
];

let lastServedAdCampaignId = null;
let adRotationSignature = "";
let adRotationQueue = [];

const MIME_TYPES = {
  ".css":
    "text/css; charset=utf-8",
  ".html":
    "text/html; charset=utf-8",
  ".ico":
    "image/x-icon",
  ".gif": "image/gif",
  ".jpeg":
    "image/jpeg",
  ".jpg":
    "image/jpeg",
  ".js":
    "application/javascript; charset=utf-8",
  ".json":
    "application/json; charset=utf-8",
  ".mp4": "video/mp4",
  ".mov":
    "video/quicktime",
  ".pdf":
    "application/pdf",
  ".png": "image/png",
  ".svg":
    "image/svg+xml",
  ".webp": "image/webp",
  ".webmanifest":
    "application/manifest+json; charset=utf-8",
  ".webm": "video/webm",
};

cloudinary.config({
  cloud_name:
    process.env
      .CLOUDINARY_CLOUD_NAME,
  api_key:
    process.env
      .CLOUDINARY_API_KEY,
  api_secret:
    process.env
      .CLOUDINARY_API_SECRET,
});

const r2Client = USE_R2
  ? new S3Client({
      region: "auto",
      endpoint: R2_ENDPOINT,
      credentials: {
        accessKeyId:
          R2_ACCESS_KEY_ID,
        secretAccessKey:
          R2_SECRET_ACCESS_KEY,
      },
      forcePathStyle: true,
      requestChecksumCalculation:
        "WHEN_REQUIRED",
      responseChecksumValidation:
        "WHEN_REQUIRED",
    })
  : null;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize:
      50 * 1024 * 1024,
  },
});

const planetMediaUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 6 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.mimetype))
      return callback(new Error("Adjunta una imagen JPG, PNG o WebP."));
    callback(null, true);
  },
});

const weatherCache = new Map();

for (const dir of [
  PUBLIC_DIR,
  UPLOADS_DIR,
  DATA_DIR,
]) {
  fs.mkdirSync(dir, {
    recursive: true,
  });
}

const postgresSsl =
  USE_POSTGRES &&
  !/localhost|127\.0\.0\.1/i.test(
    DATABASE_URL
  )
    ? { rejectUnauthorized: false }
    : false;

const pool = USE_POSTGRES
  ? new Pool({
      connectionString:
        DATABASE_URL,
      ssl: postgresSsl,
    })
  : createSqlitePool();

function createSqlitePool() {
  const { DatabaseSync } = require(
    "node:sqlite"
  );
  const db = new DatabaseSync(
    DB_PATH
  );

  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
  `);

  return {
    dialect: "sqlite",
    exec(sql) {
      db.exec(sql);
      return Promise.resolve({
        rows: [],
        rowCount: 0,
      });
    },
    query(sql, params = []) {
      const prepared =
        prepareSqliteQuery(
          sql,
          params
        );
      const command =
        prepared.sql
          .trim()
          .split(/\s+/, 1)[0]
          .toUpperCase();

      if (
        command === "SELECT" ||
        command === "PRAGMA"
      ) {
        const rows = db
          .prepare(prepared.sql)
          .all(...prepared.params);

        return Promise.resolve({
          rows,
          rowCount: rows.length,
        });
      }

      const result = db
        .prepare(prepared.sql)
        .run(...prepared.params);

      return Promise.resolve({
        rows: [],
        rowCount: result.changes,
        lastID:
          result.lastInsertRowid,
      });
    },
  };
}

function prepareSqliteQuery(
  sql,
  params
) {
  const normalizeParam = (
    value
  ) => {
    if (
      typeof value ===
      "boolean"
    ) {
      return value ? 1 : 0;
    }

    if (
      value === undefined
    ) {
      return null;
    }

    return value;
  };
  const orderedParams = [];
  const sqliteSql = sql
    .replace(
      /NOW\(\)\s*\+\s*INTERVAL\s+'30 days'/gi,
      "datetime('now', '+30 days')"
    )
    .replace(
      /NOW\(\)/gi,
      "datetime('now')"
    )
    .replace(
      /\bTRUE\b/gi,
      "1"
    )
    .replace(
      /\bFALSE\b/gi,
      "0"
    )
    .replace(
      /\$(\d+)/g,
      (_, index) => {
        orderedParams.push(
          normalizeParam(
            params[
              Number(index) - 1
            ]
          )
        );
        return "?";
      }
    );

  return {
    sql: sqliteSql,
    params: orderedParams.length
      ? orderedParams
      : params.map(
          normalizeParam
        ),
  };
}

function cleanText(value) {
  return String(
    value || ""
  ).trim();
}

function cleanLimitedText(
  value,
  maxLength
) {
  return cleanText(value).slice(
    0,
    maxLength
  );
}

function parseBooleanFlag(value) {
  return [
    true,
    1,
    "true",
    "on",
    "1",
    "si",
  ].includes(
    typeof value === "string"
      ? value.trim().toLowerCase()
      : value
  );
}

function normalizeAdBanner(row) {
  return {
    enabled: Boolean(
      Number(row?.enabled || 0)
    ),
    title:
      row?.title || "Publicidad",
    message:
      row?.message ||
      "Espacio para aliados de Parchar",
    ctaLabel:
      row?.cta_label ||
      "Anunciar",
    advertiserName:
      row?.advertiser_name || "",
    mediaPath:
      row?.media_path || "",
    mediaType:
      row?.media_type || "",
    targetUrl:
      row?.target_url || "",
    updatedAt:
      row?.updated_at || null,
  };
}

function mimeFromPath(value) {
  const raw = cleanText(value);
  let pathname = raw;

  if (/^https?:\/\//i.test(raw)) {
    try {
      pathname = new URL(raw).pathname;
    } catch {
      pathname = raw;
    }
  }

  const ext = path
    .extname(pathname)
    .toLowerCase();
  const type =
    MIME_TYPES[ext] || "";

  return type.split(";")[0] || "";
}

function normalizeBrandSettings(row) {
  const homeLogoPath =
    row?.home_logo_path ||
    DEFAULT_BRAND_HOME_LOGO_PATH;
  const appIconPath =
    row?.app_icon_path ||
    DEFAULT_BRAND_APP_ICON_PATH;
  const appIconUrl =
    row?.app_icon_path
      ? "/api/brand/app-icon"
      : DEFAULT_BRAND_APP_ICON_PATH;

  return {
    homeLogoPath,
    homeLogoType:
      row?.home_logo_type ||
      mimeFromPath(homeLogoPath) ||
      "image/png",
    homeLogoIsCustom:
      Boolean(row?.home_logo_path),
    appIconPath,
    appIconUrl,
    appIconType:
      row?.app_icon_type ||
      mimeFromPath(appIconPath) ||
      "image/png",
    appIconIsCustom:
      Boolean(row?.app_icon_path),
    appleTouchIconUrl:
      row?.app_icon_path
        ? "/api/brand/app-icon"
        : DEFAULT_BRAND_APPLE_ICON_PATH,
    updatedAt:
      row?.updated_at || null,
  };
}

async function getBrandSettings() {
  const result = await pool.query(`
    SELECT *
    FROM brand_settings
    WHERE id = 1
    LIMIT 1
  `);

  return normalizeBrandSettings(
    result.rows[0]
  );
}

async function getStandardDesignSettings() {
  const result = await pool.query(`
    SELECT design_id
    FROM standard_design_settings
    WHERE id = 1
    LIMIT 1
  `);
  return normalizeStandardDesignId(result.rows[0]?.design_id);
}

async function saveStandardDesignSettings(designId) {
  const normalizedId = normalizeStandardDesignId(designId);
  await pool.query(`
    INSERT INTO standard_design_settings (id, design_id, updated_at)
    VALUES (1, $1, CURRENT_TIMESTAMP)
    ON CONFLICT (id) DO UPDATE SET
      design_id = EXCLUDED.design_id,
      updated_at = CURRENT_TIMESTAMP
  `, [normalizedId]);
  return normalizedId;
}

function parseDateOnly(value) {
  const raw = cleanText(value);

  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(
      raw
    )
  ) {
    return null;
  }

  const date = new Date(
    `${raw}T00:00:00.000Z`
  );

  if (
    Number.isNaN(date.getTime())
  ) {
    return null;
  }

  return raw;
}

function getColombiaDateOnly(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Bogota",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(
    parts.map((part) => [
      part.type,
      part.value,
    ])
  );

  return `${values.year}-${values.month}-${values.day}`;
}

function getBurgerMasterPromotionStatus() {
  const startDate =
    parseDateOnly(
      BURGERMASTER_PROMO_START_DATE
    ) || "2026-04-20";
  const endDate =
    parseDateOnly(
      BURGERMASTER_PROMO_END_DATE
    ) || "2026-04-26";
  const today = getColombiaDateOnly();
  const hasValidRange =
    startDate <= endDate;
  const active =
    BURGERMASTER_PROMO_ENABLED &&
    hasValidRange &&
    today >= startDate &&
    today <= endDate;

  return {
    key: "burgermaster",
    slug: "burgermaster-medellin",
    label: "BurgerMaster",
    city:
      BURGERMASTER_PROMO_CITY ||
      "Medellin",
    enabled:
      BURGERMASTER_PROMO_ENABLED,
    active,
    startDate,
    endDate,
    today,
    sourceUrl:
      BURGERMASTER_PROMO_SOURCE_URL,
  };
}

function isBurgerMasterPromotionActive() {
  return getBurgerMasterPromotionStatus()
    .active;
}

function dateOnlyToStartIso(value) {
  return `${value}T00:00:00.000Z`;
}

function dateOnlyToEndIso(value) {
  return `${value}T23:59:59.999Z`;
}

function formatDateOnly(value) {
  if (!value) {
    return "";
  }

  const match =
    String(value).match(
      /^(\d{4}-\d{2}-\d{2})/
    );

  if (match) {
    return match[1];
  }

  const date = new Date(value);

  if (
    Number.isNaN(date.getTime())
  ) {
    return "";
  }

  return date
    .toISOString()
    .slice(0, 10);
}

function getCampaignComputedStatus(row) {
  const baseStatus =
    row?.status || "pausada";

  const now = Date.now();
  const startsAt = new Date(
    row.starts_at || row.startsAt || ""
  ).getTime();
  const endsAt = new Date(
    row.ends_at || row.endsAt || ""
  ).getTime();

  if (
    Number.isFinite(endsAt) &&
    endsAt < now
  ) {
    return "vencida";
  }

  if (baseStatus !== "activa") {
    return baseStatus;
  }

  if (
    Number.isFinite(startsAt) &&
    startsAt > now
  ) {
    return "programada";
  }

  return "activa";
}

function isAdCampaignExpired(row) {
  return (
    getCampaignComputedStatus(row) ===
    "vencida"
  );
}

function normalizeAdCampaign(row) {
  if (!row) {
    return null;
  }

  const creativeType =
    normalizeAdCreativeType(
      row.creative_type
    );
  const priority = Math.max(
    1,
    Math.min(
      10,
      Number(row.priority || 1)
    )
  );

  return {
    id: row.id,
    enabled:
      getCampaignComputedStatus(row) ===
      "activa",
    status:
      row.status || "pausada",
    computedStatus:
      getCampaignComputedStatus(row),
    isExpired:
      isAdCampaignExpired(row),
    advertiserName:
      row.advertiser_name || "",
    title:
      row.title || "Publicidad",
    message:
      row.message || "",
    ctaLabel:
      row.cta_label || "Anunciar",
    creativeType,
    templateStyle:
      normalizeAdTemplateStyle(
        row.template_style
      ),
    logoPath:
      row.logo_path || "",
    productPath:
      row.product_path || "",
    accentColor:
      normalizeHexColor(
        row.accent_color
      ),
    mediaPath:
      row.media_path || "",
    mediaType:
      row.media_type || "",
    targetUrl:
      row.target_url || "",
    startsAt:
      row.starts_at || null,
    endsAt:
      row.ends_at || null,
    startDate: formatDateOnly(
      row.starts_at
    ),
    endDate: formatDateOnly(
      row.ends_at
    ),
    priority,
    impressions: Number(
      row.impressions || 0
    ),
    clicks: Number(
      row.clicks || 0
    ),
    ctr:
      Number(row.impressions || 0) > 0
        ? Number(
            (
              (Number(row.clicks || 0) /
                Number(
                  row.impressions || 0
                )) *
              100
            ).toFixed(2)
          )
        : 0,
    createdAt:
      row.created_at || null,
    updatedAt:
      row.updated_at || null,
  };
}

function hasAdCampaignCreative(item) {
  if (!item) {
    return false;
  }

  if (
    item.creativeType === "template"
  ) {
    return Boolean(
      item.logoPath ||
        item.productPath
    );
  }

  return Boolean(item.mediaPath);
}

function shuffleItems(items) {
  const shuffled = [...items];

  for (
    let index = shuffled.length - 1;
    index > 0;
    index -= 1
  ) {
    const randomIndex = Math.floor(
      Math.random() * (index + 1)
    );
    [
      shuffled[index],
      shuffled[randomIndex],
    ] = [
      shuffled[randomIndex],
      shuffled[index],
    ];
  }

  return shuffled;
}

function getAdRotationSignature(items) {
  return items
    .map(
      (item) =>
        `${Number(item.id)}:${Math.max(
          1,
          Number(item.priority || 1)
        )}`
    )
    .sort()
    .join("|");
}

function buildAdRotationQueue(items) {
  const queue = [];

  for (const item of items) {
    const weight = Math.max(
      1,
      Math.min(
        10,
        Number(item.priority || 1)
      )
    );

    for (
      let index = 0;
      index < weight;
      index += 1
    ) {
      queue.push(Number(item.id));
    }
  }

  const shuffled = shuffleItems(queue);

  if (
    shuffled.length > 1 &&
    Number(shuffled[0]) ===
      Number(lastServedAdCampaignId)
  ) {
    const swapIndex =
      shuffled.findIndex(
        (id) =>
          Number(id) !==
          Number(lastServedAdCampaignId)
      );

    if (swapIndex > 0) {
      [
        shuffled[0],
        shuffled[swapIndex],
      ] = [
        shuffled[swapIndex],
        shuffled[0],
      ];
    }
  }

  return shuffled;
}

function selectRotatingCampaign(rows) {
  const active = rows
    .map(normalizeAdCampaign)
    .filter(
      (item) =>
        item &&
        item.computedStatus ===
          "activa" &&
        hasAdCampaignCreative(item)
    );

  if (!active.length) {
    return null;
  }

  const signature =
    getAdRotationSignature(active);

  if (
    signature !==
      adRotationSignature ||
    !adRotationQueue.length
  ) {
    adRotationSignature = signature;
    adRotationQueue =
      buildAdRotationQueue(active);
  }

  const campaignsById = new Map(
    active.map((item) => [
      Number(item.id),
      item,
    ])
  );

  while (adRotationQueue.length) {
    const nextId =
      adRotationQueue.shift();
    const nextCampaign =
      campaignsById.get(
        Number(nextId)
      );

    if (nextCampaign) {
      lastServedAdCampaignId =
        nextCampaign.id;
      return nextCampaign;
    }
  }

  adRotationQueue =
    buildAdRotationQueue(active);
  const fallback =
    campaignsById.get(
      Number(adRotationQueue.shift())
    ) || active[0];
  lastServedAdCampaignId =
    fallback.id;
  return fallback;
}

function normalizeStaffUsername(value) {
  return cleanLimitedText(
    value,
    60
  ).toLowerCase();
}

function isValidStaffUsername(value) {
  return /^[a-z0-9._-]{3,60}$/.test(
    String(value || "")
  );
}

function normalizeStaffUser(row) {
  if (!row) {
    return null;
  }

  return {
    id: row.id,
    username: row.username,
    displayName:
      row.displayName ||
      row.display_name ||
      row.username,
    role: row.role,
    active: Boolean(
      Number(row.active)
    ),
    zoneSlug:
      row.zoneSlug ||
      row.zone_slug ||
      "",
    zoneLabel:
      row.zoneLabel ||
      row.zone_label ||
      "",
    stats:
      row.stats || {
        total: 0,
        week: 0,
        approveBusiness: 0,
        rejectBusiness: 0,
        adRequests: 0,
        reviews: 0,
      },
    createdAt:
      row.created_at || null,
  };
}

function publicCoverageZone(zone) {
  return {
    slug: zone.slug,
    label: zone.label,
    type: zone.type,
    municipality: zone.municipality,
    department: zone.department,
    latitude: zone.latitude,
    longitude: zone.longitude,
    radiusKm: zone.radiusKm,
    aliases: zone.aliases,
  };
}

function getCoverageZoneBySlug(value) {
  const slug = normalizeCategory(value);

  return (
    COVERAGE_ZONES.find(
      (zone) => zone.slug === slug
    ) || null
  );
}

function isWithinAntioquiaBounds(
  latitude,
  longitude
) {
  return (
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >=
      ANTIOQUIA_BOUNDS.minLatitude &&
    latitude <=
      ANTIOQUIA_BOUNDS.maxLatitude &&
    longitude >=
      ANTIOQUIA_BOUNDS.minLongitude &&
    longitude <=
      ANTIOQUIA_BOUNDS.maxLongitude
  );
}

function findNearestCoverageZone(
  latitude,
  longitude
) {
  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude)
  ) {
    return null;
  }

  return COVERAGE_ZONES.map((zone) => ({
    zone,
    distanceKm: calculateDistanceKm(
      latitude,
      longitude,
      zone.latitude,
      zone.longitude
    ),
  }))
    .sort(
      (a, b) =>
        a.distanceKm - b.distanceKm
    )[0] || null;
}

function getCoverageStatus(
  latitude,
  longitude
) {
  const nearest =
    findNearestCoverageZone(
      latitude,
      longitude
    );
  const inAntioquia =
    isWithinAntioquiaBounds(
      latitude,
      longitude
    );

  return {
    enabled: inAntioquia,
    department: inAntioquia
      ? "Antioquia"
      : "Fuera de Antioquia",
    message: inAntioquia
      ? "Parchar esta activo en Antioquia."
      : "Parchar inicia en Antioquia. Aun no esta habilitada fuera de Antioquia, pero puedes explorar municipios antioquenos mientras llegamos a tu zona.",
    nearestZone: nearest
      ? {
          ...publicCoverageZone(
            nearest.zone
          ),
          distanceKm: Number(
            nearest.distanceKm.toFixed(2)
          ),
        }
      : null,
  };
}

function findAdvisorForBusiness(
  business,
  advisors
) {
  const latitude = Number(
    business.latitude
  );
  const longitude = Number(
    business.longitude
  );
  const city = normalizeCategory(
    business.city
  );

  const candidates = advisors
    .map((advisor) => {
      const zone = getCoverageZoneBySlug(
        advisor.zone_slug
      );

      if (!zone) {
        return null;
      }

      const distanceKm =
        Number.isFinite(latitude) &&
        Number.isFinite(longitude)
          ? calculateDistanceKm(
              latitude,
              longitude,
              zone.latitude,
              zone.longitude
            )
          : Number.POSITIVE_INFINITY;
      const cityMatch =
        city &&
        normalizeCategory(
          zone.municipality
        ) === city;

      if (
        !cityMatch &&
        distanceKm > zone.radiusKm
      ) {
        return null;
      }

      return {
        advisor,
        distanceKm,
        cityMatch,
      };
    })
    .filter(Boolean)
    .sort((a, b) => {
      if (a.cityMatch !== b.cityMatch) {
        return a.cityMatch ? -1 : 1;
      }

      return a.distanceKm - b.distanceKm;
    });

  const selected =
    candidates[0]?.advisor ||
    advisors.find(
      (advisor) => !advisor.zone_slug
    ) ||
    null;

  return selected
    ? {
        id: selected.id,
        username: selected.username,
        displayName:
          selected.display_name ||
          selected.username,
        zoneSlug:
          selected.zone_slug || "",
        zoneLabel:
          selected.zone_label || "",
      }
    : null;
}

async function getAdvisorRows() {
  const result = await pool.query(`
    SELECT
      id,
      username,
      display_name,
      zone_slug,
      zone_label
    FROM staff_users
    WHERE
      role = 'asesor'
      AND active = TRUE
    ORDER BY display_name ASC
  `);

  return result.rows;
}

async function logAdvisorActivity({
  staffAuth,
  actionType,
  entityType,
  entityId,
  zoneSlug = "",
  zoneLabel = "",
  notes = "",
}) {
  if (
    !staffAuth?.staff ||
    staffAuth.staff.role !== "asesor"
  ) {
    return;
  }

  try {
    await pool.query(
      `
      INSERT INTO advisor_activity_log (
        staff_user_id,
        staff_username,
        action_type,
        entity_type,
        entity_id,
        zone_slug,
        zone_label,
        notes
      )
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
      `,
      [
        staffAuth.staff.id,
        staffAuth.staff.username,
        actionType,
        entityType,
        Number(entityId) || null,
        zoneSlug,
        zoneLabel,
        notes,
      ]
    );
  } catch (error) {
    console.warn(
      "No se pudo registrar actividad de asesor:",
      error.message
    );
  }
}

async function getAdvisorStatsMap() {
  const result = await pool.query(`
    SELECT
      staff_username,
      action_type,
      created_at
    FROM advisor_activity_log
  `);
  const map = new Map();
  const weekAgo =
    Date.now() -
    7 * 24 * 60 * 60 * 1000;

  for (const row of result.rows) {
    const username =
      row.staff_username || "";

    if (!username) {
      continue;
    }

    const stats =
      map.get(username) || {
        total: 0,
        week: 0,
        approveBusiness: 0,
        rejectBusiness: 0,
        adRequests: 0,
        reviews: 0,
      };
    stats.total += 1;

    const createdAt = new Date(
      row.created_at || ""
    ).getTime();

    if (
      Number.isFinite(createdAt) &&
      createdAt >= weekAgo
    ) {
      stats.week += 1;
    }

    if (
      row.action_type ===
      "approve_business"
    ) {
      stats.approveBusiness += 1;
    } else if (
      row.action_type ===
      "reject_business"
    ) {
      stats.rejectBusiness += 1;
    } else if (
      row.action_type ===
      "resolve_ad_request"
    ) {
      stats.adRequests += 1;
    } else if (
      row.action_type ===
      "remove_review"
    ) {
      stats.reviews += 1;
    }

    map.set(username, stats);
  }

  return map;
}

function normalizeExternalUrl(value) {
  const raw = cleanText(value);

  if (!raw) {
    return "";
  }

  try {
    const url = new URL(raw);
    return ["http:", "https:"].includes(
      url.protocol
    )
      ? url.toString()
      : null;
  } catch {
    return null;
  }
}

function normalizeAdCreativeType(value) {
  return cleanText(value) ===
    "template"
    ? "template"
    : "media";
}

function normalizeAdTemplateStyle(value) {
  const normalized = cleanText(
    value
  ).toLowerCase();

  return AD_TEMPLATE_STYLES.has(
    normalized
  )
    ? normalized
    : "spotlight";
}

function normalizeHexColor(value) {
  const raw = cleanText(value);

  return /^#[0-9a-f]{6}$/i.test(raw)
    ? raw.toLowerCase()
    : "#ff8d38";
}

function normalizeCategory(
  rawValue
) {
  return String(rawValue || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(
      /[\u0300-\u036f]/g,
      ""
    );
}

function normalizeOpenSiteType(
  rawValue
) {
  const normalized =
    normalizeCategory(rawValue);

  return ALLOWED_SITE_TYPES.has(
    normalized
  )
    ? normalized
    : "";
}

function cleanTags(value) {
  return cleanText(value)
    .split(/[,\n]+/)
    .map((tag) =>
      cleanLimitedText(tag, 32)
    )
    .filter(Boolean)
    .slice(0, 8)
    .join(", ");
}

function normalizePhone(
  value
) {
  return String(value || "")
    .replace(/[^0-9]/g, "")
    .trim();
}

function parseClientIdentifier(
  rawValue
) {
  const identifier =
    cleanText(rawValue);

  if (!identifier) {
    return null;
  }

  if (identifier.includes("@")) {
    return {
      type: "email",
      value:
        identifier.toLowerCase(),
    };
  }

  const phone =
    normalizePhone(
      identifier
    );

  if (!phone) {
    return null;
  }

  return {
    type: "phone",
    value: phone,
  };
}

function hashPassword(
  password
) {
  const salt = randomBytes(
    16
  ).toString("hex");
  const hash = scryptSync(
    password,
    salt,
    64
  ).toString("hex");
  return `${salt}:${hash}`;
}

function verifyPassword(
  password,
  stored
) {
  const parts =
    String(stored || "").split(
      ":"
    );

  if (parts.length !== 2) {
    return false;
  }

  const [salt, hashHex] =
    parts;

  if (!salt || !hashHex) {
    return false;
  }

  const computed =
    scryptSync(
      password,
      salt,
      64
    );

  const expected =
    Buffer.from(
      hashHex,
      "hex"
    );

  if (
    computed.length !==
    expected.length
  ) {
    return false;
  }

  return timingSafeEqual(
    computed,
    expected
  );
}

function hashToken(token) {
  return createHash("sha256")
    .update(String(token))
    .digest("hex");
}

function getRequestVisitorKey(
  req,
  providedKey
) {
  const cleaned =
    cleanLimitedText(
      providedKey,
      100
    );

  if (cleaned) {
    return cleaned;
  }

  const forwardedFor = String(
    req.headers[
      "x-forwarded-for"
    ] || ""
  )
    .split(",")[0]
    .trim();
  const remoteAddress =
    req.socket?.remoteAddress ||
    "";
  const userAgent =
    req.headers[
      "user-agent"
    ] || "";

  return `anon-${createHash(
    "sha256"
  )
    .update(
      `${forwardedFor || remoteAddress}|${userAgent}`
    )
    .digest("hex")
    .slice(0, 40)}`;
}

function parseBearerToken(
  req
) {
  const authHeader =
    req.headers.authorization ||
    "";

  if (
    authHeader.startsWith(
      "Bearer "
    )
  ) {
    return authHeader
      .slice(7)
      .trim();
  }

  return cleanText(
    req.headers[
      "x-client-token"
    ]
  );
}

function validateLatitude(
  value
) {
  const lat = Number(value);
  if (
    !Number.isFinite(lat) ||
    lat < -90 ||
    lat > 90
  ) {
    return null;
  }
  return lat;
}

function validateLongitude(
  value
) {
  const lng = Number(value);
  if (
    !Number.isFinite(lng) ||
    lng < -180 ||
    lng > 180
  ) {
    return null;
  }
  return lng;
}

function readPublicPath(
  urlPathname
) {
  const pathToUse =
    urlPathname === "/"
      ? "/loading.html"
      : urlPathname;

  const resolved =
    path.resolve(
      PUBLIC_DIR,
      `.${pathToUse}`
    );

  if (
    resolved === PUBLIC_DIR ||
    resolved.startsWith(
      `${PUBLIC_DIR}${path.sep}`
    )
  ) {
    return resolved;
  }

  return null;
}

function sendJson(
  res,
  statusCode,
  payload
) {
  const body = JSON.stringify(
    payload
  );

  res.writeHead(statusCode, {
    "Content-Type":
      "application/json; charset=utf-8",
    "Cache-Control":
      "no-store, no-cache, must-revalidate",
    "Content-Length":
      Buffer.byteLength(body),
  });

  res.end(body);
}

function sendFile(
  res,
  absolutePath,
  extraHeaders = {}
) {
  if (
    !absolutePath ||
    !fs.existsSync(
      absolutePath
    )
  ) {
    res.writeHead(404, {
      "Content-Type":
        "text/plain; charset=utf-8",
    });
    res.end("Not found");
    return;
  }

  const ext = path
    .extname(absolutePath)
    .toLowerCase();
  const contentType =
    MIME_TYPES[ext] ||
    "application/octet-stream";

  const headers = {
    "Content-Type": contentType,
    ...extraHeaders,
  };

  if (
    [".css", ".html", ".js"].includes(
      ext
    )
  ) {
    headers["Cache-Control"] =
      "no-cache";
  }

  if (
    path.basename(absolutePath) ===
    "service-worker.js"
  ) {
    headers["Cache-Control"] =
      "no-store, no-cache, must-revalidate";
  }

  res.writeHead(200, headers);
  fs.createReadStream(
    absolutePath
  ).pipe(res);
}

function sendManifestJson(
  res,
  brand
) {
  const iconSrc =
    brand.appIconIsCustom
      ? "/api/brand/app-icon"
      : DEFAULT_BRAND_APP_ICON_PATH;
  const iconType =
    brand.appIconType ||
    "image/png";
  const manifest = {
    name: "Parchar",
    short_name: "Parchar",
    description:
      "Descubre lugares cercanos y comparte planes recomendados.",
    id: "/",
    start_url:
      "/index.html?source=pwa",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#140228",
    theme_color: "#3d146d",
    lang: "es-CO",
    categories: [
      "travel",
      "food",
      "lifestyle",
    ],
    prefer_related_applications: false,
    icons: [
      {
        src: iconSrc,
        sizes: "192x192",
        type: iconType,
        purpose: "any",
      },
      {
        src: iconSrc,
        sizes: "512x512",
        type: iconType,
        purpose: "any",
      },
      {
        src: iconSrc,
        sizes: "192x192",
        type: iconType,
        purpose: "maskable",
      },
      {
        src: iconSrc,
        sizes: "512x512",
        type: iconType,
        purpose: "maskable",
      },
    ],
  };
  const body = JSON.stringify(
    manifest,
    null,
    2
  );

  res.writeHead(200, {
    "Content-Type":
      "application/manifest+json; charset=utf-8",
    "Cache-Control":
      "no-store, no-cache, must-revalidate",
    "Content-Length":
      Buffer.byteLength(body),
  });
  res.end(body);
}

function resolveLocalAssetPath(
  assetPath,
  fallbackPath
) {
  const raw =
    cleanText(assetPath) ||
    fallbackPath;

  if (/^https?:\/\//i.test(raw)) {
    return raw;
  }

  const pathname =
    raw.startsWith("/")
      ? raw
      : fallbackPath;

  if (
    pathname.startsWith("/uploads/")
  ) {
    const relativeUploadPath =
      decodeURIComponent(
        pathname.replace(
          /^\/uploads\//,
          ""
        )
      );
    const uploadPath =
      path.resolve(
        UPLOADS_DIR,
        relativeUploadPath
      );

    if (
      uploadPath !== UPLOADS_DIR &&
      uploadPath.startsWith(
        `${UPLOADS_DIR}${path.sep}`
      )
    ) {
      return uploadPath;
    }

    return readPublicPath(
      fallbackPath
    );
  }

  return readPublicPath(pathname);
}

async function sendBrandAppIcon(res) {
  const brand =
    await getBrandSettings();
  const resolved =
    resolveLocalAssetPath(
      brand.appIconPath,
      DEFAULT_BRAND_APP_ICON_PATH
    );

  if (
    typeof resolved === "string" &&
    /^https?:\/\//i.test(resolved)
  ) {
    res.writeHead(302, {
      Location: resolved,
      "Cache-Control":
        "no-store, no-cache, must-revalidate",
    });
    res.end();
    return;
  }

  sendFile(res, resolved, {
    "Cache-Control":
      "no-store, no-cache, must-revalidate",
  });
}

function safeDownloadFilename(
  value,
  fallback = "documento.pdf"
) {
  const ext = path
    .extname(fallback)
    .toLowerCase();
  const base = safeUploadSegment(
    String(value || fallback).replace(
      /\.[a-z0-9]+$/i,
      ""
    )
  );

  return `${base}${ext || ".pdf"}`;
}

function sendLocalDocument(
  res,
  absolutePath,
  filename
) {
  if (
    !absolutePath ||
    !fs.existsSync(
      absolutePath
    )
  ) {
    sendJson(res, 404, {
      error:
        "Documento no encontrado.",
    });
    return;
  }

  res.writeHead(200, {
    "Content-Type":
      "application/pdf",
    "Content-Disposition": `attachment; filename="${safeDownloadFilename(
      filename
    )}"`,
    "Cache-Control":
      "private, no-store",
  });
  fs.createReadStream(
    absolutePath
  ).pipe(res);
}

async function sendRemoteDocument(
  res,
  documentUrl,
  filename
) {
  const response = await fetch(
    documentUrl
  );

  if (!response.ok) {
    sendJson(res, 404, {
      error:
        "Documento no disponible.",
    });
    return;
  }

  const bytes = Buffer.from(
    await response.arrayBuffer()
  );

  res.writeHead(200, {
    "Content-Type":
      "application/pdf",
    "Content-Disposition": `attachment; filename="${safeDownloadFilename(
      filename
    )}"`,
    "Cache-Control":
      "private, no-store",
    "Content-Length": bytes.length,
  });
  res.end(bytes);
}

async function parseJsonBody(
  req
) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  const raw = Buffer.concat(
    chunks
  ).toString();
  if (!raw) {
    return {};
  }
  return JSON.parse(raw);
}

function runMiddleware(
  req,
  res,
  fn
) {
  return new Promise(
    (resolve, reject) => {
      fn(
        req,
        res,
        (result) => {
          if (
            result instanceof
            Error
          ) {
            reject(result);
            return;
          }
          resolve(result);
        }
      );
    }
  );
}

function extensionFromMime(
  mimetype
) {
  const known = {
    "application/pdf": ".pdf",
    "image/gif": ".gif",
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "video/mp4": ".mp4",
    "video/quicktime": ".mov",
    "video/webm": ".webm",
  };

  return (
    known[mimetype] || ""
  );
}

function mimeFromExtension(ext) {
  const extension =
    cleanText(ext).toLowerCase();
  const known = {
    ".gif": "image/gif",
    ".jpeg": "image/jpeg",
    ".jpg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
    ".mp4": "video/mp4",
    ".mov": "video/quicktime",
    ".webm": "video/webm",
  };

  return known[extension] || "";
}

function getUploadMime(file) {
  if (!file) {
    return "";
  }

  const mimetype =
    cleanText(file.mimetype)
      .toLowerCase();
  const extensionMime =
    mimeFromExtension(
      path.extname(
        file.originalname || ""
      )
    );

  if (
    !mimetype ||
    mimetype ===
      "application/octet-stream"
  ) {
    return extensionMime;
  }

  return mimetype;
}

function hasAllowedUploadType(
  file,
  allowedTypes
) {
  const mimetype =
    getUploadMime(file);
  const extensionMime =
    mimeFromExtension(
      path.extname(
        file?.originalname || ""
      )
    );

  return (
    allowedTypes.has(mimetype) ||
    allowedTypes.has(extensionMime)
  );
}

function safeUploadSegment(
  value
) {
  return (
    cleanText(value)
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "") ||
    "archivo"
  );
}

function safeUploadFolder(
  folder
) {
  return cleanText(folder || "files")
    .split(/[\\/]+/)
    .map(safeUploadSegment)
    .join("/");
}

function isPdfDocument(file) {
  if (!file) {
    return false;
  }

  return (
    ALLOWED_DOCUMENT_TYPES.has(
      file.mimetype
    ) ||
    path
      .extname(
        file.originalname || ""
      )
      .toLowerCase() === ".pdf"
  );
}

function isAllowedReviewVideo(file) {
  if (!file) {
    return false;
  }

  const mimetype = String(
    file.mimetype || ""
  ).toLowerCase();
  const ext = path
    .extname(
      file.originalname || ""
    )
    .toLowerCase();

  return (
    Array.from(
      ALLOWED_REVIEW_VIDEO_TYPES
    ).some((type) =>
      mimetype.startsWith(type)
    ) ||
    [".mp4", ".webm", ".mov"].includes(
      ext
    )
  );
}

function buildUploadFileName(file) {
  const originalName =
    file.originalname || "archivo";
  const ext =
    path
      .extname(originalName)
      .toLowerCase() ||
    extensionFromMime(
      file.mimetype
    ) ||
    ".bin";
  const baseName =
    safeUploadSegment(
      path.basename(
        originalName,
        ext
      )
    );

  return `${Date.now()}-${randomBytes(
    4
  ).toString("hex")}-${baseName}${ext}`;
}

function buildPublicStorageUrl(key) {
  return `${R2_PUBLIC_BASE_URL}/${key
    .split("/")
    .map((part) =>
      encodeURIComponent(part)
    )
    .join("/")}`;
}

async function saveR2Upload(
  file,
  options = {}
) {
  const folder =
    safeUploadFolder(
      options.folder
    );
  const fileName =
    buildUploadFileName(file);
  const key =
    `${folder}/${fileName}`;

  await r2Client.send(
    new PutObjectCommand({
      Bucket: R2_BUCKET,
      Key: key,
      Body: file.buffer,
      ContentType:
        file.mimetype ||
        "application/octet-stream",
      ContentLength:
        file.size ||
        file.buffer.length,
      CacheControl:
        "public, max-age=31536000, immutable",
      Metadata: {
        originalName:
          safeUploadSegment(
            path.basename(
              file.originalname ||
                "archivo"
            )
          ),
      },
    })
  );

  return {
    secure_url:
      buildPublicStorageUrl(key),
    storage_provider: "r2",
    key,
  };
}

async function saveLocalUpload(
  file,
  options = {}
) {
  const folder =
    safeUploadFolder(
      options.folder
    );
  const fileName =
    buildUploadFileName(file);
  const targetDir =
    path.resolve(
      UPLOADS_DIR,
      folder
    );

  if (
    targetDir !== UPLOADS_DIR &&
    !targetDir.startsWith(
      `${UPLOADS_DIR}${path.sep}`
    )
  ) {
    throw new Error(
      "Ruta de archivo invalida."
    );
  }

  fs.mkdirSync(targetDir, {
    recursive: true,
  });

  fs.writeFileSync(
    path.join(targetDir, fileName),
    file.buffer
  );

  return {
    secure_url: `/uploads/${folder}/${fileName}`,
  };
}

async function uploadFileToStorage(
  file,
  options
) {
  if (USE_R2) {
    return saveR2Upload(
      file,
      options
    );
  }

  if (
    ACTIVE_STORAGE_DRIVER === "local"
  ) {
    return saveLocalUpload(
      file,
      options
    );
  }

  if (!USE_CLOUDINARY) {
    throw new Error(
      "No hay almacenamiento de archivos configurado."
    );
  }

  return new Promise(
    (resolve, reject) => {
      cloudinary.uploader
        .upload_stream(
          options,
          (
            error,
            result
          ) => {
            if (error) {
              reject(error);
              return;
            }
            resolve(result);
          }
        )
        .end(file.buffer);
    }
  );
}

async function getClientFromToken(
  token
) {
  if (!token) {
    return null;
  }

  const tokenHash =
    hashToken(token);

  const result =
    await pool.query(
      `
      SELECT
        c.id,
        c.full_name AS "fullName",
        c.email,
        c.phone
      FROM client_sessions s
      JOIN clients c
        ON c.id = s.client_id
      WHERE
        s.token_hash = $1
        AND s.expires_at > NOW()
      LIMIT 1
      `,
      [tokenHash]
    );

  return (
    result.rows[0] || null
  );
}

async function requireClientAuth(
  req,
  res
) {
  const token =
    parseBearerToken(req);

  const client =
    await getClientFromToken(
      token
    );

  if (!client) {
    sendJson(res, 401, {
      error:
        "Debes iniciar sesion como cliente.",
    });
    return null;
  }

  return {
    token,
    client,
  };
}

async function getStaffFromToken(token) {
  if (!token) {
    return null;
  }

  const result = await pool.query(
    `
    SELECT
      u.id,
      u.username,
      u.display_name AS "displayName",
      u.role
    FROM staff_sessions s
    JOIN staff_users u
      ON u.id = s.staff_user_id
    WHERE
      s.token_hash = $1
      AND s.expires_at > NOW()
      AND u.active = TRUE
    LIMIT 1
    `,
    [hashToken(token)]
  );

  return result.rows[0] || null;
}

async function requireStaffAuth(
  req,
  res
) {
  const token = parseBearerToken(req);
  const staff = await getStaffFromToken(
    token
  );

  if (!staff) {
    sendJson(res, 401, {
      error:
        "Debes iniciar sesion como personal de Parchar.",
    });
    return null;
  }

  return {
    token,
    staff,
  };
}

function requireStaffRole(
  auth,
  res,
  roles
) {
  if (
    auth &&
    roles.includes(auth.staff.role)
  ) {
    return true;
  }

  sendJson(res, 403, {
    error:
      "Tu perfil no tiene permiso para esta accion.",
  });
  return false;
}

function normalizeOpenSiteRow(row) {
  return {
    id: row.id,
    name: row.name,
    siteType:
      row.site_type || "",
    description:
      row.description || "",
    address: row.address || "",
    city: row.city || "",
    latitude: Number(
      row.latitude
    ),
    longitude: Number(
      row.longitude
    ),
    tags:
      row.tags || "",
    mediaPath:
      row.media_path || "",
    mediaType:
      row.media_type || "",
    status:
      row.status || "activo",
    createdBy:
      row.created_by || "",
    updatedBy:
      row.updated_by || "",
    createdAt:
      row.created_at || null,
    updatedAt:
      row.updated_at || null,
  };
}

function readOpenSitePayload(body) {
  const name =
    cleanLimitedText(
      body.name,
      140
    );
  const siteType =
    normalizeOpenSiteType(
      body.siteType ||
        body.site_type
    );
  const description =
    cleanLimitedText(
      body.description,
      420
    );
  const address =
    cleanLimitedText(
      body.address,
      180
    );
  const city =
    cleanLimitedText(
      body.city,
      120
    );
  const latitude =
    validateLatitude(
      body.latitude
    );
  const longitude =
    validateLongitude(
      body.longitude
    );
  const tags =
    cleanTags(body.tags);
  const status =
    cleanText(body.status) ===
    "pausado"
      ? "pausado"
      : "activo";

  return {
    name,
    siteType,
    description,
    address,
    city,
    latitude,
    longitude,
    tags,
    status,
  };
}

function validateOpenSitePayload(
  payload
) {
  if (
    !payload.name ||
    !payload.siteType ||
    !payload.description ||
    !payload.city ||
    payload.latitude === null ||
    payload.longitude === null
  ) {
    return "Completa nombre, tipo, descripcion, ciudad y coordenadas del sitio.";
  }

  return "";
}

function parseWikidataPoint(
  value
) {
  const match = String(value || "").match(
    /Point\((-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)\)/
  );

  if (!match) {
    return null;
  }

  return {
    longitude: Number(match[1]),
    latitude: Number(match[2]),
  };
}

function toRadians(value) {
  return (Number(value) * Math.PI) / 180;
}

function calculateDistanceKm(
  fromLatitude,
  fromLongitude,
  toLatitude,
  toLongitude
) {
  const earthRadiusKm = 6371;
  const deltaLat =
    toRadians(toLatitude - fromLatitude);
  const deltaLng =
    toRadians(toLongitude - fromLongitude);
  const startLat =
    toRadians(fromLatitude);
  const endLat =
    toRadians(toLatitude);
  const a =
    Math.sin(deltaLat / 2) ** 2 +
    Math.cos(startLat) *
      Math.cos(endLat) *
      Math.sin(deltaLng / 2) ** 2;

  return (
    earthRadiusKm *
    2 *
    Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  );
}

function getWeatherIcon(
  code,
  isDay = true
) {
  if (code === 0) {
    return isDay ? "☀️" : "🌙";
  }

  if ([1, 2].includes(code)) {
    return isDay ? "🌤️" : "☁️";
  }

  if (code === 3) {
    return "☁️";
  }

  if ([45, 48].includes(code)) {
    return "🌫️";
  }

  if (
    [
      51, 53, 55, 56, 57, 61, 63, 65, 66, 67,
      80, 81, 82,
    ].includes(code)
  ) {
    return "🌧️";
  }

  if (
    [71, 73, 75, 77, 85, 86].includes(
      code
    )
  ) {
    return "❄️";
  }

  if ([95, 96, 99].includes(code)) {
    return "⛈️";
  }

  return "🌡️";
}

function getWeatherLabel(code) {
  if (code === 0) {
    return "despejado";
  }

  if ([1, 2].includes(code)) {
    return "parcialmente nublado";
  }

  if (code === 3) {
    return "nublado";
  }

  if ([45, 48].includes(code)) {
    return "neblina";
  }

  if ([51, 53, 55, 56, 57].includes(code)) {
    return "llovizna";
  }

  if (
    [61, 63, 65, 66, 67, 80, 81, 82].includes(
      code
    )
  ) {
    return "lluvia";
  }

  if (
    [71, 73, 75, 77, 85, 86].includes(
      code
    )
  ) {
    return "nieve";
  }

  if ([95, 96, 99].includes(code)) {
    return "tormenta";
  }

  return "clima disponible";
}

function rememberWeather(
  key,
  value
) {
  if (
    weatherCache.size >=
    WEATHER_CACHE_MAX_ITEMS
  ) {
    const firstKey =
      weatherCache.keys().next()
        .value;
    weatherCache.delete(firstKey);
  }

  weatherCache.set(key, {
    expiresAt:
      Date.now() +
      WEATHER_CACHE_TTL_MS,
    value,
  });
}

async function getCurrentWeather(
  latitude,
  longitude
) {
  const key = `${Number(latitude).toFixed(
    3
  )},${Number(longitude).toFixed(3)}`;
  const cached =
    weatherCache.get(key);

  if (
    cached &&
    cached.expiresAt > Date.now()
  ) {
    return cached.value;
  }

  const url =
    new URL(
      "https://api.open-meteo.com/v1/forecast"
    );
  url.searchParams.set(
    "latitude",
    String(latitude)
  );
  url.searchParams.set(
    "longitude",
    String(longitude)
  );
  url.searchParams.set(
    "current",
    "weather_code,is_day"
  );
  url.searchParams.set(
    "timezone",
    "auto"
  );
  url.searchParams.set(
    "forecast_days",
    "1"
  );

  const controller =
    new AbortController();
  const timer =
    setTimeout(
      () => controller.abort(),
      9000
    );

  try {
    const response = await fetch(
      url,
      {
        headers: {
          Accept:
            "application/json",
          "User-Agent":
            "ParcharApp/1.0",
        },
        signal:
          controller.signal,
      }
    );
    clearTimeout(timer);

    if (!response.ok) {
      throw new Error(
        "Clima no disponible."
      );
    }

    const data =
      await response.json();
    const code = Number(
      data.current?.weather_code
    );

    if (!Number.isFinite(code)) {
      throw new Error(
        "Clima no disponible."
      );
    }

    const isDay =
      Number(data.current?.is_day) !==
      0;
    const weather = {
      code,
      icon:
        getWeatherIcon(code, isDay),
      label:
        getWeatherLabel(code),
      isDay,
      observedAt:
        data.current?.time || null,
    };

    rememberWeather(key, weather);
    return weather;
  } catch (error) {
    clearTimeout(timer);
    throw error;
  }
}

function inferPuebliarSiteType(candidate) {
  const explicitType =
    normalizeOpenSiteType(
      candidate.siteType ||
        candidate.site_type
    );

  if (explicitType) {
    return explicitType;
  }

  const text =
    normalizeCategory(
      [
        candidate.name,
        candidate.summary,
        candidate.typeLabel,
        candidate.targetTypeLabel,
      ].join(" ")
    );

  if (
    /charco|rio|rios|quebrada|cascada|salto|balneario|pozo|agua|embalse/.test(
      text
    )
  ) {
    return "charco";
  }

  if (
    /mirador|cerro|alto|montana|piedra|panoram|vista/.test(
      text
    )
  ) {
    return "mirador";
  }

  if (/parque/.test(text)) {
    return "parque";
  }

  if (
    /naturaleza|reserva|bosque|paramo|paisaje|aventura|rural/.test(
      text
    )
  ) {
    return "naturaleza";
  }

  if (
    /ruta|rodada|carretera|sendero|camino/.test(
      text
    )
  ) {
    return "ruta_pueblo";
  }

  return "pueblo";
}

function getPuebliarTagsForType(siteType) {
  const tagsByType = {
    charco:
      "charco, agua, puebliar",
    mirador:
      "mirador, vista, puebliar",
    parque:
      "parque, puebliar, familia",
    naturaleza:
      "naturaleza, puebliar, ruta",
    ruta_pueblo:
      "ruta, puebliar, escapada",
    ruta_moto:
      "ruta, puebliar, moto",
    ruta_bici:
      "bici, ruta, puebliar",
    burgermaster:
      "burgermaster, hamburguesa, restaurante, evento",
    pueblo:
      "pueblo, puebliar, ruta",
  };

  return cleanTags(
    tagsByType[siteType] ||
      tagsByType.pueblo
  );
}

const BURGER_MASTER_SOURCE_URL =
  "https://tuliorecomienda.com/participantes-burger-master-medellin-y-antioquia/";
const OVERPASS_API_URL =
  "https://overpass-api.de/api/interpreter";
const NOMINATIM_SEARCH_URL =
  "https://nominatim.openstreetmap.org/search";
const IMPORT_FETCH_TIMEOUT_MS =
  12000;
const GEOCODE_DELAY_MS = 500;
const GEOCODE_FETCH_TIMEOUT_MS = 4500;
const GEOCODE_MAX_ATTEMPTS = 14;

const OPEN_SITE_IMPORT_SEEDS = {
  charcos: [
    {
      name: "Charcos de San Rafael",
      city: "San Rafael",
      query:
        "Charcos de San Rafael Antioquia Colombia",
      summary:
        "Zona reconocida por rios, pozos naturales y planes de agua cerca del Oriente antioqueno.",
    },
    {
      name: "Cascadas de San Carlos",
      city: "San Carlos",
      query:
        "Cascadas de San Carlos Antioquia Colombia",
      summary:
        "Destino natural con cascadas, rios y senderos para planes de agua y aventura.",
    },
    {
      name: "Rio Claro Reserva Natural",
      city: "Puerto Triunfo",
      query:
        "Reserva Natural Rio Claro Antioquia Colombia",
      summary:
        "Reserva natural con rio cristalino, senderos y actividades de naturaleza.",
    },
    {
      name: "Quebrada La Miel",
      city: "Caldas",
      query:
        "Quebrada La Miel Caldas Antioquia Colombia",
      summary:
        "Quebrada y zona natural usada para caminatas y planes de agua cerca del sur del Valle de Aburra.",
    },
  ],
  miradores: [
    {
      name: "Mirador Las Palmas",
      city: "Medellin",
      query:
        "Mirador Las Palmas Medellin Antioquia Colombia",
      summary:
        "Punto panoramico tradicional para ver Medellin y el Valle de Aburra.",
    },
    {
      name: "Cerro Nutibara",
      city: "Medellin",
      query:
        "Cerro Nutibara Medellin Antioquia Colombia",
      summary:
        "Cerro urbano con vista de la ciudad y acceso al Pueblito Paisa.",
    },
    {
      name: "Cerro El Volador",
      city: "Medellin",
      query:
        "Cerro El Volador Medellin Antioquia Colombia",
      summary:
        "Eco-parque urbano con senderos, zonas verdes y visuales amplias de Medellin.",
    },
    {
      name: "Mirador San Felix",
      city: "Bello",
      query:
        "Mirador San Felix Bello Antioquia Colombia",
      summary:
        "Zona alta reconocida por vista panoramica, parapente y planes de carretera.",
    },
    {
      name: "Piedra del Penol",
      city: "Guatape",
      query:
        "Piedra del Penol Guatape Antioquia Colombia",
      summary:
        "Mirador natural sobre el embalse de Guatape y uno de los puntos mas visitados del Oriente antioqueno.",
    },
  ],
  burgermaster: [
    {
      name: "Andes Burger - Laureles",
      city: "Medellin",
      address:
        "Avenida 74B #39-58, Laureles",
      summary:
        "Participante Burger Master Medellin y Antioquia. Revisa disponibilidad antes de ir.",
    },
    {
      name: "Inmerso - Avenida Las Vegas",
      city: "Medellin",
      address:
        "Carrera 48 #66B sur-07, Avenida Las Vegas",
      summary:
        "Participante Burger Master Medellin y Antioquia. Revisa disponibilidad antes de ir.",
    },
    {
      name: "Canibal - Sabaneta",
      city: "Sabaneta",
      address:
        "Calle 66 sur #43C-86",
      summary:
        "Participante Burger Master Medellin y Antioquia. Revisa disponibilidad antes de ir.",
    },
    {
      name: "Fixion Burger - Provenza",
      city: "Medellin",
      address:
        "Carrera 33 #7-135, Provenza, El Poblado",
      summary:
        "Participante Burger Master Medellin y Antioquia. Revisa disponibilidad antes de ir.",
    },
    {
      name: "The Vice Burger - Floresta",
      city: "Medellin",
      address:
        "Transversal 45D #84-47",
      summary:
        "Participante Burger Master Medellin y Antioquia. Revisa disponibilidad antes de ir.",
    },
    {
      name: "Rib Eye Parrilla & Bar - Envigado",
      city: "Envigado",
      address:
        "Carrera 38 #37 sur-35",
      summary:
        "Participante Burger Master Medellin y Antioquia. Revisa disponibilidad antes de ir.",
    },
    {
      name: "Sexy Burgers - Buenos Aires",
      city: "Medellin",
      address:
        "Calle 49 #29-35, Tranvia Bulevar, LC 307",
      summary:
        "Participante Burger Master Medellin y Antioquia. Revisa disponibilidad antes de ir.",
    },
    {
      name: "Raj Burger - Belen",
      city: "Medellin",
      address:
        "Calle 14 #70-20",
      summary:
        "Participante Burger Master Medellin y Antioquia. Revisa disponibilidad antes de ir.",
    },
  ],
};

function normalizeSiteImportMode(
  value
) {
  const mode =
    normalizeCategory(value);

  if (
    [
      "puebliar",
      "pueblo",
      "pueblos",
    ].includes(mode)
  ) {
    return "puebliar";
  }

  if (
    [
      "charco",
      "charcos",
    ].includes(mode)
  ) {
    return "charcos";
  }

  if (
    [
      "mirador",
      "miradores",
    ].includes(mode)
  ) {
    return "miradores";
  }

  if (
    [
      "burgermaster",
      "burger_master",
      "burger-master",
      "burger master",
    ].includes(mode)
  ) {
    return "burgermaster";
  }

  return "puebliar";
}

function getImportConfig(
  mode
) {
  const configs = {
    puebliar: {
      label: "destinos Puebliar",
      city: "Puebliar",
      siteType: "",
    },
    charcos: {
      label: "charcos",
      city: "Charcos",
      siteType: "charco",
    },
    miradores: {
      label: "miradores",
      city: "Miradores",
      siteType: "mirador",
    },
    burgermaster: {
      label:
        "restaurantes BurgerMaster",
      city: "BurgerMaster",
      siteType: "burgermaster",
    },
  };

  return configs[mode] ||
    configs.puebliar;
}

function decodeHtmlEntities(
  value
) {
  return String(value || "")
    .replace(/&#(\d+);/g, (_, code) =>
      String.fromCodePoint(
        Number(code)
      )
    )
    .replace(
      /&#x([0-9a-f]+);/gi,
      (_, code) =>
        String.fromCodePoint(
          parseInt(code, 16)
        )
    )
    .replace(/&aacute;/g, "a")
    .replace(/&eacute;/g, "e")
    .replace(/&iacute;/g, "i")
    .replace(/&oacute;/g, "o")
    .replace(/&uacute;/g, "u")
    .replace(/&ntilde;/g, "n")
    .replace(/&Aacute;/g, "A")
    .replace(/&Eacute;/g, "E")
    .replace(/&Iacute;/g, "I")
    .replace(/&Oacute;/g, "O")
    .replace(/&Uacute;/g, "U")
    .replace(/&Ntilde;/g, "N")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&nbsp;/g, " ");
}

function htmlToLines(html) {
  return decodeHtmlEntities(
    String(html || "")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|li|h\d)>/gi, "\n")
      .replace(/<[^>]+>/g, "\n")
  )
    .split(/\n+/)
    .map((line) =>
      cleanText(line)
    )
    .filter(Boolean);
}

async function fetchTextWithTimeout(
  url,
  options = {},
  timeoutMs = IMPORT_FETCH_TIMEOUT_MS
) {
  const controller =
    new AbortController();
  const timer =
    setTimeout(
      () => controller.abort(),
      timeoutMs
    );

  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!response.ok) {
      throw new Error(
        `No se pudo consultar ${url}`
      );
    }

    return await response.text();
  } catch (error) {
    clearTimeout(timer);
    throw error;
  }
}

function isPhoneLikeLine(value) {
  return /^\+?\d[\d\s().-]{6,}$/.test(
    cleanText(value)
  );
}

function isAddressLikeLine(value) {
  const normalized =
    normalizeCategory(value);

  return (
    /\d/.test(value) &&
    /(calle|carrera|avenida|transversal|trasversal|diagonal|circular|kilometro|cra|cll|cl|av|mall|centro comercial|cc)/.test(
      normalized
    )
  );
}

function inferBurgerMasterCity(
  sede,
  address
) {
  const text =
    normalizeCategory(
      `${sede} ${address}`
    );
  const cities = [
    "medellin",
    "envigado",
    "sabaneta",
    "bello",
    "itagui",
    "rionegro",
    "guarne",
    "marinilla",
    "la ceja",
    "el carmen de viboral",
    "caldas",
    "girardota",
    "copacabana",
    "caucasia",
  ];

  const found =
    cities.find((city) =>
      text.includes(city)
    );

  if (!found) {
    return "Medellin";
  }

  return found
    .split(" ")
    .map(
      (part) =>
        part.charAt(0).toUpperCase() +
        part.slice(1)
    )
    .join(" ");
}

function parseBurgerMasterCandidates(
  html,
  limit
) {
  const matches = [
    ...String(html || "").matchAll(
      /<h2[^>]*>([\s\S]*?)<\/h2>/gi
    ),
  ];
  const ignoredHeadings =
    new Set([
      "participantes burger master 2026 medellin y antioquia",
      "acceso rapido",
      "medellin",
      "rionegro",
      "guarne",
      "marinilla",
      "carmen de viboral",
      "la ceja",
      "caldas",
      "girardota",
      "copacabana",
      "caucasia",
    ]);
  const candidates = [];

  for (let index = 0; index < matches.length; index += 1) {
    const title = cleanLimitedText(
      htmlToLines(
        matches[index][1]
      )[0] || "",
      100
    );
    const key =
      normalizeCategory(title);

    if (
      !title ||
      ignoredHeadings.has(key)
    ) {
      continue;
    }

    const start =
      matches[index].index +
      matches[index][0].length;
    const end =
      index + 1 < matches.length
        ? matches[index + 1].index
        : html.length;
    const section =
      html.slice(start, end);
    const lines =
      htmlToLines(section);
    const descriptionIndex =
      lines.findIndex((line) =>
        normalizeCategory(line) ===
        "descripcion"
      );
    const burgerCopy =
      descriptionIndex >= 0
        ? cleanLimitedText(
            lines[
              descriptionIndex + 1
            ],
            150
          )
        : "";

    for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
      const sedeMatch =
        lines[lineIndex].match(
          /^Sede:\s*(.+)$/i
        );

      if (!sedeMatch) {
        continue;
      }

      const sede =
        cleanLimitedText(
          sedeMatch[1],
          70
        );
      let address = "";

      for (
        let nextIndex =
          lineIndex + 1;
        nextIndex < lines.length;
        nextIndex += 1
      ) {
        const candidateLine =
          lines[nextIndex];

        if (
          /^Sede:/i.test(
            candidateLine
          )
        ) {
          break;
        }

        if (
          isPhoneLikeLine(
            candidateLine
          )
        ) {
          continue;
        }

        if (
          isAddressLikeLine(
            candidateLine
          )
        ) {
          address =
            cleanLimitedText(
              candidateLine,
              160
            );
          break;
        }
      }

      if (!address) {
        continue;
      }

      const city =
        inferBurgerMasterCity(
          sede,
          address
        );
      candidates.push({
        name:
          sede &&
          !normalizeCategory(title)
            .includes(
              normalizeCategory(sede)
            )
            ? `${title} - ${sede}`
            : title,
        siteType: "burgermaster",
        city,
        address,
        summary:
          `Participante Burger Master 2026 en ${city}.` +
          (burgerCopy
            ? ` Propuesta: ${burgerCopy}`
            : " Revisa disponibilidad antes de ir."),
        tags:
          "burgermaster, hamburguesa, restaurante, evento",
        source: "tulio",
      });

      if (
        candidates.length >=
        limit * 3
      ) {
        return candidates;
      }
    }
  }

  return candidates;
}

async function geocodeImportedCandidate(
  candidate
) {
  if (
    validateLatitude(
      candidate.latitude
    ) !== null &&
    validateLongitude(
      candidate.longitude
    ) !== null
  ) {
    return candidate;
  }

  const query =
    candidate.query ||
    [
      candidate.name,
      candidate.address,
      candidate.city,
      "Antioquia Colombia",
    ]
      .filter(Boolean)
      .join(", ");

  if (!query) {
    return null;
  }

  const url =
    new URL(NOMINATIM_SEARCH_URL);
  url.searchParams.set(
    "format",
    "jsonv2"
  );
  url.searchParams.set(
    "limit",
    "1"
  );
  url.searchParams.set(
    "countrycodes",
    "co"
  );
  url.searchParams.set(
    "q",
    query
  );

  try {
    const text =
      await fetchTextWithTimeout(
        url.toString(),
        {
          headers: {
            Accept:
              "application/json",
            "User-Agent":
              "ParcharApp/1.0",
          },
        },
        GEOCODE_FETCH_TIMEOUT_MS
      );
    const data =
      JSON.parse(text);
    const first =
      Array.isArray(data)
        ? data[0]
        : null;

    if (!first) {
      return null;
    }

    const latitude =
      validateLatitude(
        first.lat
      );
    const longitude =
      validateLongitude(
        first.lon
      );

    if (
      latitude === null ||
      longitude === null
    ) {
      return null;
    }

    return {
      ...candidate,
      latitude,
      longitude,
      address:
        candidate.address ||
        cleanLimitedText(
          first.display_name,
          170
        ),
    };
  } catch {
    return null;
  }
}

async function resolveImportedCandidates(
  candidates,
  latitude,
  longitude,
  radiusKm,
  limit,
  minDistanceKm
) {
  const resolved = [];
  const seen = new Set();
  let geocodeAttempts = 0;

  for (const candidate of candidates) {
    const key =
      normalizeCategory(
        `${candidate.name} ${candidate.address || ""}`
      );

    if (
      !key ||
      seen.has(key)
    ) {
      continue;
    }

    seen.add(key);
    let candidateWithCoords =
      candidate;

    if (
      validateLatitude(
        candidate.latitude
      ) === null ||
      validateLongitude(
        candidate.longitude
      ) === null
    ) {
      if (
        geocodeAttempts >=
        GEOCODE_MAX_ATTEMPTS
      ) {
        continue;
      }

      geocodeAttempts += 1;
      candidateWithCoords =
        await geocodeImportedCandidate(
          candidate
        );
      if (
        geocodeAttempts <
        GEOCODE_MAX_ATTEMPTS
      ) {
        await new Promise((resolve) =>
          setTimeout(
            resolve,
            GEOCODE_DELAY_MS
          )
        );
      }
    }

    if (!candidateWithCoords) {
      continue;
    }

    const distanceKm =
      calculateDistanceKm(
        latitude,
        longitude,
        candidateWithCoords.latitude,
        candidateWithCoords.longitude
      );

    if (
      distanceKm < minDistanceKm ||
      distanceKm > radiusKm
    ) {
      continue;
    }

    resolved.push({
      ...candidateWithCoords,
      distanceKm,
    });

    if (resolved.length >= limit) {
      break;
    }
  }

  return resolved.sort(
    (a, b) =>
      a.distanceKm - b.distanceKm
  );
}

function getFallbackImportSeeds(
  mode
) {
  return (
    OPEN_SITE_IMPORT_SEEDS[
      mode
    ] || []
  ).map((seed) => ({
    ...seed,
    siteType:
      getImportConfig(mode)
        .siteType || seed.siteType,
    source: "base",
  }));
}

function overpassElementsToCandidates(
  elements,
  siteType
) {
  const candidates = [];

  for (const element of elements || []) {
    const tags =
      element.tags || {};
    const name =
      cleanLimitedText(
        tags.name ||
          tags.alt_name ||
          "",
        120
      );
    const latitude =
      validateLatitude(
        element.lat ||
          element.center?.lat
      );
    const longitude =
      validateLongitude(
        element.lon ||
          element.center?.lon
      );

    if (
      !name ||
      latitude === null ||
      longitude === null
    ) {
      continue;
    }

    const city =
      cleanLimitedText(
        tags["addr:city"] ||
          tags["is_in:city"] ||
          getImportConfig(
            siteType === "charco"
              ? "charcos"
              : "miradores"
          ).city,
        120
      );
    const address =
      cleanLimitedText(
        [
          tags["addr:street"],
          tags["addr:housenumber"],
        ]
          .filter(Boolean)
          .join(" "),
        180
      );

    candidates.push({
      name,
      siteType,
      latitude,
      longitude,
      city,
      address,
      summary:
        siteType === "charco"
          ? `${name} aparece como lugar de agua cercano. Revisa acceso, seguridad y estado antes de activarlo.`
          : `${name} aparece como mirador o punto panoramico cercano. Revisa acceso, seguridad y estado antes de activarlo.`,
      tags:
        getPuebliarTagsForType(
          siteType
        ),
      source: "openstreetmap",
    });
  }

  return candidates;
}

async function fetchOverpassImportCandidates(
  mode,
  latitude,
  longitude,
  radiusKm,
  limit,
  minDistanceKm
) {
  const siteType =
    mode === "charcos"
      ? "charco"
      : "mirador";
  const radiusMeters =
    Math.round(radiusKm * 1000);
  const queryLimit =
    Math.min(limit * 10, 120);
  const selector =
    mode === "charcos"
      ? '["name"~"charco|cascada|salto|balneario|rio|río|quebrada|pozo|embalse",i]'
      : '["tourism"="viewpoint"]';
  const nameSelector =
    mode === "miradores"
      ? '["name"~"mirador|cerro|alto|piedra|panoram|vista",i]'
      : selector;
  const query = `
[out:json][timeout:14];
(
  node(around:${radiusMeters},${latitude},${longitude})${selector};
  way(around:${radiusMeters},${latitude},${longitude})${selector};
  relation(around:${radiusMeters},${latitude},${longitude})${selector};
  node(around:${radiusMeters},${latitude},${longitude})${nameSelector};
  way(around:${radiusMeters},${latitude},${longitude})${nameSelector};
  relation(around:${radiusMeters},${latitude},${longitude})${nameSelector};
);
out center tags ${queryLimit};
`;

  const body =
    `data=${encodeURIComponent(
      query
    )}`;
  const text =
    await fetchTextWithTimeout(
      OVERPASS_API_URL,
      {
        method: "POST",
        headers: {
          "Content-Type":
            "application/x-www-form-urlencoded;charset=UTF-8",
          Accept:
            "application/json",
          "User-Agent":
            "ParcharApp/1.0",
        },
        body,
      },
      18000
    );
  const data =
    JSON.parse(text);

  return resolveImportedCandidates(
    overpassElementsToCandidates(
      data.elements,
      siteType
    ),
    latitude,
    longitude,
    radiusKm,
    limit,
    minDistanceKm
  );
}

async function fetchBurgerMasterCandidates(
  latitude,
  longitude,
  radiusKm,
  limit,
  minDistanceKm
) {
  const html =
    await fetchTextWithTimeout(
      BURGER_MASTER_SOURCE_URL,
      {
        headers: {
          Accept: "text/html",
          "User-Agent":
            "ParcharApp/1.0",
        },
      },
      15000
    );

  return resolveImportedCandidates(
    parseBurgerMasterCandidates(
      html,
      limit
    ),
    latitude,
    longitude,
    radiusKm,
    limit,
    minDistanceKm
  );
}

async function fetchImportCandidates(
  mode,
  latitude,
  longitude,
  radiusKm,
  limit,
  minDistanceKm
) {
  if (mode === "puebliar") {
    return fetchPuebliarCandidates(
      latitude,
      longitude,
      radiusKm,
      limit,
      minDistanceKm
    );
  }

  if (
    mode === "charcos" ||
    mode === "miradores"
  ) {
    return fetchOverpassImportCandidates(
      mode,
      latitude,
      longitude,
      radiusKm,
      limit,
      minDistanceKm
    );
  }

  if (mode === "burgermaster") {
    return fetchBurgerMasterCandidates(
      latitude,
      longitude,
      radiusKm,
      limit,
      minDistanceKm
    );
  }

  return [];
}

const PUEBLIAR_FALLBACK_TOWNS = [
  {
    name: "Guatape",
    latitude: 6.2326,
    longitude: -75.1587,
    summary:
      "Pueblo turistico reconocido por el embalse, el malecon, zocalos coloridos y la ruta hacia la Piedra del Penol.",
  },
  {
    name: "El Penol",
    latitude: 6.2181,
    longitude: -75.2435,
    summary:
      "Destino de embalse y miradores cercano a Guatape, usado para paseos de fin de semana y rutas panoramicas.",
  },
  {
    name: "Santa Fe de Antioquia",
    latitude: 6.5569,
    longitude: -75.8275,
    summary:
      "Pueblo patrimonial de clima calido, calles coloniales, hoteles, piscinas y el Puente de Occidente.",
  },
  {
    name: "Jardin",
    latitude: 5.599,
    longitude: -75.8198,
    summary:
      "Pueblo patrimonial cafetero con parque principal, balcones coloridos, miradores y planes de naturaleza.",
  },
  {
    name: "Jerico",
    latitude: 5.7921,
    longitude: -75.786,
    summary:
      "Pueblo patrimonial del Suroeste antioqueno, conocido por miradores, arquitectura tradicional y turismo religioso.",
  },
  {
    name: "El Retiro",
    latitude: 6.0586,
    longitude: -75.5031,
    summary:
      "Pueblo cercano al Oriente antioqueno, con planes de gastronomia, artesanias, parques y escapadas cortas.",
  },
  {
    name: "San Rafael",
    latitude: 6.2941,
    longitude: -75.0258,
    summary:
      "Destino natural con rios, charcos, cascadas y planes de agua para paseos desde Medellin.",
  },
  {
    name: "San Carlos",
    latitude: 6.1879,
    longitude: -74.9931,
    summary:
      "Municipio de rios, cascadas y naturaleza, recomendado para planes de charcos y turismo de aventura.",
  },
  {
    name: "San Jeronimo",
    latitude: 6.4436,
    longitude: -75.7286,
    summary:
      "Destino de clima calido, fincas, piscinas y planes familiares cerca del occidente de Medellin.",
  },
  {
    name: "Sopetran",
    latitude: 6.5017,
    longitude: -75.7467,
    summary:
      "Pueblo de clima calido cercano a San Jeronimo y Santa Fe de Antioquia, frecuente para descanso y fincas.",
  },
  {
    name: "Rionegro",
    latitude: 6.1552,
    longitude: -75.3737,
    summary:
      "Municipio del Oriente antioqueno con centro historico, restaurantes, comercio y rutas hacia pueblos cercanos.",
  },
  {
    name: "Marinilla",
    latitude: 6.1736,
    longitude: -75.3361,
    summary:
      "Pueblo del Oriente antioqueno con tradicion religiosa, comercio local y cercania a rutas turisticas.",
  },
  {
    name: "La Ceja",
    latitude: 6.0313,
    longitude: -75.4318,
    summary:
      "Municipio del Oriente antioqueno con parques, gastronomia y planes tranquilos de cercania.",
  },
  {
    name: "El Carmen de Viboral",
    latitude: 6.0824,
    longitude: -75.3351,
    summary:
      "Pueblo reconocido por ceramica artesanal, talleres, tiendas y planes culturales.",
  },
  {
    name: "Concepcion",
    latitude: 6.3948,
    longitude: -75.2582,
    summary:
      "Pueblo patrimonial de calles tradicionales, arquitectura colonial y ambiente tranquilo.",
  },
  {
    name: "Tamesis",
    latitude: 5.6647,
    longitude: -75.7134,
    summary:
      "Destino del Suroeste con montanas, rutas cafeteras, miradores y planes de naturaleza.",
  },
  {
    name: "Sonson",
    latitude: 5.7106,
    longitude: -75.3116,
    summary:
      "Pueblo tradicional del Oriente antioqueno con patrimonio, montanas y rutas culturales.",
  },
  {
    name: "Santa Rosa de Osos",
    latitude: 6.6474,
    longitude: -75.4603,
    summary:
      "Municipio del Norte antioqueno con clima frio, arquitectura religiosa y rutas hacia paisajes rurales.",
  },
  {
    name: "Belmira",
    latitude: 6.6058,
    longitude: -75.6664,
    summary:
      "Pueblo de clima frio y naturaleza, conocido por rutas hacia paramo y paisajes de montana.",
  },
  {
    name: "Entrerrios",
    latitude: 6.566,
    longitude: -75.5166,
    summary:
      "Municipio del Norte antioqueno con paisaje lechero, clima fresco y rutas rurales.",
  },
];

function getFallbackPuebliarCandidates(
  latitude,
  longitude,
  radiusKm,
  limit,
  minDistanceKm
) {
  const safeRadius = Math.min(
    Math.max(Number(radiusKm) || 90, 20),
    180
  );
  const safeLimit = Math.min(
    Math.max(Number(limit) || 12, 4),
    20
  );
  const safeMinDistance = Math.min(
    Math.max(Number(minDistanceKm) || 0, 0),
    safeRadius
  );

  return PUEBLIAR_FALLBACK_TOWNS.map(
    (town) => ({
      ...town,
      distanceKm:
        calculateDistanceKm(
          latitude,
          longitude,
          town.latitude,
          town.longitude
        ),
      articleUrl: "",
      source: "base",
    })
  )
    .filter(
      (town) =>
        town.distanceKm >=
          safeMinDistance &&
        town.distanceKm <=
          safeRadius
    )
    .sort(
      (a, b) =>
        a.distanceKm - b.distanceKm
    )
    .slice(0, safeLimit);
}

function wikiArticleToSummaryUrl(
  articleUrl
) {
  if (!articleUrl) {
    return "";
  }

  try {
    const url = new URL(articleUrl);
    const marker = "/wiki/";
    const index =
      url.pathname.indexOf(marker);

    if (index === -1) {
      return "";
    }

    const title =
      decodeURIComponent(
        url.pathname.slice(
          index + marker.length
        )
      );

    return `https://es.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
      title
    )}`;
  } catch {
    return "";
  }
}

async function fetchWikipediaExtract(
  articleUrl
) {
  const summaryUrl =
    wikiArticleToSummaryUrl(
      articleUrl
    );

  if (!summaryUrl) {
    return "";
  }

  try {
    const controller =
      new AbortController();
    const timer =
      setTimeout(
        () => controller.abort(),
        6000
      );
    const response = await fetch(
      summaryUrl,
      {
        headers: {
          "User-Agent":
            "ParcharApp/1.0",
        },
        signal:
          controller.signal,
      }
    );
    clearTimeout(timer);

    if (!response.ok) {
      return "";
    }

    const data =
      await response.json();
    return cleanLimitedText(
      data.extract || "",
      320
    );
  } catch {
    return "";
  }
}

async function fetchPuebliarCandidates(
  latitude,
  longitude,
  radiusKm,
  limit,
  minDistanceKm = 0
) {
  const safeRadius = Math.min(
    Math.max(Number(radiusKm) || 90, 20),
    180
  );
  const safeLimit = Math.min(
    Math.max(Number(limit) || 12, 4),
    20
  );
  const safeMinDistance = Math.min(
    Math.max(Number(minDistanceKm) || 0, 0),
    safeRadius
  );
  const queryLimit = Math.min(
    safeLimit * 12,
    180
  );
  const query = `
SELECT DISTINCT ?item ?itemLabel ?coord ?distance ?article WHERE {
  SERVICE wikibase:around {
    ?item wdt:P625 ?coord.
    bd:serviceParam wikibase:center "Point(${longitude} ${latitude})"^^geo:wktLiteral.
    bd:serviceParam wikibase:radius "${safeRadius}".
    bd:serviceParam wikibase:distance ?distance.
  }
  ?item wdt:P17 wd:Q739.
  ?item wdt:P31/wdt:P279* wd:Q15284.
  OPTIONAL {
    ?article schema:about ?item;
      schema:isPartOf <https://es.wikipedia.org/>.
  }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "es,en". }
}
ORDER BY ?distance
LIMIT ${queryLimit}
`;
  const url =
    `https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(
      query
    )}`;
  const controller =
    new AbortController();
  const timer =
    setTimeout(
      () => controller.abort(),
      9000
    );

  try {
    const response = await fetch(
      url,
      {
        headers: {
          Accept:
            "application/sparql-results+json",
          "User-Agent":
            "ParcharApp/1.0",
        },
        signal:
          controller.signal,
      }
    );
    clearTimeout(timer);

    if (!response.ok) {
      throw new Error(
        "No se pudo consultar Wikidata."
      );
    }

    const data =
      await response.json();
    const seen =
      new Set();
    const candidates = [];

    for (const binding of data
      ?.results?.bindings || []) {
      const name =
        cleanLimitedText(
          binding.itemLabel?.value,
          120
        );
      const coords =
        parseWikidataPoint(
          binding.coord?.value
        );
      const distanceKm =
        Number(
          binding.distance?.value
        );

      if (
        !name ||
        !coords ||
        !Number.isFinite(
          distanceKm
        ) ||
        distanceKm <
          safeMinDistance
      ) {
        continue;
      }

      const key =
        normalizeCategory(name);

      if (seen.has(key)) {
        continue;
      }

      seen.add(key);
      candidates.push({
        name,
        latitude:
          coords.latitude,
        longitude:
          coords.longitude,
        distanceKm,
        articleUrl:
          binding.article
            ?.value || "",
        source: "wikidata",
      });

      if (
        candidates.length >=
        safeLimit
      ) {
        break;
      }
    }

    return candidates;
  } catch (error) {
    clearTimeout(timer);
    throw error;
  }
}

async function uploadOpenSiteMedia(
  file
) {
  if (!file) {
    return null;
  }

  if (
    !ALLOWED_SITE_MEDIA_TYPES.has(
      file.mimetype || ""
    )
  ) {
    throw new Error(
      "El archivo del sitio debe ser JPG, PNG, WEBP, GIF, MP4, WEBM o MOV."
    );
  }

  if (
    file.size > SITE_MEDIA_MAX_BYTES
  ) {
    throw new Error(
      "El archivo del sitio no debe superar 50 MB."
    );
  }

  return uploadFileToStorage(
    file,
    {
      resource_type: "auto",
      folder: "parchar/sites",
    }
  );
}

function assertSqliteIdentifier(
  value
) {
  if (
    !/^[a-z_][a-z0-9_]*$/i.test(
      value
    )
  ) {
    throw new Error(
      "Identificador SQLite invalido."
    );
  }
}

async function sqliteTableExists(
  tableName
) {
  assertSqliteIdentifier(
    tableName
  );

  const result =
    await pool.query(
      `
      SELECT name
      FROM sqlite_master
      WHERE type = 'table'
        AND name = $1
      LIMIT 1
      `,
      [tableName]
    );

  return Boolean(
    result.rows.length
  );
}

async function ensureSqliteColumn(
  tableName,
  columnName,
  definition
) {
  assertSqliteIdentifier(
    tableName
  );
  assertSqliteIdentifier(
    columnName
  );

  const result =
    await pool.query(
      `PRAGMA table_info(${tableName})`
    );
  const exists =
    result.rows.some(
      (column) =>
        column.name ===
        columnName
    );

  if (exists) {
    return;
  }

  await pool.exec(
    `ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${definition}`
  );
}

async function normalizeSqliteClientPhones() {
  const result =
    await pool.query(`
      SELECT id, phone
      FROM clients
      WHERE phone_normalized IS NULL
         OR phone_normalized = ''
    `);

  for (const row of result.rows) {
    await pool.query(
      `
      UPDATE clients
      SET phone_normalized = $1
      WHERE id = $2
      `,
      [
        normalizePhone(row.phone),
        row.id,
      ]
    );
  }
}

async function migrateLegacyUsersToClients() {
  if (
    !(await sqliteTableExists(
      "users"
    ))
  ) {
    return;
  }

  const result =
    await pool.query(`
      SELECT
        u.full_name,
        u.email,
        u.phone,
        u.password_hash
      FROM users u
      WHERE NOT EXISTS (
        SELECT 1
        FROM clients c
        WHERE LOWER(c.email) = LOWER(u.email)
      )
    `);

  for (const user of result.rows) {
    await pool.query(
      `
      INSERT INTO clients (
        full_name,
        email,
        phone,
        phone_normalized,
        password_hash
      )
      VALUES ($1,$2,$3,$4,$5)
      `,
      [
        user.full_name,
        user.email,
        user.phone,
        normalizePhone(
          user.phone
        ),
        user.password_hash,
      ]
    );
  }
}

async function ensureStaffAccounts() {
  for (const account of DEFAULT_STAFF_ACCOUNTS) {
    const username =
      normalizeStaffUsername(
        account.username
      );

    if (
      !username ||
      !STAFF_ROLES.has(account.role)
    ) {
      continue;
    }

    const existing = await pool.query(
      `
      SELECT id
      FROM staff_users
      WHERE LOWER(username) = LOWER($1)
      LIMIT 1
      `,
      [username]
    );

    if (existing.rows.length) {
      continue;
    }

    await pool.query(
      `
      INSERT INTO staff_users (
        username,
        password_hash,
        display_name,
        role,
        active
      )
      VALUES ($1,$2,$3,$4,$5)
      `,
      [
        username,
        hashPassword(account.password),
        account.displayName,
        account.role,
        true,
      ]
    );
  }

  await resetAdminPasswordFromEnv();
}

async function resetAdminPasswordFromEnv() {
  const recoveryPassword =
    cleanText(
      process.env
        .PARCHAR_ADMIN_RESET_PASSWORD
    );

  if (!recoveryPassword) {
    return;
  }

  if (recoveryPassword.length < 8) {
    throw new Error(
      "PARCHAR_ADMIN_RESET_PASSWORD debe tener minimo 8 caracteres."
    );
  }

  const recoveryUsername =
    normalizeStaffUsername(
      process.env
        .PARCHAR_ADMIN_RESET_USERNAME ||
        process.env
          .PARCHAR_ADMIN_USERNAME ||
        "admin"
    );

  const existing = await pool.query(
    `
    SELECT id
    FROM staff_users
    WHERE LOWER(username) = LOWER($1)
    LIMIT 1
    `,
    [recoveryUsername]
  );

  if (existing.rows.length) {
    const staffId =
      existing.rows[0].id;

    await pool.query(
      `
      UPDATE staff_users
      SET
        password_hash = $1,
        role = 'admin',
        active = TRUE
      WHERE id = $2
      `,
      [
        hashPassword(
          recoveryPassword
        ),
        staffId,
      ]
    );

    await pool.query(
      `
      DELETE FROM staff_sessions
      WHERE staff_user_id = $1
      `,
      [staffId]
    );
  } else {
    await pool.query(
      `
      INSERT INTO staff_users (
        username,
        password_hash,
        display_name,
        role,
        active
      )
      VALUES ($1,$2,$3,$4,$5)
      `,
      [
        recoveryUsername,
        hashPassword(
          recoveryPassword
        ),
        "Administrador Parchar",
        "admin",
        true,
      ]
    );
  }

  console.warn(
    `Clave de admin reseteada desde PARCHAR_ADMIN_RESET_PASSWORD para ${recoveryUsername}. Retira esa variable despues de entrar.`
  );
}

async function ensureDefaultAdBanner() {
  const existing =
    await pool.query(`
      SELECT id
      FROM ad_banner_settings
      WHERE id = 1
      LIMIT 1
    `);

  if (existing.rows.length) {
    return;
  }

  await pool.query(
    `
    INSERT INTO ad_banner_settings (
      id,
      enabled,
      title,
      message,
      cta_label
    )
    VALUES ($1,$2,$3,$4,$5)
    `,
    [
      1,
      false,
      "Publicidad",
      "Espacio para aliados de Parchar",
      "Anunciar",
    ]
  );
}

async function ensureDefaultBrandSettings() {
  const existing =
    await pool.query(`
      SELECT id
      FROM brand_settings
      WHERE id = 1
      LIMIT 1
    `);

  if (existing.rows.length) {
    return;
  }

  await pool.query(
    `
    INSERT INTO brand_settings (
      id,
      home_logo_path,
      home_logo_type,
      app_icon_path,
      app_icon_type
    )
    VALUES ($1,$2,$3,$4,$5)
    `,
    [
      1,
      "",
      "",
      "",
      "",
    ]
  );
}

async function normalizeDefaultAdBannerState() {
  await pool.query(`
    UPDATE ad_banner_settings
    SET enabled = FALSE
    WHERE
      id = 1
      AND COALESCE(advertiser_name, '') = ''
      AND COALESCE(media_path, '') = ''
      AND COALESCE(target_url, '') = ''
      AND message = 'Espacio para aliados de Parchar'
  `);
}

async function initializeSqliteDatabase() {
  await pool.exec(`
    CREATE TABLE IF NOT EXISTS clients (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      phone TEXT NOT NULL,
      phone_normalized TEXT,
      password_hash TEXT NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
  `);

  await pool.exec(`
    CREATE TABLE IF NOT EXISTS client_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      client_id INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
      token_hash TEXT UNIQUE NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
  `);

  await pool.exec(`
    CREATE TABLE IF NOT EXISTS staff_users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      display_name TEXT NOT NULL,
      role TEXT NOT NULL,
      zone_slug TEXT,
      zone_label TEXT,
      active INTEGER DEFAULT 1,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
  `);

  await pool.exec(`
    CREATE TABLE IF NOT EXISTS staff_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      staff_user_id INTEGER NOT NULL REFERENCES staff_users(id) ON DELETE CASCADE,
      token_hash TEXT UNIQUE NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
  `);

  await pool.exec(`
    CREATE TABLE IF NOT EXISTS advisor_activity_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      staff_user_id INTEGER REFERENCES staff_users(id) ON DELETE SET NULL,
      staff_username TEXT NOT NULL,
      action_type TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id INTEGER,
      zone_slug TEXT,
      zone_label TEXT,
      notes TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
  `);

  await pool.exec(`
    CREATE TABLE IF NOT EXISTS businesses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      client_id INTEGER REFERENCES clients(id) ON DELETE SET NULL,
      owner_name TEXT NOT NULL,
      owner_email TEXT NOT NULL,
      owner_phone TEXT NOT NULL,
      owner_document TEXT,
      business_name TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      products TEXT NOT NULL,
      address TEXT NOT NULL,
      city TEXT NOT NULL,
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      social_link TEXT,
      rut_document TEXT,
      commerce_document TEXT,
      legal_acceptance INTEGER DEFAULT 0,
      video_path TEXT NOT NULL,
      video_seconds REAL NOT NULL,
      status TEXT DEFAULT 'pendiente',
      reviewed_by TEXT,
      reviewed_at TEXT,
      review_note TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
  `);

  await pool.exec(`
    CREATE TABLE IF NOT EXISTS ad_banner_settings (
      id INTEGER PRIMARY KEY,
      enabled INTEGER DEFAULT 0,
      title TEXT DEFAULT 'Publicidad',
      message TEXT DEFAULT 'Espacio para aliados de Parchar',
      cta_label TEXT DEFAULT 'Anunciar',
      advertiser_name TEXT,
      media_path TEXT,
      media_type TEXT,
      target_url TEXT,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
  `);

  await pool.exec(`
    CREATE TABLE IF NOT EXISTS brand_settings (
      id INTEGER PRIMARY KEY,
      home_logo_path TEXT,
      home_logo_type TEXT,
      app_icon_path TEXT,
      app_icon_type TEXT,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
  `);

  await pool.exec(`
    CREATE TABLE IF NOT EXISTS seasonal_design_settings (
      id INTEGER PRIMARY KEY,
      settings_json TEXT NOT NULL,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
  `);

  await pool.exec(`
    CREATE TABLE IF NOT EXISTS standard_design_settings (
      id INTEGER PRIMARY KEY,
      design_id TEXT NOT NULL DEFAULT 'actual',
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
  `);

  await pool.exec(`
    CREATE TABLE IF NOT EXISTS ad_campaigns (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      advertiser_name TEXT NOT NULL,
      title TEXT DEFAULT 'Publicidad',
      message TEXT NOT NULL,
      cta_label TEXT DEFAULT 'Anunciar',
      creative_type TEXT DEFAULT 'media',
      template_style TEXT,
      logo_path TEXT,
      product_path TEXT,
      accent_color TEXT,
      media_path TEXT NOT NULL,
      media_type TEXT NOT NULL,
      target_url TEXT,
      starts_at TEXT NOT NULL,
      ends_at TEXT NOT NULL,
      priority INTEGER DEFAULT 1,
      status TEXT DEFAULT 'pausada',
      impressions INTEGER DEFAULT 0,
      clicks INTEGER DEFAULT 0,
      created_by TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
  `);

  await pool.exec(`
    CREATE TABLE IF NOT EXISTS ad_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      business_name TEXT NOT NULL,
      phone TEXT,
      email TEXT,
      message TEXT NOT NULL,
      source_page TEXT,
      needs_publicist INTEGER NOT NULL DEFAULT 0,
      status TEXT DEFAULT 'pendiente',
      contacted_by TEXT,
      contacted_at TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
  `);

  await pool.exec(`
    CREATE TABLE IF NOT EXISTS business_parches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
      visitor_key TEXT NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(business_id, visitor_key)
    );
  `);

  await pool.exec(`
    CREATE TABLE IF NOT EXISTS business_reviews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
      visitor_key TEXT,
      video_path TEXT NOT NULL,
      video_seconds REAL NOT NULL,
      status TEXT DEFAULT 'activa',
      expires_at TEXT NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
  `);

  await pool.exec(`
    CREATE TABLE IF NOT EXISTS business_review_reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      review_id INTEGER NOT NULL REFERENCES business_reviews(id) ON DELETE CASCADE,
      visitor_key TEXT NOT NULL,
      reason TEXT NOT NULL,
      details TEXT,
      status TEXT DEFAULT 'pendiente',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(review_id, visitor_key)
    );
  `);

  await pool.exec(`
    CREATE TABLE IF NOT EXISTS open_sites (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      site_type TEXT NOT NULL,
      description TEXT NOT NULL,
      address TEXT,
      city TEXT NOT NULL,
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      tags TEXT,
      media_path TEXT,
      media_type TEXT,
      status TEXT DEFAULT 'activo',
      created_by TEXT,
      updated_by TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
  `);

  await pool.exec(`
    CREATE TABLE IF NOT EXISTS recommendation_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      entity_type TEXT NOT NULL,
      entity_id INTEGER NOT NULL,
      event_type TEXT NOT NULL,
      visitor_key TEXT NOT NULL,
      event_day TEXT NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(entity_type, entity_id, event_type, visitor_key, event_day)
    );
  `);

  await ensureSqliteColumn(
    "clients",
    "phone_normalized",
    "TEXT"
  );
  await ensureSqliteColumn(
    "businesses",
    "client_id",
    "INTEGER"
  );
  await ensureSqliteColumn(
    "businesses",
    "owner_document",
    "TEXT"
  );
  await ensureSqliteColumn(
    "businesses",
    "social_link",
    "TEXT"
  );
  await ensureSqliteColumn(
    "businesses",
    "rut_document",
    "TEXT"
  );
  await ensureSqliteColumn(
    "businesses",
    "commerce_document",
    "TEXT"
  );
  await ensureSqliteColumn(
    "businesses",
    "legal_acceptance",
    "INTEGER DEFAULT 0"
  );
  await ensureSqliteColumn(
    "businesses",
    "status",
    "TEXT DEFAULT 'activo'"
  );
  await ensureSqliteColumn(
    "businesses",
    "reviewed_by",
    "TEXT"
  );
  await ensureSqliteColumn(
    "businesses",
    "reviewed_at",
    "TEXT"
  );
  await ensureSqliteColumn(
    "businesses",
    "review_note",
    "TEXT"
  );
  await ensureSqliteColumn(
    "staff_users",
    "zone_slug",
    "TEXT"
  );
  await ensureSqliteColumn(
    "staff_users",
    "zone_label",
    "TEXT"
  );
  await pool.exec(`
    CREATE INDEX IF NOT EXISTS idx_advisor_activity_staff
    ON advisor_activity_log (staff_username, created_at);
  `);
  await pool.exec(`
    CREATE INDEX IF NOT EXISTS idx_business_parches_business
    ON business_parches (business_id);
  `);
  await pool.exec(`
    CREATE INDEX IF NOT EXISTS idx_business_reviews_active
    ON business_reviews (business_id, status, expires_at);
  `);
  await pool.exec(`
    CREATE INDEX IF NOT EXISTS idx_business_review_reports_review
    ON business_review_reports (review_id, status, created_at);
  `);

  await pool.exec(`
    CREATE INDEX IF NOT EXISTS idx_open_sites_status_type
    ON open_sites (status, site_type, created_at);
  `);
  await pool.exec(`
    CREATE INDEX IF NOT EXISTS idx_recommendation_events_day_entity
    ON recommendation_events (event_day, entity_type, entity_id, event_type);
  `);
  await ensureSqliteColumn(
    "ad_banner_settings",
    "advertiser_name",
    "TEXT"
  );
  await ensureSqliteColumn(
    "ad_banner_settings",
    "media_path",
    "TEXT"
  );
  await ensureSqliteColumn(
    "ad_banner_settings",
    "media_type",
    "TEXT"
  );
  await ensureSqliteColumn(
    "ad_banner_settings",
    "target_url",
    "TEXT"
  );
  await ensureSqliteColumn(
    "brand_settings",
    "home_logo_path",
    "TEXT"
  );
  await ensureSqliteColumn(
    "brand_settings",
    "home_logo_type",
    "TEXT"
  );
  await ensureSqliteColumn(
    "brand_settings",
    "app_icon_path",
    "TEXT"
  );
  await ensureSqliteColumn(
    "brand_settings",
    "app_icon_type",
    "TEXT"
  );
  await ensureSqliteColumn(
    "ad_campaigns",
    "creative_type",
    "TEXT DEFAULT 'media'"
  );
  await ensureSqliteColumn(
    "ad_campaigns",
    "template_style",
    "TEXT"
  );
  await ensureSqliteColumn(
    "ad_campaigns",
    "logo_path",
    "TEXT"
  );
  await ensureSqliteColumn(
    "ad_campaigns",
    "product_path",
    "TEXT"
  );
  await ensureSqliteColumn(
    "ad_campaigns",
    "accent_color",
    "TEXT"
  );
  await ensureSqliteColumn(
    "ad_requests",
    "contacted_by",
    "TEXT"
  );
  await ensureSqliteColumn(
    "ad_requests",
    "contacted_at",
    "TEXT"
  );
  await ensureSqliteColumn(
    "ad_requests",
    "needs_publicist",
    "INTEGER NOT NULL DEFAULT 0"
  );

  await migrateLegacyUsersToClients();
  await normalizeSqliteClientPhones();
  await ensureStaffAccounts();
  await ensureDefaultAdBanner();
  await ensureDefaultBrandSettings();
  await normalizeDefaultAdBannerState();

  await pool.query(`
    UPDATE businesses
    SET status = 'activo'
    WHERE status IS NULL
       OR status = ''
  `);

  await pool.query(`
    UPDATE businesses
    SET client_id = (
      SELECT c.id
      FROM clients c
      WHERE LOWER(c.email) = LOWER(businesses.owner_email)
      LIMIT 1
    )
    WHERE client_id IS NULL
      AND EXISTS (
        SELECT 1
        FROM clients c
        WHERE LOWER(c.email) = LOWER(businesses.owner_email)
      )
  `);

  console.log(
    `SQLite inicializado en ${DB_PATH}`
  );
}

async function initializeDatabase() {
  if (!USE_POSTGRES) {
    await initializeSqliteDatabase();
    return;
  }

  await pool.query(`
    CREATE TABLE IF NOT EXISTS clients (
      id SERIAL PRIMARY KEY,
      full_name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      phone TEXT NOT NULL,
      phone_normalized TEXT,
      password_hash TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS client_sessions (
      id SERIAL PRIMARY KEY,
      client_id INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
      token_hash TEXT UNIQUE NOT NULL,
      expires_at TIMESTAMP NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS staff_users (
      id SERIAL PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      display_name TEXT NOT NULL,
      role TEXT NOT NULL,
      zone_slug TEXT,
      zone_label TEXT,
      active BOOLEAN DEFAULT true,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS staff_sessions (
      id SERIAL PRIMARY KEY,
      staff_user_id INTEGER NOT NULL REFERENCES staff_users(id) ON DELETE CASCADE,
      token_hash TEXT UNIQUE NOT NULL,
      expires_at TIMESTAMP NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS advisor_activity_log (
      id SERIAL PRIMARY KEY,
      staff_user_id INTEGER REFERENCES staff_users(id) ON DELETE SET NULL,
      staff_username TEXT NOT NULL,
      action_type TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id INTEGER,
      zone_slug TEXT,
      zone_label TEXT,
      notes TEXT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS businesses (
      id SERIAL PRIMARY KEY,
      client_id INTEGER REFERENCES clients(id) ON DELETE SET NULL,
      owner_name TEXT NOT NULL,
      owner_email TEXT NOT NULL,
      owner_phone TEXT NOT NULL,
      owner_document TEXT,
      business_name TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      products TEXT NOT NULL,
      address TEXT NOT NULL,
      city TEXT NOT NULL,
      latitude DOUBLE PRECISION NOT NULL,
      longitude DOUBLE PRECISION NOT NULL,
      social_link TEXT,
      rut_document TEXT,
      commerce_document TEXT,
      legal_acceptance BOOLEAN DEFAULT false,
      video_path TEXT NOT NULL,
      video_seconds DOUBLE PRECISION NOT NULL,
      status TEXT DEFAULT 'pendiente',
      reviewed_by TEXT,
      reviewed_at TIMESTAMP,
      review_note TEXT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS ad_banner_settings (
      id INTEGER PRIMARY KEY,
      enabled BOOLEAN DEFAULT false,
      title TEXT DEFAULT 'Publicidad',
      message TEXT DEFAULT 'Espacio para aliados de Parchar',
      cta_label TEXT DEFAULT 'Anunciar',
      advertiser_name TEXT,
      media_path TEXT,
      media_type TEXT,
      target_url TEXT,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS brand_settings (
      id INTEGER PRIMARY KEY,
      home_logo_path TEXT,
      home_logo_type TEXT,
      app_icon_path TEXT,
      app_icon_type TEXT,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS seasonal_design_settings (
      id INTEGER PRIMARY KEY,
      settings_json TEXT NOT NULL,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS standard_design_settings (
      id INTEGER PRIMARY KEY,
      design_id TEXT NOT NULL DEFAULT 'actual',
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS ad_campaigns (
      id SERIAL PRIMARY KEY,
      advertiser_name TEXT NOT NULL,
      title TEXT DEFAULT 'Publicidad',
      message TEXT NOT NULL,
      cta_label TEXT DEFAULT 'Anunciar',
      creative_type TEXT DEFAULT 'media',
      template_style TEXT,
      logo_path TEXT,
      product_path TEXT,
      accent_color TEXT,
      media_path TEXT NOT NULL,
      media_type TEXT NOT NULL,
      target_url TEXT,
      starts_at TIMESTAMP NOT NULL,
      ends_at TIMESTAMP NOT NULL,
      priority INTEGER DEFAULT 1,
      status TEXT DEFAULT 'pausada',
      impressions INTEGER DEFAULT 0,
      clicks INTEGER DEFAULT 0,
      created_by TEXT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS ad_requests (
      id SERIAL PRIMARY KEY,
      full_name TEXT NOT NULL,
      business_name TEXT NOT NULL,
      phone TEXT,
      email TEXT,
      message TEXT NOT NULL,
      source_page TEXT,
      needs_publicist BOOLEAN NOT NULL DEFAULT false,
      status TEXT DEFAULT 'pendiente',
      contacted_by TEXT,
      contacted_at TIMESTAMP,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS business_parches (
      id SERIAL PRIMARY KEY,
      business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
      visitor_key TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(business_id, visitor_key)
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS business_reviews (
      id SERIAL PRIMARY KEY,
      business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
      visitor_key TEXT,
      video_path TEXT NOT NULL,
      video_seconds DOUBLE PRECISION NOT NULL,
      status TEXT DEFAULT 'activa',
      expires_at TIMESTAMP NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS business_review_reports (
      id SERIAL PRIMARY KEY,
      review_id INTEGER NOT NULL REFERENCES business_reviews(id) ON DELETE CASCADE,
      visitor_key TEXT NOT NULL,
      reason TEXT NOT NULL,
      details TEXT,
      status TEXT DEFAULT 'pendiente',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(review_id, visitor_key)
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS open_sites (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      site_type TEXT NOT NULL,
      description TEXT NOT NULL,
      address TEXT,
      city TEXT NOT NULL,
      latitude DOUBLE PRECISION NOT NULL,
      longitude DOUBLE PRECISION NOT NULL,
      tags TEXT,
      media_path TEXT,
      media_type TEXT,
      status TEXT DEFAULT 'activo',
      created_by TEXT,
      updated_by TEXT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS recommendation_events (
      id SERIAL PRIMARY KEY,
      entity_type TEXT NOT NULL,
      entity_id INTEGER NOT NULL,
      event_type TEXT NOT NULL,
      visitor_key TEXT NOT NULL,
      event_day DATE NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(entity_type, entity_id, event_type, visitor_key, event_day)
    );
  `);

  await pool.query(`
    ALTER TABLE clients
    ADD COLUMN IF NOT EXISTS phone_normalized TEXT;
  `);

  await pool.query(`
    UPDATE clients
    SET phone_normalized = REGEXP_REPLACE(COALESCE(phone, ''), '[^0-9]', '', 'g')
    WHERE phone_normalized IS NULL OR phone_normalized = '';
  `);

  await pool.query(`
    ALTER TABLE businesses
    ADD COLUMN IF NOT EXISTS client_id INTEGER;
  `);

  await pool.query(`
    ALTER TABLE businesses
    ADD COLUMN IF NOT EXISTS reviewed_by TEXT,
    ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMP,
    ADD COLUMN IF NOT EXISTS review_note TEXT;
  `);

  await pool.query(`
    ALTER TABLE ad_banner_settings
    ADD COLUMN IF NOT EXISTS advertiser_name TEXT,
    ADD COLUMN IF NOT EXISTS media_path TEXT,
    ADD COLUMN IF NOT EXISTS media_type TEXT,
    ADD COLUMN IF NOT EXISTS target_url TEXT;
  `);

  await pool.query(`
    ALTER TABLE brand_settings
    ADD COLUMN IF NOT EXISTS home_logo_path TEXT,
    ADD COLUMN IF NOT EXISTS home_logo_type TEXT,
    ADD COLUMN IF NOT EXISTS app_icon_path TEXT,
    ADD COLUMN IF NOT EXISTS app_icon_type TEXT,
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP;
  `);

  await pool.query(`
    ALTER TABLE ad_campaigns
    ADD COLUMN IF NOT EXISTS creative_type TEXT DEFAULT 'media',
    ADD COLUMN IF NOT EXISTS template_style TEXT,
    ADD COLUMN IF NOT EXISTS logo_path TEXT,
    ADD COLUMN IF NOT EXISTS product_path TEXT,
    ADD COLUMN IF NOT EXISTS accent_color TEXT;
  `);

  await pool.query(`
    ALTER TABLE ad_requests
    ADD COLUMN IF NOT EXISTS contacted_by TEXT,
    ADD COLUMN IF NOT EXISTS contacted_at TIMESTAMP,
    ADD COLUMN IF NOT EXISTS needs_publicist BOOLEAN NOT NULL DEFAULT false;
  `);

  await pool.query(`
    ALTER TABLE staff_users
    ADD COLUMN IF NOT EXISTS zone_slug TEXT,
    ADD COLUMN IF NOT EXISTS zone_label TEXT;
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_advisor_activity_staff
    ON advisor_activity_log (staff_username, created_at);
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_business_parches_business
    ON business_parches (business_id);
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_business_reviews_active
    ON business_reviews (business_id, status, expires_at);
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_business_review_reports_review
    ON business_review_reports (review_id, status, created_at);
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_open_sites_status_type
    ON open_sites (status, site_type, created_at);
  `);

  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_recommendation_events_day_entity
    ON recommendation_events (event_day, entity_type, entity_id, event_type);
  `);

  await pool.query(`
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'businesses_client_id_fkey'
      ) THEN
        ALTER TABLE businesses
        ADD CONSTRAINT businesses_client_id_fkey
        FOREIGN KEY (client_id)
        REFERENCES clients(id)
        ON DELETE SET NULL;
      END IF;
    END
    $$;
  `);

  await pool.query(`
    UPDATE businesses b
    SET client_id = c.id
    FROM clients c
    WHERE
      b.client_id IS NULL
      AND LOWER(b.owner_email) = LOWER(c.email);
  `);

  await ensureStaffAccounts();
  await ensureDefaultAdBanner();
  await ensureDefaultBrandSettings();
  await normalizeDefaultAdBannerState();

  console.log(
    "PostgreSQL inicializado"
  );
}

const eventAgenda = require("./lib/event-agenda").createAgenda({ pool, sendJson, parseJsonBody });
const creativeWall = require("./lib/creative-wall").createCreativeWall({ pool, sendJson, parseJsonBody, requireClientAuth });
const planetCommunity = require("./lib/planet-community").createPlanetCommunity({ pool, sendJson, parseJsonBody, requireClientAuth, moderation: creativeWall.moderation, uploadMedia: async (file) => {
  let buffer;
  try {
    buffer = await sharp(file.buffer, { limitInputPixels: 40_000_000 })
      .rotate().resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 82, effort: 4 }).toBuffer();
  } catch {
    const error = new Error("El archivo no contiene una imagen valida.");
    error.status = 400;
    throw error;
  }
  const result = await uploadFileToStorage({ buffer, mimetype: "image/webp" }, {
    folder: "parchar/planet-posts", resource_type: "image", format: "webp",
    public_id: `planet-${require("node:crypto").randomUUID()}`,
  });
  if (!result?.secure_url) throw new Error("No fue posible guardar la imagen.");
  return result.secure_url;
} });

const server =
  http.createServer(
    async (req, res) => {
      try {
        const host =
          req.headers.host ||
          `localhost:${PORT}`;

        const requestUrl =
          new URL(
            req.url || "/",
            `http://${host}`
          );

        const pathname =
          requestUrl.pathname;

        if (
          req.method ===
          "OPTIONS"
        ) {
          res.writeHead(204, {
            "Access-Control-Allow-Origin":
              "*",
            "Access-Control-Allow-Headers":
              "Content-Type, Authorization, X-Client-Token",
            "Access-Control-Allow-Methods":
              "GET,POST,OPTIONS",
          });
          res.end();
          return;
        }

        if (
          pathname ===
            "/api/health" &&
          req.method === "GET"
        ) {
          sendJson(res, 200, {
            ok: true,
            app: "parchar-v8",
            storage:
              ACTIVE_STORAGE_DRIVER,
            database: USE_POSTGRES
              ? "postgres"
              : "sqlite",
          });
          return;
        }

        if (
          pathname ===
            "/api/weather/current" &&
          req.method === "GET"
        ) {
          const latitude =
            validateLatitude(
              requestUrl.searchParams.get(
                "lat"
              )
            );
          const longitude =
            validateLongitude(
              requestUrl.searchParams.get(
                "lng"
              )
            );

          if (
            latitude === null ||
            longitude === null
          ) {
            sendJson(res, 400, {
              error:
                "Coordenadas de clima invalidas.",
            });
            return;
          }

          try {
            const weather =
              await getCurrentWeather(
                latitude,
                longitude
              );

            sendJson(res, 200, {
              ok: true,
              weather,
            });
          } catch {
            sendJson(res, 502, {
              error:
                "Clima no disponible en este momento.",
            });
          }
          return;
        }

        if (
          pathname ===
            "/api/brand" &&
          req.method === "GET"
        ) {
          sendJson(res, 200, {
            brand:
              await getBrandSettings(),
          });
          return;
        }

        if (
          pathname === "/api/design/standard" &&
          req.method === "GET"
        ) {
          const designId = await getStandardDesignSettings();
          sendJson(res, 200, {
            design: getStandardDesign(designId),
          });
          return;
        }

        if (
          pathname ===
            "/api/coverage/zones" &&
          req.method === "GET"
        ) {
          sendJson(res, 200, {
            ok: true,
            enabledDepartment:
              "Antioquia",
            zones: COVERAGE_ZONES.map(
              publicCoverageZone
            ),
          });
          return;
        }

        if (
          pathname ===
            "/api/coverage/status" &&
          req.method === "GET"
        ) {
          const latitude =
            validateLatitude(
              requestUrl.searchParams.get(
                "lat"
              )
            );
          const longitude =
            validateLongitude(
              requestUrl.searchParams.get(
                "lng"
              )
            );

          if (
            latitude === null ||
            longitude === null
          ) {
            sendJson(res, 400, {
              error:
                "Coordenadas invalidas.",
            });
            return;
          }

          sendJson(res, 200, {
            ok: true,
            coverage:
              getCoverageStatus(
                latitude,
                longitude
              ),
          });
          return;
        }

        if (
          pathname ===
            "/api/promotions/burgermaster" &&
          req.method === "GET"
        ) {
          sendJson(res, 200, {
            ok: true,
            promotion:
              getBurgerMasterPromotionStatus(),
          });
          return;
        }

        if (
          pathname ===
            "/manifest.webmanifest" &&
          req.method === "GET"
        ) {
          sendManifestJson(
            res,
            await getBrandSettings()
          );
          return;
        }

        if (
          pathname ===
            "/api/brand/app-icon" &&
          req.method === "GET"
        ) {
          await sendBrandAppIcon(res);
          return;
        }

        let staffAuth = null;

        if (
          pathname.startsWith(
            "/api/admin/"
          )
        ) {
          staffAuth =
            await requireStaffAuth(
              req,
              res
            );

          if (!staffAuth) {
            return;
          }
        }

        if (pathname === "/api/planets" || pathname.startsWith("/api/planets/")) {
          if (req.method === "POST" && /^\/api\/planets\/[^/]+\/media$/.test(pathname)) {
            planetMediaUpload.single("file")(req, res, async (error) => {
              if (error) {
                const status = error.code === "LIMIT_FILE_SIZE" ? 413 : 400;
                sendJson(res, status, { error: error.message || "No se pudo recibir la imagen." });
                return;
              }
              await planetCommunity.handle(req, res, requestUrl, req.file);
            });
            return;
          }
          await planetCommunity.handle(req,res,requestUrl);
          return;
        }
        if (pathname.startsWith("/api/admin/planets/")) {
          await planetCommunity.handleAdmin(req, res, requestUrl, staffAuth);
          return;
        }
        if (pathname === "/api/creative" || pathname.startsWith("/api/creative/") || pathname === "/api/admin/creative" || pathname.startsWith("/api/admin/creative/")) {
          await creativeWall.handle(req, res, requestUrl, staffAuth);
          return;
        }
        if (pathname === "/api/events" || pathname.startsWith("/api/admin/events")) {
          if (pathname.startsWith("/api/admin/") && !requireStaffRole(staffAuth, res, ["admin", "asesor"])) return;
          await eventAgenda.handle(req, res, requestUrl, staffAuth);
          return;
        }

        if (
          pathname ===
            "/api/staff/login" &&
          req.method === "POST"
        ) {
          const body = await parseJsonBody(
            req
          );
          const username =
            normalizeStaffUsername(
              body.username
            );
          const password = cleanText(
            body.password
          );

          if (!username || !password) {
            sendJson(res, 400, {
              error:
                "Escribe usuario y contrasena.",
            });
            return;
          }

          const result = await pool.query(
            `
            SELECT *
            FROM staff_users
            WHERE
              LOWER(username) = LOWER($1)
              AND active = TRUE
            LIMIT 1
            `,
            [username]
          );
          const staffRow = result.rows[0];

          if (
            !staffRow ||
            !verifyPassword(
              password,
              staffRow.password_hash
            )
          ) {
            sendJson(res, 401, {
              error:
                "Usuario o contrasena incorrectos.",
            });
            return;
          }

          const token = randomBytes(
            32
          ).toString("hex");

          await pool.query(
            `
            INSERT INTO staff_sessions (
              staff_user_id,
              token_hash,
              expires_at
            )
            VALUES ($1,$2,NOW() + INTERVAL '30 days')
            `,
            [
              staffRow.id,
              hashToken(token),
            ]
          );

          sendJson(res, 200, {
            ok: true,
            token,
            staff: {
              id: staffRow.id,
              username:
                staffRow.username,
              displayName:
                staffRow.display_name,
              role: staffRow.role,
            },
          });
          return;
        }

        if (
          pathname ===
            "/api/staff/me" &&
          req.method === "GET"
        ) {
          const auth =
            await requireStaffAuth(
              req,
              res
            );

          if (!auth) {
            return;
          }

          sendJson(res, 200, {
            ok: true,
            staff: auth.staff,
          });
          return;
        }

        if (
          pathname ===
            "/api/staff/password" &&
          req.method === "POST"
        ) {
          const auth =
            await requireStaffAuth(
              req,
              res
            );

          if (!auth) {
            return;
          }

          const body = await parseJsonBody(
            req
          );
          const currentPassword =
            cleanText(
              body.currentPassword
            );
          const newPassword = cleanText(
            body.newPassword
          );

          if (
            !currentPassword ||
            !newPassword
          ) {
            sendJson(res, 400, {
              error:
                "Escribe la clave actual y la nueva clave.",
            });
            return;
          }

          if (newPassword.length < 8) {
            sendJson(res, 400, {
              error:
                "La nueva clave debe tener minimo 8 caracteres.",
            });
            return;
          }

          const result = await pool.query(
            `
            SELECT password_hash
            FROM staff_users
            WHERE id = $1 AND active = TRUE
            LIMIT 1
            `,
            [auth.staff.id]
          );
          const staffRow = result.rows[0];

          if (
            !staffRow ||
            !verifyPassword(
              currentPassword,
              staffRow.password_hash
            )
          ) {
            sendJson(res, 401, {
              error:
                "La clave actual no es correcta.",
            });
            return;
          }

          await pool.query(
            `
            UPDATE staff_users
            SET password_hash = $1
            WHERE id = $2
            `,
            [
              hashPassword(newPassword),
              auth.staff.id,
            ]
          );

          await pool.query(
            `
            DELETE FROM staff_sessions
            WHERE staff_user_id = $1
              AND token_hash <> $2
            `,
            [
              auth.staff.id,
              hashToken(auth.token),
            ]
          );

          sendJson(res, 200, {
            ok: true,
          });
          return;
        }

        if (
          pathname ===
            "/api/staff/logout" &&
          req.method === "POST"
        ) {
          const token =
            parseBearerToken(req);

          if (token) {
            await pool.query(
              `
              DELETE FROM staff_sessions
              WHERE token_hash = $1
              `,
              [hashToken(token)]
            );
          }

          sendJson(res, 200, {
            ok: true,
          });
          return;
        }

        if (
          (pathname === "/api/public/feature" ||
            pathname === "/api/ads/banner") &&
          req.method === "GET"
        ) {
          const campaignResult =
            await pool.query(`
              SELECT *
              FROM ad_campaigns
              WHERE status = 'activa'
              ORDER BY priority DESC, created_at DESC
            `);
          const campaign =
            selectRotatingCampaign(
              campaignResult.rows
            );

          if (campaign) {
            await pool.query(
              `
              UPDATE ad_campaigns
              SET impressions = COALESCE(impressions, 0) + 1,
                  updated_at = NOW()
              WHERE id = $1
              `,
              [campaign.id]
            );

            sendJson(res, 200, {
              banner: campaign,
            });
            return;
          }

          const result =
            await pool.query(`
              SELECT *
              FROM ad_banner_settings
              WHERE id = 1
              LIMIT 1
            `);

          sendJson(res, 200, {
            banner: {
              ...normalizeAdBanner(
                result.rows[0]
              ),
              enabled: false,
            },
          });
          return;
        }

        if (
          pathname.match(
            /^\/api\/ads\/campaigns\/\d+\/click$/
          ) &&
          req.method === "POST"
        ) {
          const id =
            pathname.split(
              "/"
            )[4];
          const existing =
            await pool.query(
              `
              SELECT
                r.id,
                b.business_name,
                b.latitude,
                b.longitude
              FROM business_reviews r
              JOIN businesses b
                ON b.id = r.business_id
              WHERE r.id = $1
              LIMIT 1
              `,
              [id]
            );
          const review =
            existing.rows[0];
          const nearest =
            review
              ? findNearestCoverageZone(
                  Number(
                    review.latitude
                  ),
                  Number(
                    review.longitude
                  )
                )
              : null;

          await pool.query(
            `
            UPDATE ad_campaigns
            SET clicks = COALESCE(clicks, 0) + 1,
                updated_at = NOW()
            WHERE id = $1
            `,
            [id]
          );
          await logAdvisorActivity({
            staffAuth,
            actionType:
              "remove_review",
            entityType: "business_review",
            entityId: id,
            zoneSlug:
              nearest?.zone?.slug || "",
            zoneLabel:
              nearest?.zone?.label || "",
            notes:
              review?.business_name ||
              "Resena retirada",
          });

          sendJson(res, 200, {
            ok: true,
          });
          return;
        }

        if (
          pathname ===
            "/api/ads/requests" &&
          req.method === "POST"
        ) {
          const body =
            await parseJsonBody(
              req
            );

          const fullName =
            cleanLimitedText(
              body.fullName,
              120
            );
          const businessName =
            cleanLimitedText(
              body.businessName,
              140
            );
          const phone =
            cleanLimitedText(
              body.phone,
              80
            );
          const email =
            cleanLimitedText(
              body.email,
              160
            ).toLowerCase();
          const sourcePage =
            cleanLimitedText(
              body.sourcePage,
              200
            );
          const needsPublicist =
            parseBooleanFlag(
              body.wantsPublicist
            );
          const message =
            cleanLimitedText(
              body.message ||
                "Quiero recibir informacion para pautar publicidad en Parchar.",
              1200
            );

          if (
            !fullName ||
            !businessName ||
            (!phone && !email)
          ) {
            sendJson(res, 400, {
              error:
                "Deja tu nombre, negocio y telefono o correo para contactarte.",
            });
            return;
          }

          if (
            email &&
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(
              email
            )
          ) {
            sendJson(res, 400, {
              error:
                "Escribe un correo valido.",
            });
            return;
          }

          await pool.query(
            `
            INSERT INTO ad_requests (
              full_name,
              business_name,
              phone,
              email,
              message,
              source_page,
              needs_publicist,
              status
            )
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
            `,
            [
              fullName,
              businessName,
              phone,
              email,
              message,
              sourcePage,
              needsPublicist,
              "pendiente",
            ]
          );

          sendJson(res, 201, {
            ok: true,
            message:
              needsPublicist
                ? "Solicitud enviada. Parchar te contactara para confirmar el servicio externo de publicista y sus condiciones."
                : "Solicitud enviada. El equipo de Parchar te contactara.",
          });
          return;
        }

        if (
          pathname ===
            "/api/clients/register" &&
          req.method === "POST"
        ) {
          const body =
            await parseJsonBody(
              req
            );

          const fullName =
            cleanText(
              body.fullName
            );
          const email =
            cleanText(
              body.email
            ).toLowerCase();
          const phone =
            cleanText(
              body.phone
            );
          const phoneNormalized =
            normalizePhone(
              body.phone
            );
          const password =
            cleanText(
              body.password
            );

          if (
            !fullName ||
            !email ||
            !phone ||
            !password
          ) {
            sendJson(res, 400, {
              error:
                "Completa nombre, correo, telefono y contrasena.",
            });
            return;
          }

          if (
            !email.includes("@")
          ) {
            sendJson(res, 400, {
              error:
                "Correo invalido.",
            });
            return;
          }

          if (
            phoneNormalized.length < 7
          ) {
            sendJson(res, 400, {
              error:
                "Telefono invalido.",
            });
            return;
          }

          if (
            password.length < 6
          ) {
            sendJson(res, 400, {
              error:
                "La contrasena debe tener al menos 6 caracteres.",
            });
            return;
          }

          const exists =
            await pool.query(
              `
              SELECT id
              FROM clients
              WHERE
                LOWER(email) = LOWER($1)
                OR phone_normalized = $2
              LIMIT 1
              `,
              [
                email,
                phoneNormalized,
              ]
            );

          if (
            exists.rows.length
          ) {
            sendJson(res, 409, {
              error:
                "Ese correo o telefono ya esta registrado.",
            });
            return;
          }

          await pool.query(
            `
            INSERT INTO clients (
              full_name,
              email,
              phone,
              phone_normalized,
              password_hash
            )
            VALUES ($1,$2,$3,$4,$5)
            `,
            [
              fullName,
              email,
              phone,
              phoneNormalized,
              hashPassword(
                password
              ),
            ]
          );

          sendJson(res, 201, {
            ok: true,
            message:
              "Cuenta cliente creada correctamente.",
          });
          return;
        }

        if (
          pathname ===
            "/api/clients/login" &&
          req.method === "POST"
        ) {
          const body =
            await parseJsonBody(
              req
            );

          const identifierRaw =
            cleanText(
              body.identifier ||
                body.email ||
                body.phone
            );
          const identifier =
            parseClientIdentifier(
              identifierRaw
            );
          const password =
            cleanText(
              body.password
            );

          if (
            !identifier ||
            !password
          ) {
            sendJson(res, 400, {
              error:
                "Usuario (correo o telefono) y contrasena son obligatorios.",
            });
            return;
          }

          const whereClause =
            identifier.type ===
            "email"
              ? "LOWER(email) = LOWER($1)"
              : "phone_normalized = $1";

          const result =
            await pool.query(
              `
              SELECT
                id,
                full_name AS "fullName",
                email,
                phone,
                password_hash
              FROM clients
              WHERE ${whereClause}
              LIMIT 1
              `,
              [identifier.value]
            );

          const account =
            result.rows[0];

          if (
            !account ||
            !verifyPassword(
              password,
              account.password_hash
            )
          ) {
            sendJson(res, 401, {
              error:
                "Credenciales invalidas.",
            });
            return;
          }

          const token =
            randomBytes(32).toString(
              "hex"
            );
          const tokenHash =
            hashToken(token);

          await pool.query(
            `
            INSERT INTO client_sessions (
              client_id,
              token_hash,
              expires_at
            )
            VALUES (
              $1,
              $2,
              NOW() + INTERVAL '30 days'
            )
            `,
            [
              account.id,
              tokenHash,
            ]
          );

          sendJson(res, 200, {
            ok: true,
            token,
            client: {
              id: account.id,
              fullName:
                account.fullName,
              email:
                account.email,
              phone:
                account.phone,
            },
          });
          return;
        }

        if (
          pathname ===
            "/api/clients/recover-username" &&
          req.method === "POST"
        ) {
          const body =
            await parseJsonBody(
              req
            );

          const fullName =
            cleanText(
              body.fullName
            );
          const phoneNormalized =
            normalizePhone(
              body.phone
            );

          if (
            !fullName ||
            phoneNormalized.length < 7
          ) {
            sendJson(res, 400, {
              error:
                "Debes indicar nombre y telefono registrados.",
            });
            return;
          }

          const result =
            await pool.query(
              `
              SELECT email
              FROM clients
              WHERE
                LOWER(full_name) = LOWER($1)
                AND phone_normalized = $2
              LIMIT 1
              `,
              [
                fullName,
                phoneNormalized,
              ]
            );

          if (
            !result.rows.length
          ) {
            sendJson(res, 404, {
              error:
                "No encontramos una cuenta con esos datos.",
            });
            return;
          }

          sendJson(res, 200, {
            ok: true,
            email:
              result.rows[0]
                .email,
          });
          return;
        }

        if (
          pathname ===
            "/api/clients/reset-password" &&
          req.method === "POST"
        ) {
          const body =
            await parseJsonBody(
              req
            );

          const identifier =
            parseClientIdentifier(
              body.identifier
            );
          const fullName =
            cleanText(
              body.fullName
            );
          const newPassword =
            cleanText(
              body.newPassword
            );

          if (
            !identifier ||
            !fullName ||
            !newPassword
          ) {
            sendJson(res, 400, {
              error:
                "Completa usuario (correo o telefono), nombre y nueva contrasena.",
            });
            return;
          }

          if (
            newPassword.length < 6
          ) {
            sendJson(res, 400, {
              error:
                "La nueva contrasena debe tener al menos 6 caracteres.",
            });
            return;
          }

          const whereIdentifier =
            identifier.type ===
            "email"
              ? "LOWER(email) = LOWER($1)"
              : "phone_normalized = $1";

          const accountResult =
            await pool.query(
              `
              SELECT id
              FROM clients
              WHERE
                ${whereIdentifier}
                AND LOWER(full_name) = LOWER($2)
              LIMIT 1
              `,
              [
                identifier.value,
                fullName,
              ]
            );

          if (
            !accountResult.rows
              .length
          ) {
            sendJson(res, 404, {
              error:
                "No pudimos validar tus datos de recuperacion.",
            });
            return;
          }

          const clientId =
            accountResult.rows[0]
              .id;

          await pool.query(
            `
            UPDATE clients
            SET password_hash = $1
            WHERE id = $2
            `,
            [
              hashPassword(
                newPassword
              ),
              clientId,
            ]
          );

          await pool.query(
            `
            DELETE FROM client_sessions
            WHERE client_id = $1
            `,
            [clientId]
          );

          sendJson(res, 200, {
            ok: true,
            message:
              "Contrasena actualizada. Inicia sesion nuevamente.",
          });
          return;
        }

        if (
          pathname ===
            "/api/clients/me" &&
          req.method === "GET"
        ) {
          const auth =
            await requireClientAuth(
              req,
              res
            );

          if (!auth) {
            return;
          }

          sendJson(res, 200, {
            ok: true,
            client:
              auth.client,
          });
          return;
        }

        if (
          pathname ===
            "/api/clients/businesses" &&
          req.method === "GET"
        ) {
          const auth =
            await requireClientAuth(
              req,
              res
            );

          if (!auth) {
            return;
          }

          const result =
            await pool.query(
              `
              SELECT
                id,
                owner_document,
                business_name,
                category,
                description,
                products,
                address,
                city,
                latitude,
                longitude,
                social_link,
                rut_document,
                (commerce_document IS NOT NULL AND commerce_document <> '') AS has_commerce_document,
                status,
                created_at,
                video_path,
                video_seconds
              FROM businesses
              WHERE
                client_id = $1
                OR (
                  client_id IS NULL
                  AND LOWER(owner_email) = LOWER($2)
                )
              ORDER BY created_at DESC
              `,
              [
                auth.client.id,
                auth.client.email,
              ]
            );

          sendJson(res, 200, {
            ok: true,
            items:
              result.rows,
          });
          return;
        }

        if (
          pathname.match(
            /^\/api\/clients\/businesses\/\d+\/edit$/
          ) &&
          req.method === "POST"
        ) {
          const auth =
            await requireClientAuth(
              req,
              res
            );

          if (!auth) {
            return;
          }

          const id =
            pathname.split(
              "/"
            )[4];

          await runMiddleware(
            req,
            res,
            upload.fields([
              {
                name: "video",
                maxCount: 1,
              },
              {
                name: "rutDocument",
                maxCount: 1,
              },
              {
                name:
                  "commerceDocument",
                maxCount: 1,
              },
            ])
          );

          const current =
            await pool.query(
              `
              SELECT *
              FROM businesses
              WHERE
                id = $1
                AND (
                  client_id = $2
                  OR (
                    client_id IS NULL
                    AND LOWER(owner_email) = LOWER($3)
                  )
                )
              LIMIT 1
              `,
              [
                id,
                auth.client.id,
                auth.client.email,
              ]
            );

          if (!current.rows.length) {
            sendJson(res, 404, {
              error:
                "Local no encontrado para este cliente.",
            });
            return;
          }

          const body =
            req.body || {};
          const category =
            normalizeCategory(
              body.category
            );
          const legalAcceptance =
            parseBooleanFlag(
              body.legalAcceptance
            );

          if (
            !ALLOWED_CATEGORIES.has(
              category
            )
          ) {
            sendJson(res, 400, {
              error:
                "Categoria invalida.",
            });
            return;
          }

          if (!legalAcceptance) {
            sendJson(res, 400, {
              error:
                "Debes aceptar la declaracion legal.",
            });
            return;
          }

          const businessName =
            cleanText(
              body.businessName
            );
          const description =
            cleanText(
              body.description
            );
          const products =
            cleanText(
              body.products
            );
          const address =
            cleanText(
              body.address
            );
          const city =
            cleanText(body.city);
          const socialLink =
            cleanText(
              body.socialLink ||
                ""
            );
          const ownerDocument =
            cleanText(
              body.ownerDocument
            );
          const latitude =
            validateLatitude(
              body.latitude
            );
          const longitude =
            validateLongitude(
              body.longitude
            );

          if (
            !businessName ||
            !description ||
            !products ||
            !address ||
            !city ||
            latitude === null ||
            longitude === null ||
            !ownerDocument
          ) {
            sendJson(res, 400, {
              error:
                "Completa todos los campos obligatorios del negocio.",
            });
            return;
          }

          const duplicated =
            await pool.query(
              `
              SELECT id
              FROM businesses
              WHERE
                LOWER(business_name) = LOWER($1)
                AND id <> $2
              LIMIT 1
              `,
              [businessName, id]
            );

          if (
            duplicated.rows
              .length
          ) {
            sendJson(res, 409, {
              error:
                "Ese negocio ya fue registrado.",
            });
            return;
          }

          const currentBusiness =
            current.rows[0];
          const videoFile =
            req.files?.video?.[0];
          const rutFile =
            req.files
              ?.rutDocument?.[0];
          const commerceFile =
            req.files
              ?.commerceDocument?.[0];

          let videoPath =
            currentBusiness
              .video_path;
          let videoSeconds =
            Number(
              currentBusiness
                .video_seconds
            );
          let rutDocument =
            currentBusiness
              .rut_document || "";
          let commerceDocument =
            currentBusiness
              .commerce_document || "";

          if (!commerceDocument && !commerceFile) {
            sendJson(res, 400, {
              error: "Debes subir la Cámara de Comercio del negocio.",
            });
            return;
          }

          if (
            rutFile &&
            !isPdfDocument(rutFile)
          ) {
            sendJson(res, 400, {
              error:
                "El RUT debe subirse en formato PDF.",
            });
            return;
          }

          if (
            commerceFile &&
            !isPdfDocument(commerceFile)
          ) {
            sendJson(res, 400, {
              error:
                "La Camara de Comercio debe subirse en formato PDF.",
            });
            return;
          }

          if (videoFile) {
            videoSeconds =
              Number(
                body.videoDurationSeconds
              );

            if (
              !Number.isFinite(
                videoSeconds
              ) ||
              videoSeconds <
                VIDEO_MIN_SECONDS ||
              videoSeconds >
                VIDEO_MAX_SECONDS
            ) {
              sendJson(res, 400, {
                error:
                  `El video debe durar entre ${VIDEO_MIN_SECONDS} y ${VIDEO_MAX_SECONDS} segundos.`,
              });
              return;
            }

            const uploadedVideo =
              await uploadFileToStorage(
                videoFile,
                {
                  resource_type:
                    "video",
                  folder:
                    "parchar/videos",
                }
              );
            videoPath =
              uploadedVideo.secure_url;
            videoSeconds =
              Number(
                videoSeconds.toFixed(
                  2
                )
              );
          }

          if (!videoPath) {
            sendJson(res, 400, {
              error:
                "Debes subir el video del local.",
            });
            return;
          }

          if (rutFile) {
            const uploadedRut =
              await uploadFileToStorage(
                rutFile,
                {
                  resource_type:
                    "raw",
                  folder:
                    "parchar/rut",
                }
              );
            rutDocument =
              uploadedRut.secure_url;
          }

          if (!rutDocument) {
            sendJson(res, 400, {
              error:
                "Debes subir el RUT del negocio.",
            });
            return;
          }

          if (commerceFile) {
            const uploadedCommerce =
              await uploadFileToStorage(
                commerceFile,
                {
                  resource_type:
                    "raw",
                  folder:
                    "parchar/commerce",
                }
              );
            commerceDocument =
              uploadedCommerce.secure_url;
          }

          await pool.query(
            `
            UPDATE businesses
            SET
              client_id = $1,
              owner_name = $2,
              owner_email = $3,
              owner_phone = $4,
              owner_document = $5,
              business_name = $6,
              category = $7,
              description = $8,
              products = $9,
              address = $10,
              city = $11,
              latitude = $12,
              longitude = $13,
              social_link = $14,
              rut_document = $15,
              commerce_document = $16,
              legal_acceptance = $17,
              video_path = $18,
              video_seconds = $19,
              status = 'pendiente',
              reviewed_by = NULL,
              reviewed_at = NULL,
              review_note = $20
            WHERE id = $21
            `,
            [
              auth.client.id,
              auth.client
                .fullName,
              auth.client
                .email,
              auth.client
                .phone,
              ownerDocument,
              businessName,
              category,
              description,
              products,
              address,
              city,
              latitude,
              longitude,
              socialLink,
              rutDocument,
              commerceDocument,
              true,
              videoPath,
              videoSeconds,
              "Editado por cliente, pendiente de revision",
              id,
            ]
          );

          sendJson(res, 200, {
            ok: true,
            message:
              "Cambios enviados para revision.",
          });
          return;
        }

        if (
          pathname ===
            "/api/clients/logout" &&
          req.method === "POST"
        ) {
          const token =
            parseBearerToken(
              req
            );

          if (token) {
            await pool.query(
              `
              DELETE FROM client_sessions
              WHERE token_hash = $1
              `,
              [hashToken(token)]
            );
          }

          sendJson(res, 200, {
            ok: true,
          });
          return;
        }

        if (
          pathname ===
            "/api/businesses" &&
          req.method === "POST"
        ) {
          const auth =
            await requireClientAuth(
              req,
              res
            );

          if (!auth) {
            return;
          }

          await runMiddleware(
            req,
            res,
            upload.fields([
              {
                name: "video",
                maxCount: 1,
              },
              {
                name: "rutDocument",
                maxCount: 1,
              },
              {
                name:
                  "commerceDocument",
                maxCount: 1,
              },
            ])
          );

          const body =
            req.body || {};
          const category =
            normalizeCategory(
              body.category
            );
          const legalAcceptance =
            [
              "true",
              "on",
              "1",
              "si",
            ].includes(
              String(
                body.legalAcceptance ||
                  ""
              ).toLowerCase()
            );

          if (
            !ALLOWED_CATEGORIES.has(
              category
            )
          ) {
            sendJson(res, 400, {
              error:
                "Categoria invalida.",
            });
            return;
          }

          if (!legalAcceptance) {
            sendJson(res, 400, {
              error:
                "Debes aceptar la declaracion legal.",
            });
            return;
          }

          const businessName =
            cleanText(
              body.businessName
            );
          const description =
            cleanText(
              body.description
            );
          const products =
            cleanText(
              body.products
            );
          const address =
            cleanText(
              body.address
            );
          const city =
            cleanText(body.city);
          const socialLink =
            cleanText(
              body.socialLink ||
                ""
            );
          const ownerDocument =
            cleanText(
              body.ownerDocument
            );

          const latitude =
            validateLatitude(
              body.latitude
            );
          const longitude =
            validateLongitude(
              body.longitude
            );

          const videoSeconds =
            Number(
              body.videoDurationSeconds
            );

          if (
            !businessName ||
            !description ||
            !products ||
            !address ||
            !city ||
            latitude === null ||
            longitude === null ||
            !ownerDocument
          ) {
            sendJson(res, 400, {
              error:
                "Completa todos los campos obligatorios del negocio.",
            });
            return;
          }

          if (
            !Number.isFinite(
              videoSeconds
            ) ||
            videoSeconds <
              VIDEO_MIN_SECONDS ||
            videoSeconds >
              VIDEO_MAX_SECONDS
          ) {
            sendJson(res, 400, {
              error:
                `El video debe durar entre ${VIDEO_MIN_SECONDS} y ${VIDEO_MAX_SECONDS} segundos.`,
            });
            return;
          }

          const videoFile =
            req.files?.video?.[0];
          const rutFile =
            req.files
              ?.rutDocument?.[0];
          const commerceFile =
            req.files
              ?.commerceDocument?.[0];

          if (!videoFile) {
            sendJson(res, 400, {
              error:
                "Debes subir el video del local.",
            });
            return;
          }

          if (!rutFile) {
            sendJson(res, 400, {
              error:
                "Debes subir el RUT del negocio.",
            });
            return;
          }

          if (!commerceFile) {
            sendJson(res, 400, {
              error: "Debes subir la Cámara de Comercio del negocio.",
            });
            return;
          }

          if (!isPdfDocument(rutFile)) {
            sendJson(res, 400, {
              error:
                "El RUT debe subirse en formato PDF.",
            });
            return;
          }

          if (
            commerceFile &&
            !isPdfDocument(commerceFile)
          ) {
            sendJson(res, 400, {
              error:
                "La Camara de Comercio debe subirse en formato PDF.",
            });
            return;
          }

          const duplicated =
            await pool.query(
              `
              SELECT id
              FROM businesses
              WHERE LOWER(business_name) = LOWER($1)
              LIMIT 1
              `,
              [businessName]
            );

          if (
            duplicated.rows
              .length
          ) {
            sendJson(res, 409, {
              error:
                "Ese negocio ya fue registrado.",
            });
            return;
          }

          const uploadedVideo =
            await uploadFileToStorage(
              videoFile,
              {
                resource_type:
                  "video",
                folder:
                  "parchar/videos",
              }
            );

          const uploadedRut =
            await uploadFileToStorage(
              rutFile,
              {
                resource_type:
                  "raw",
                folder:
                  "parchar/rut",
              }
            );

          let commerceUrl = "";
          if (commerceFile) {
            const uploadedCommerce =
              await uploadFileToStorage(
                commerceFile,
                {
                  resource_type:
                    "raw",
                  folder:
                    "parchar/commerce",
                }
              );
            commerceUrl =
              uploadedCommerce.secure_url;
          }

          await pool.query(
            `
            INSERT INTO businesses (
              client_id,
              owner_name,
              owner_email,
              owner_phone,
              owner_document,
              business_name,
              category,
              description,
              products,
              address,
              city,
              latitude,
              longitude,
              social_link,
              rut_document,
              commerce_document,
              legal_acceptance,
              video_path,
              video_seconds,
              status
            )
            VALUES (
              $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,
              $11,$12,$13,$14,$15,$16,$17,$18,$19,$20
            )
            `,
            [
              auth.client.id,
              auth.client
                .fullName,
              auth.client
                .email,
              auth.client
                .phone,
              ownerDocument,
              businessName,
              category,
              description,
              products,
              address,
              city,
              latitude,
              longitude,
              socialLink,
              uploadedRut.secure_url,
              commerceUrl,
              true,
              uploadedVideo.secure_url,
              Number(
                videoSeconds.toFixed(
                  2
                )
              ),
              "pendiente",
            ]
          );

          sendJson(res, 201, {
            ok: true,
            message:
              "Negocio enviado para revision.",
          });
          return;
        }

        if (
          pathname ===
            "/api/admin/businesses" &&
          req.method === "GET"
        ) {
          if (
            !requireStaffRole(
              staffAuth,
              res,
              ["admin"]
            )
          ) {
            return;
          }

          const result =
            await pool.query(`
              SELECT *
              FROM businesses
              ORDER BY created_at DESC
            `);
          const advisors =
            await getAdvisorRows();

          sendJson(res, 200, {
            items: result.rows.map(
              (business) => ({
                ...business,
                assignedAdvisor:
                  findAdvisorForBusiness(
                    business,
                    advisors
                  ),
              })
            ),
          });
          return;
        }

        if (
          pathname ===
            "/api/admin/sites" &&
          req.method === "GET"
        ) {
          if (
            !requireStaffRole(
              staffAuth,
              res,
              ["admin", "asesor"]
            )
          ) {
            return;
          }

          const result =
            await pool.query(`
              SELECT *
              FROM open_sites
              ORDER BY created_at DESC
            `);

          sendJson(res, 200, {
            items: result.rows.map(
              normalizeOpenSiteRow
            ),
          });
          return;
        }

        if (
          (pathname ===
            "/api/admin/sites/puebliar/import" ||
            pathname ===
              "/api/admin/sites/import") &&
          req.method === "POST"
        ) {
          if (
            !requireStaffRole(
              staffAuth,
              res,
              ["admin", "asesor"]
            )
          ) {
            return;
          }

          const body =
            await parseJsonBody(req);
          const importMode =
            normalizeSiteImportMode(
              body.mode
            );
          const importConfig =
            getImportConfig(
              importMode
            );
          const latitude =
            validateLatitude(
              body.latitude
            );
          const longitude =
            validateLongitude(
              body.longitude
            );
          const radiusKm =
            Math.min(
              Math.max(
                Number(
                  body.radiusKm
                ) || 90,
                20
              ),
              180
            );
          const requestedMinDistanceKm =
            Number(
              body.minDistanceKm
            );
          const minDistanceKm =
            Math.min(
              Math.max(
                Number.isFinite(
                  requestedMinDistanceKm
                )
                  ? requestedMinDistanceKm
                  : importMode ===
                    "puebliar"
                  ? 20
                  : 0,
                0
              ),
              60
            );
          const limit =
            Math.min(
              Math.max(
                Number(body.limit) ||
                  12,
                4
              ),
              20
            );

          if (
            latitude === null ||
            longitude === null
          ) {
            sendJson(res, 400, {
              error:
                "Debes enviar coordenadas validas para importar lugares cercanos.",
            });
            return;
          }

          const existingResult =
            await pool.query(`
              SELECT name, address
              FROM open_sites
            `);
          const existingKeys =
            new Set(
              existingResult.rows.map(
                (row) =>
                  normalizeCategory(
                    `${row.name} ${row.address || ""}`
                  )
              )
            );
          const created = [];
          const skipped = [];
          let usedFallback = false;
          let candidates = [];

          try {
            candidates =
              await fetchImportCandidates(
                importMode,
                latitude,
                longitude,
                radiusKm,
                limit,
                minDistanceKm
              );
          } catch {
            candidates = [];
          }

          const candidateNames =
            new Set(
              candidates.map(
                (candidate) =>
                  normalizeCategory(
                    `${candidate.name} ${candidate.address || ""}`
                  )
              )
            );

          if (candidates.length < limit) {
            const fallbackSeeds =
              importMode ===
              "puebliar"
                ? getFallbackPuebliarCandidates(
                    latitude,
                    longitude,
                    radiusKm,
                    limit,
                    minDistanceKm
                  )
                : await resolveImportedCandidates(
                    getFallbackImportSeeds(
                      importMode
                    ),
                    latitude,
                    longitude,
                    radiusKm,
                    limit,
                    minDistanceKm
                  );

            for (const candidate of fallbackSeeds) {
              const key =
                normalizeCategory(
                  `${candidate.name} ${candidate.address || ""}`
                );

              if (
                candidateNames.has(
                  key
                )
              ) {
                continue;
              }

              candidates.push(
                candidate
              );
              candidateNames.add(
                key
              );
              usedFallback = true;

              if (
                candidates.length >=
                limit
              ) {
                break;
              }
            }
          }

          if (!candidates.length) {
            sendJson(res, 200, {
              ok: true,
              created,
              skipped,
              message:
                `0 ${importConfig.label} importados. No hubo resultados cercanos para esas coordenadas.`,
            });
            return;
          }

          for (const candidate of candidates) {
            const key =
              normalizeCategory(
                `${candidate.name} ${candidate.address || ""}`
              );

            if (
              existingKeys.has(key) ||
              candidate.distanceKm <
                minDistanceKm
            ) {
              skipped.push(
                candidate.name
              );
              continue;
            }

            const description =
              cleanLimitedText(
                candidate.summary ||
                  `${candidate.name} es un destino cercano para puebliar y hacer una escapada.`,
                420
              );
            const siteType =
              normalizeOpenSiteType(
                candidate.siteType ||
                  candidate.site_type
              ) ||
              inferPuebliarSiteType(
                candidate
              );
            const tags =
              cleanTags(
                candidate.tags ||
                  getPuebliarTagsForType(
                    siteType
                  )
              );
            const address =
              cleanLimitedText(
                candidate.address ||
                  "",
                180
              );
            const city =
              cleanLimitedText(
                candidate.city ||
                  importConfig.city,
                120
              );

            await pool.query(
              `
              INSERT INTO open_sites (
                name,
                site_type,
                description,
                address,
                city,
                latitude,
                longitude,
                tags,
                media_path,
                media_type,
                status,
                created_by,
                updated_by,
                updated_at
              )
              VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$12,NOW())
              `,
              [
                candidate.name,
                siteType,
                description,
                address,
                city,
                candidate.latitude,
                candidate.longitude,
                tags,
                "",
                "",
                "pausado",
                staffAuth.staff
                  .username,
              ]
            );
            existingKeys.add(key);
            created.push(
              candidate.name
            );

            if (
              created.length >=
              limit
            ) {
              break;
            }
          }

          sendJson(res, 201, {
            ok: true,
            created,
            skipped,
            message:
              `${created.length} ${importConfig.label} importados como pausados para revision.` +
              (usedFallback
                ? " Se uso respaldo inicial de Parchar para completar resultados."
                : ""),
          });
          return;
        }

        if (
          pathname ===
            "/api/admin/sites" &&
          req.method === "POST"
        ) {
          if (
            !requireStaffRole(
              staffAuth,
              res,
              ["admin", "asesor"]
            )
          ) {
            return;
          }

          await runMiddleware(
            req,
            res,
            upload.single("media")
          );

          const payload =
            readOpenSitePayload(
              req.body || {}
            );
          const payloadError =
            validateOpenSitePayload(
              payload
            );

          if (payloadError) {
            sendJson(res, 400, {
              error: payloadError,
            });
            return;
          }

          let mediaPath = "";
          let mediaType = "";

          try {
            const uploaded =
              await uploadOpenSiteMedia(
                req.file
              );

            if (uploaded) {
              mediaPath =
                uploaded.secure_url;
              mediaType =
                req.file.mimetype;
            }
          } catch (error) {
            sendJson(res, 400, {
              error: error.message,
            });
            return;
          }

          await pool.query(
            `
            INSERT INTO open_sites (
              name,
              site_type,
              description,
              address,
              city,
              latitude,
              longitude,
              tags,
              media_path,
              media_type,
              status,
              created_by,
              updated_by,
              updated_at
            )
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$12,NOW())
            `,
            [
              payload.name,
              payload.siteType,
              payload.description,
              payload.address,
              payload.city,
              payload.latitude,
              payload.longitude,
              payload.tags,
              mediaPath,
              mediaType,
              payload.status,
              staffAuth.staff.username,
            ]
          );

          sendJson(res, 201, {
            ok: true,
            message:
              "Sitio creado.",
          });
          return;
        }

        if (
          pathname.match(
            /^\/api\/admin\/sites\/\d+\/edit$/
          ) &&
          req.method === "POST"
        ) {
          if (
            !requireStaffRole(
              staffAuth,
              res,
              ["admin", "asesor"]
            )
          ) {
            return;
          }

          const id =
            pathname.split(
              "/"
            )[4];

          await runMiddleware(
            req,
            res,
            upload.single("media")
          );

          const current =
            await pool.query(
              `
              SELECT media_path, media_type
              FROM open_sites
              WHERE id = $1
              LIMIT 1
              `,
              [id]
            );

          if (!current.rows.length) {
            sendJson(res, 404, {
              error:
                "Sitio no encontrado.",
            });
            return;
          }

          const payload =
            readOpenSitePayload(
              req.body || {}
            );
          const payloadError =
            validateOpenSitePayload(
              payload
            );

          if (payloadError) {
            sendJson(res, 400, {
              error: payloadError,
            });
            return;
          }

          let mediaPath =
            current.rows[0]
              .media_path || "";
          let mediaType =
            current.rows[0]
              .media_type || "";

          if (
            parseBooleanFlag(
              req.body?.clearMedia
            )
          ) {
            mediaPath = "";
            mediaType = "";
          }

          try {
            const uploaded =
              await uploadOpenSiteMedia(
                req.file
              );

            if (uploaded) {
              mediaPath =
                uploaded.secure_url;
              mediaType =
                req.file.mimetype;
            }
          } catch (error) {
            sendJson(res, 400, {
              error: error.message,
            });
            return;
          }

          await pool.query(
            `
            UPDATE open_sites
            SET
              name = $1,
              site_type = $2,
              description = $3,
              address = $4,
              city = $5,
              latitude = $6,
              longitude = $7,
              tags = $8,
              media_path = $9,
              media_type = $10,
              status = $11,
              updated_by = $12,
              updated_at = NOW()
            WHERE id = $13
            `,
            [
              payload.name,
              payload.siteType,
              payload.description,
              payload.address,
              payload.city,
              payload.latitude,
              payload.longitude,
              payload.tags,
              mediaPath,
              mediaType,
              payload.status,
              staffAuth.staff.username,
              id,
            ]
          );

          sendJson(res, 200, {
            ok: true,
            message:
              "Sitio actualizado.",
          });
          return;
        }

        if (
          pathname.match(
            /^\/api\/admin\/sites\/\d+\/status$/
          ) &&
          req.method === "POST"
        ) {
          if (
            !requireStaffRole(
              staffAuth,
              res,
              ["admin", "asesor"]
            )
          ) {
            return;
          }

          const id =
            pathname.split(
              "/"
            )[4];
          const body =
            await parseJsonBody(
              req
            );
          const status =
            cleanText(body.status) ===
            "pausado"
              ? "pausado"
              : "activo";

          await pool.query(
            `
            UPDATE open_sites
            SET
              status = $1,
              updated_by = $2,
              updated_at = NOW()
            WHERE id = $3
            `,
            [
              status,
              staffAuth.staff.username,
              id,
            ]
          );

          sendJson(res, 200, {
            ok: true,
          });
          return;
        }

        if (
          pathname.match(
            /^\/api\/admin\/sites\/\d+\/delete$/
          ) &&
          req.method === "POST"
        ) {
          if (
            !requireStaffRole(
              staffAuth,
              res,
              ["admin"]
            )
          ) {
            return;
          }

          const id =
            pathname.split(
              "/"
            )[4];

          await pool.query(
            `
            DELETE FROM open_sites
            WHERE id = $1
            `,
            [id]
          );

          sendJson(res, 200, {
            ok: true,
          });
          return;
        }

        if (
          pathname.match(
            /^\/api\/admin\/businesses\/\d+\/document\/(rut|commerce)$/
          ) &&
          req.method === "GET"
        ) {
          if (
            !requireStaffRole(
              staffAuth,
              res,
              ["admin", "asesor"]
            )
          ) {
            return;
          }

          const [, idText, type] =
            pathname.match(
              /^\/api\/admin\/businesses\/(\d+)\/document\/(rut|commerce)$/
            ) || [];
          const id = Number(idText);
          const column =
            type === "commerce"
              ? "commerce_document"
              : "rut_document";

          const result =
            await pool.query(
              `
              SELECT id, business_name, ${column} AS document_url
              FROM businesses
              WHERE id = $1
              LIMIT 1
              `,
              [id]
            );
          const business =
            result.rows[0];
          const documentUrl =
            business?.document_url || "";

          if (!documentUrl) {
            sendJson(res, 404, {
              error:
                "Este local no tiene ese documento.",
            });
            return;
          }

          const filename =
            `${business.business_name || "local"}-${type}.pdf`;

          if (
            /^https?:\/\//i.test(
              documentUrl
            )
          ) {
            await sendRemoteDocument(
              res,
              documentUrl,
              filename
            );
            return;
          }

          if (
            documentUrl.startsWith(
              "/uploads/"
            )
          ) {
            const relativeUploadPath =
              decodeURIComponent(
                documentUrl.replace(
                  /^\/uploads\//,
                  ""
                )
              );
            const uploadPath =
              path.resolve(
                UPLOADS_DIR,
                relativeUploadPath
              );

            if (
              uploadPath ===
                UPLOADS_DIR ||
              !uploadPath.startsWith(
                `${UPLOADS_DIR}${path.sep}`
              )
            ) {
              sendJson(res, 403, {
                error:
                  "Acceso no permitido.",
              });
              return;
            }

            sendLocalDocument(
              res,
              uploadPath,
              filename
            );
            return;
          }

          sendJson(res, 400, {
            error:
              "Ruta de documento invalida.",
          });
          return;
        }

        if (
          pathname ===
            "/api/admin/staff-users" &&
          req.method === "GET"
        ) {
          if (
            !requireStaffRole(
              staffAuth,
              res,
              ["admin"]
            )
          ) {
            return;
          }

          const result =
            await pool.query(`
              SELECT
                id,
                username,
                display_name AS "displayName",
                zone_slug AS "zoneSlug",
                zone_label AS "zoneLabel",
                role,
                active,
                created_at
              FROM staff_users
              ORDER BY role ASC, display_name ASC
            `);
          const stats =
            await getAdvisorStatsMap();

          sendJson(res, 200, {
            items: result.rows.map((row) =>
              normalizeStaffUser({
                ...row,
                stats:
                  stats.get(row.username) ||
                  undefined,
              })
            ),
          });
          return;
        }

        if (
          pathname ===
            "/api/admin/staff-users" &&
          req.method === "POST"
        ) {
          if (
            !requireStaffRole(
              staffAuth,
              res,
              ["admin"]
            )
          ) {
            return;
          }

          const body =
            await parseJsonBody(
              req
            );
          const username =
            normalizeStaffUsername(
              body.username
            );
          const displayName =
            cleanLimitedText(
              body.displayName,
              120
            ) || username;
          const role =
            cleanText(body.role || "asesor");
          const zone =
            role === "asesor"
              ? getCoverageZoneBySlug(
                  body.zoneSlug
                )
              : null;
          const password = cleanText(
            body.password
          );

          if (
            !username ||
            !isValidStaffUsername(
              username
            )
          ) {
            sendJson(res, 400, {
              error:
                "El usuario debe tener minimo 3 caracteres y usar solo letras, numeros, punto, guion o guion bajo.",
            });
            return;
          }

          if (password.length < 8) {
            sendJson(res, 400, {
              error:
                "La clave debe tener minimo 8 caracteres.",
            });
            return;
          }

          if (!["asesor", "publicidad"].includes(role)) {
            sendJson(res, 400, {
              error:
                "El perfil debe ser Asesor o Publicidad.",
            });
            return;
          }

          const duplicated =
            await pool.query(
              `
              SELECT id
              FROM staff_users
              WHERE LOWER(username) = LOWER($1)
              LIMIT 1
              `,
              [username]
            );

          if (
            duplicated.rows.length
          ) {
            sendJson(res, 409, {
              error:
                "Ese usuario interno ya existe.",
            });
            return;
          }

          await pool.query(
            `
            INSERT INTO staff_users (
              username,
              password_hash,
              display_name,
              role,
              zone_slug,
              zone_label,
              active
            )
            VALUES ($1,$2,$3,$4,$5,$6,$7)
            `,
            [
              username,
              hashPassword(password),
              displayName,
              role,
              zone?.slug || "",
              zone?.label || "",
              true,
            ]
          );

          const created =
            await pool.query(
              `
              SELECT
                id,
                username,
                display_name AS "displayName",
                zone_slug AS "zoneSlug",
                zone_label AS "zoneLabel",
                role,
                active,
                created_at
              FROM staff_users
              WHERE LOWER(username) = LOWER($1)
              LIMIT 1
              `,
              [username]
            );

          sendJson(res, 201, {
            ok: true,
            staff:
              normalizeStaffUser(
                created.rows[0]
              ),
          });
          return;
        }

        if (
          pathname.match(
            /^\/api\/admin\/staff-users\/\d+\/password$/
          ) &&
          req.method === "POST"
        ) {
          if (
            !requireStaffRole(
              staffAuth,
              res,
              ["admin"]
            )
          ) {
            return;
          }

          const id = pathname.split("/")[4];
          if (Number(id) === Number(staffAuth.staff.id)) {
            sendJson(res, 400, {
              error: "Usa el restablecimiento administrativo para cambiar tu propia clave.",
            });
            return;
          }

          const body = await parseJsonBody(req);
          const newPassword = cleanText(body.newPassword);
          if (newPassword.length < 8) {
            sendJson(res, 400, {
              error: "La clave temporal debe tener al menos 8 caracteres.",
            });
            return;
          }

          const existing = await pool.query(
            `SELECT id, role FROM staff_users WHERE id = $1 LIMIT 1`,
            [id]
          );
          if (!existing.rows.length) {
            sendJson(res, 404, {
              error: "Usuario interno no encontrado.",
            });
            return;
          }
          if (existing.rows[0].role === "admin") {
            sendJson(res, 400, {
              error: "El restablecimiento del administrador principal requiere al responsable técnico del sistema.",
            });
            return;
          }

          await pool.query(
            `UPDATE staff_users SET password_hash = $1 WHERE id = $2`,
            [hashPassword(newPassword), id]
          );
          await pool.query(
            `DELETE FROM staff_sessions WHERE staff_user_id = $1`,
            [id]
          );
          sendJson(res, 200, { ok: true });
          return;
        }

        if (
          pathname.match(
            /^\/api\/admin\/staff-users\/\d+\/role$/
          ) &&
          req.method === "POST"
        ) {
          if (
            !requireStaffRole(
              staffAuth,
              res,
              ["admin"]
            )
          ) {
            return;
          }

          const id = pathname.split("/")[4];
          if (Number(id) === Number(staffAuth.staff.id)) {
            sendJson(res, 400, {
              error: "No puedes cambiar tu propio perfil desde este panel.",
            });
            return;
          }

          const body = await parseJsonBody(req);
          const role = cleanText(body.role);
          if (!["asesor", "publicidad"].includes(role)) {
            sendJson(res, 400, {
              error: "El perfil debe ser Asesor o Publicidad.",
            });
            return;
          }

          const existing = await pool.query(
            `SELECT id FROM staff_users WHERE id = $1 LIMIT 1`,
            [id]
          );
          if (!existing.rows.length) {
            sendJson(res, 404, {
              error: "Usuario interno no encontrado.",
            });
            return;
          }

          await pool.query(
            `
            UPDATE staff_users
            SET
              role = $1,
              zone_slug = CASE WHEN $1 = 'asesor' THEN zone_slug ELSE '' END,
              zone_label = CASE WHEN $1 = 'asesor' THEN zone_label ELSE '' END
            WHERE id = $2
            `,
            [role, id]
          );

          await pool.query(
            `DELETE FROM staff_sessions WHERE staff_user_id = $1`,
            [id]
          );
          sendJson(res, 200, { ok: true });
          return;
        }

        if (
          pathname.match(
            /^\/api\/admin\/staff-users\/\d+\/status$/
          ) &&
          req.method === "POST"
        ) {
          if (
            !requireStaffRole(
              staffAuth,
              res,
              ["admin"]
            )
          ) {
            return;
          }

          const id =
            pathname.split(
              "/"
            )[4];

          if (
            Number(id) ===
            Number(staffAuth.staff.id)
          ) {
            sendJson(res, 400, {
              error:
                "No puedes desactivar tu propia cuenta.",
            });
            return;
          }

          const body =
            await parseJsonBody(
              req
            );
          const active =
            parseBooleanFlag(
              body.active
            );

          const existing =
            await pool.query(
              `
              SELECT id, role
              FROM staff_users
              WHERE id = $1
              LIMIT 1
              `,
              [id]
            );
          const staffRow =
            existing.rows[0];

          if (!staffRow) {
            sendJson(res, 404, {
              error:
                "Usuario interno no encontrado.",
            });
            return;
          }

          if (!["asesor", "publicidad"].includes(staffRow.role)) {
            sendJson(res, 400, {
              error:
                "Desde este panel solo se activan o desactivan asesores y usuarios de Publicidad.",
            });
            return;
          }

          await pool.query(
            `
            UPDATE staff_users
            SET active = $1
            WHERE id = $2
            `,
            [active, id]
          );

          if (!active) {
            await pool.query(
              `
              DELETE FROM staff_sessions
              WHERE staff_user_id = $1
              `,
              [id]
            );
          }

          sendJson(res, 200, {
            ok: true,
          });
          return;
        }

        if (
          pathname ===
            "/api/admin/ad-campaigns" &&
          req.method === "GET"
        ) {
          if (
            !requireStaffRole(
              staffAuth,
              res,
              ["admin", "publicidad"]
            )
          ) {
            return;
          }

          const result =
            await pool.query(`
              SELECT *
              FROM ad_campaigns
              ORDER BY created_at DESC
            `);

          sendJson(res, 200, {
            items: result.rows.map(
              normalizeAdCampaign
            ),
          });
          return;
        }

        if (
          pathname ===
            "/api/admin/ad-campaigns" &&
          req.method === "POST"
        ) {
          if (
            !requireStaffRole(
              staffAuth,
              res,
              ["admin", "publicidad"]
            )
          ) {
            return;
          }

          await runMiddleware(
            req,
            res,
            upload.fields([
              {
                name: "media",
                maxCount: 1,
              },
              {
                name: "logo",
                maxCount: 1,
              },
              {
                name: "product",
                maxCount: 1,
              },
            ])
          );

          const body = req.body || {};
          const advertiserName =
            cleanLimitedText(
              body.advertiserName,
              120
            );
          const title =
            cleanLimitedText(
              body.title ||
                "Publicidad",
              60
            );
          const message =
            cleanLimitedText(
              body.message,
              180
            );
          const ctaLabel =
            cleanLimitedText(
              body.ctaLabel ||
                "Anunciar",
              40
            );
          const creativeType =
            normalizeAdCreativeType(
              body.creativeType
            );
          const templateStyle =
            normalizeAdTemplateStyle(
              body.templateStyle
            );
          const accentColor =
            normalizeHexColor(
              body.accentColor
            );
          const targetUrl =
            normalizeExternalUrl(
              body.targetUrl
            );
          const startDate =
            parseDateOnly(
              body.startDate
            );
          const endDate =
            parseDateOnly(
              body.endDate
            );
          const startsAt =
            startDate
              ? dateOnlyToStartIso(
                  startDate
                )
              : "";
          const endsAt =
            endDate
              ? dateOnlyToEndIso(
                  endDate
                )
              : "";
          const priority = Math.max(
            1,
            Math.min(
              10,
              Number(
                body.priority || 1
              )
            )
          );
          const status =
            AD_CAMPAIGN_STATUSES.has(
              cleanText(body.status)
            )
              ? cleanText(body.status)
              : "pausada";

          if (
            !advertiserName ||
            !message
          ) {
            sendJson(res, 400, {
              error:
                "Escribe cliente o marca y texto del banner.",
            });
            return;
          }

          if (targetUrl === null) {
            sendJson(res, 400, {
              error:
                "El enlace del anunciante debe comenzar con http:// o https://.",
            });
            return;
          }

          if (
            !startDate ||
            !endDate
          ) {
            sendJson(res, 400, {
              error:
                "Selecciona fecha de inicio y fecha de fin.",
            });
            return;
          }

          if (
            new Date(startsAt).getTime() >
            new Date(endsAt).getTime()
          ) {
            sendJson(res, 400, {
              error:
                "La fecha de inicio no puede ser posterior a la fecha de fin.",
            });
            return;
          }

          if (
            new Date(endsAt).getTime() <
            Date.now()
          ) {
            sendJson(res, 400, {
              error:
                "No puedes crear una campana vencida.",
            });
            return;
          }

          const files = req.files || {};
          const mediaFile =
            files.media?.[0] || null;
          const logoFile =
            files.logo?.[0] || null;
          const productFile =
            files.product?.[0] || null;
          let mediaPath = "";
          let mediaType = "";
          let logoPath = "";
          let productPath = "";

          if (
            creativeType === "template"
          ) {
            if (!logoFile) {
              sendJson(res, 400, {
                error:
                  "Sube el logo del anunciante para crear el banner animado.",
              });
              return;
            }

            const templateFiles = [
              {
                file: logoFile,
                label: "El logo",
              },
              productFile
                ? {
                    file: productFile,
                    label:
                      "La imagen del producto",
                  }
                : null,
            ].filter(Boolean);

            for (const item of templateFiles) {
              if (
                !ALLOWED_AD_IMAGE_TYPES.has(
                  item.file.mimetype || ""
                )
              ) {
                sendJson(res, 400, {
                  error:
                    `${item.label} debe ser JPG, PNG, WEBP o GIF.`,
                });
                return;
              }

              if (
                item.file.size >
                AD_MEDIA_MAX_BYTES
              ) {
                sendJson(res, 400, {
                  error:
                    `${item.label} no debe superar 15 MB.`,
                });
                return;
              }
            }

            const uploadedLogo =
              await uploadFileToStorage(
                logoFile,
                {
                  resource_type:
                    "image",
                  folder:
                    "parchar/ad-templates",
                }
              );
            logoPath =
              uploadedLogo.secure_url;

            if (productFile) {
              const uploadedProduct =
                await uploadFileToStorage(
                  productFile,
                  {
                    resource_type:
                      "image",
                    folder:
                      "parchar/ad-templates",
                  }
                );
              productPath =
                uploadedProduct.secure_url;
            }
          } else {
            if (!mediaFile) {
              sendJson(res, 400, {
                error:
                  "Sube la imagen o video de la pauta.",
              });
              return;
            }

            if (
              !ALLOWED_AD_MEDIA_TYPES.has(
                mediaFile.mimetype || ""
              )
            ) {
              sendJson(res, 400, {
                error:
                  "La publicidad debe ser JPG, PNG, WEBP, GIF, MP4, WEBM o MOV.",
              });
              return;
            }

            if (
              mediaFile.size >
              AD_MEDIA_MAX_BYTES
            ) {
              sendJson(res, 400, {
                error:
                  "El archivo de publicidad no debe superar 15 MB.",
              });
              return;
            }

            const uploadedMedia =
              await uploadFileToStorage(
                mediaFile,
                {
                  resource_type:
                    "auto",
                  folder:
                    "parchar/ads",
                }
              );
            mediaPath =
              uploadedMedia.secure_url;
            mediaType =
              mediaFile.mimetype;
          }

          await pool.query(
            `
            INSERT INTO ad_campaigns (
              advertiser_name,
              title,
              message,
              cta_label,
              creative_type,
              template_style,
              logo_path,
              product_path,
              accent_color,
              media_path,
              media_type,
              target_url,
              starts_at,
              ends_at,
              priority,
              status,
              created_by,
              updated_at
            )
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,NOW())
            `,
            [
              advertiserName,
              title,
              message,
              ctaLabel,
              creativeType,
              templateStyle,
              logoPath,
              productPath,
              accentColor,
              mediaPath,
              mediaType,
              targetUrl || "",
              startsAt,
              endsAt,
              priority,
              status,
              staffAuth.staff.username,
            ]
          );

          sendJson(res, 201, {
            ok: true,
          });
          return;
        }

        if (
          pathname.match(
            /^\/api\/admin\/ad-campaigns\/\d+\/status$/
          ) &&
          req.method === "POST"
        ) {
          if (
            !requireStaffRole(
              staffAuth,
              res,
              ["admin", "publicidad"]
            )
          ) {
            return;
          }

          const id =
            pathname.split(
              "/"
            )[4];
          const body =
            await parseJsonBody(
              req
            );
          const status =
            cleanText(
              body.status
            );

          if (
            !AD_CAMPAIGN_STATUSES.has(
              status
            )
          ) {
            sendJson(res, 400, {
              error:
                "Estado de campana invalido.",
            });
            return;
          }

          const existing =
            await pool.query(
              `
              SELECT *
              FROM ad_campaigns
              WHERE id = $1
              LIMIT 1
              `,
              [id]
            );
          const campaign =
            existing.rows[0];

          if (!campaign) {
            sendJson(res, 404, {
              error:
                "Campana no encontrada.",
            });
            return;
          }

          if (
            status === "activa" &&
            new Date(
              campaign.ends_at
            ).getTime() < Date.now()
          ) {
            sendJson(res, 400, {
              error:
                "No puedes activar una campana vencida.",
            });
            return;
          }

          await pool.query(
            `
            UPDATE ad_campaigns
            SET status = $1,
                updated_at = NOW()
            WHERE id = $2
            `,
            [
              status,
              id,
            ]
          );

          sendJson(res, 200, {
            ok: true,
          });
          return;
        }

        if (
          pathname.match(
            /^\/api\/admin\/ad-campaigns\/\d+\/priority$/
          ) &&
          req.method === "POST"
        ) {
          if (
            !requireStaffRole(
              staffAuth,
              res,
              ["admin", "publicidad"]
            )
          ) {
            return;
          }

          const id =
            pathname.split(
              "/"
            )[4];
          const body =
            await parseJsonBody(
              req
            );
          const priority = Math.max(
            1,
            Math.min(
              10,
              Number(
                body.priority || 1
              )
            )
          );

          if (
            !Number.isFinite(
              priority
            )
          ) {
            sendJson(res, 400, {
              error:
                "Prioridad invalida.",
            });
            return;
          }

          const result =
            await pool.query(
              `
              UPDATE ad_campaigns
              SET priority = $1,
                  updated_at = NOW()
              WHERE id = $2
              `,
              [
                priority,
                id,
              ]
            );

          if (!result.rowCount) {
            sendJson(res, 404, {
              error:
                "Campana no encontrada.",
            });
            return;
          }

          sendJson(res, 200, {
            ok: true,
            priority,
          });
          return;
        }

        if (
          pathname.match(
            /^\/api\/admin\/ad-campaigns\/\d+\/schedule$/
          ) &&
          req.method === "POST"
        ) {
          if (
            !requireStaffRole(
              staffAuth,
              res,
              ["admin", "publicidad"]
            )
          ) {
            return;
          }

          const id =
            pathname.split(
              "/"
            )[4];
          const body =
            await parseJsonBody(
              req
            );
          const startDate =
            parseDateOnly(
              body.startDate
            );
          const endDate =
            parseDateOnly(
              body.endDate
            );
          const startsAt =
            startDate
              ? dateOnlyToStartIso(
                  startDate
                )
              : "";
          const endsAt =
            endDate
              ? dateOnlyToEndIso(
                  endDate
                )
              : "";
          const requestedStatus =
            cleanText(body.status);

          if (
            !startDate ||
            !endDate
          ) {
            sendJson(res, 400, {
              error:
                "Selecciona fecha de inicio y fecha de fin.",
            });
            return;
          }

          if (
            new Date(startsAt).getTime() >
            new Date(endsAt).getTime()
          ) {
            sendJson(res, 400, {
              error:
                "La fecha de inicio no puede ser posterior a la fecha de fin.",
            });
            return;
          }

          if (
            new Date(endsAt).getTime() <
            Date.now()
          ) {
            sendJson(res, 400, {
              error:
                "La nueva fecha de fin no puede estar vencida.",
            });
            return;
          }

          if (
            requestedStatus &&
            !AD_CAMPAIGN_STATUSES.has(
              requestedStatus
            )
          ) {
            sendJson(res, 400, {
              error:
                "Estado de campana invalido.",
            });
            return;
          }

          const existing =
            await pool.query(
              `
              SELECT *
              FROM ad_campaigns
              WHERE id = $1
              LIMIT 1
              `,
              [id]
            );
          const campaign =
            existing.rows[0];

          if (!campaign) {
            sendJson(res, 404, {
              error:
                "Campana no encontrada.",
            });
            return;
          }

          const nextStatus =
            requestedStatus ||
            campaign.status ||
            "pausada";

          await pool.query(
            `
            UPDATE ad_campaigns
            SET starts_at = $1,
                ends_at = $2,
                status = $3,
                updated_at = NOW()
            WHERE id = $4
            `,
            [
              startsAt,
              endsAt,
              nextStatus,
              id,
            ]
          );

          const updated =
            await pool.query(
              `
              SELECT *
              FROM ad_campaigns
              WHERE id = $1
              LIMIT 1
              `,
              [id]
            );

          sendJson(res, 200, {
            ok: true,
            item: normalizeAdCampaign(
              updated.rows[0]
            ),
          });
          return;
        }

        if (
          pathname.match(
            /^\/api\/admin\/ad-campaigns\/\d+\/delete$/
          ) &&
          req.method === "POST"
        ) {
          if (
            !requireStaffRole(
              staffAuth,
              res,
              ["admin", "publicidad"]
            )
          ) {
            return;
          }

          const id =
            pathname.split(
              "/"
            )[4];

          await pool.query(
            `
            DELETE FROM ad_campaigns
            WHERE id = $1
            `,
            [id]
          );

          sendJson(res, 200, {
            ok: true,
          });
          return;
        }

        if (
          pathname ===
            "/api/admin/brand" &&
          req.method === "GET"
        ) {
          if (
            !requireStaffRole(
              staffAuth,
              res,
              ["admin"]
            )
          ) {
            return;
          }

          sendJson(res, 200, {
            brand:
              await getBrandSettings(),
          });
          return;
        }

        if (
          pathname === "/api/admin/standard-design" &&
          req.method === "GET"
        ) {
          if (!requireStaffRole(staffAuth, res, ["admin"])) return;
          const activeDesignId = await getStandardDesignSettings();
          sendJson(res, 200, {
            designs: STANDARD_DESIGNS,
            activeDesignId,
          });
          return;
        }

        if (
          pathname === "/api/admin/standard-design" &&
          req.method === "POST"
        ) {
          if (!requireStaffRole(staffAuth, res, ["admin"])) return;
          const body = await parseJsonBody(req);
          if (!STANDARD_DESIGNS.some((design) => design.id === body.designId)) {
            sendJson(res, 400, { error: "Selecciona uno de los diseños disponibles." });
            return;
          }
          const activeDesignId = await saveStandardDesignSettings(body.designId);
          sendJson(res, 200, {
            ok: true,
            activeDesignId,
            activeDesign: getStandardDesign(activeDesignId),
          });
          return;
        }

        if (
          pathname ===
            "/api/admin/brand" &&
          req.method === "POST"
        ) {
          if (
            !requireStaffRole(
              staffAuth,
              res,
              ["admin"]
            )
          ) {
            return;
          }

          await runMiddleware(
            req,
            res,
            upload.fields([
              {
                name: "homeLogo",
                maxCount: 1,
              },
              {
                name: "appIcon",
                maxCount: 1,
              },
            ])
          );

          const body = req.body || {};
          const files =
            req.files || {};
          const current =
            await getBrandSettings();
          let homeLogoPath =
            current.homeLogoIsCustom
              ? current.homeLogoPath
              : "";
          let homeLogoType =
            current.homeLogoIsCustom
              ? current.homeLogoType
              : "";
          let appIconPath =
            current.appIconIsCustom
              ? current.appIconPath
              : "";
          let appIconType =
            current.appIconIsCustom
              ? current.appIconType
              : "";

          if (
            parseBooleanFlag(
              body.clearHomeLogo
            )
          ) {
            homeLogoPath = "";
            homeLogoType = "";
          }

          if (
            parseBooleanFlag(
              body.clearAppIcon
            )
          ) {
            appIconPath = "";
            appIconType = "";
          }

          const homeLogoFile =
            files.homeLogo?.[0] ||
            null;
          const appIconFile =
            files.appIcon?.[0] ||
            null;

          if (homeLogoFile) {
            const detectedMime =
              getUploadMime(
                homeLogoFile
              );

            if (
              !hasAllowedUploadType(
                homeLogoFile,
                ALLOWED_BRAND_LOGO_TYPES
              )
            ) {
              sendJson(res, 400, {
                error:
                  "El logo de inicio debe ser JPG, PNG, WEBP, GIF, MP4, WEBM o MOV.",
              });
              return;
            }

            if (
              homeLogoFile.size >
              BRAND_LOGO_MAX_BYTES
            ) {
              sendJson(res, 400, {
                error:
                  "El logo de inicio no debe superar 25 MB.",
              });
              return;
            }

            homeLogoFile.mimetype =
              detectedMime ||
              homeLogoFile.mimetype;
            const uploadedLogo =
              await uploadFileToStorage(
                homeLogoFile,
                {
                  resource_type: "auto",
                  folder:
                    "parchar/brand",
                }
              );
            homeLogoPath =
              uploadedLogo.secure_url;
            homeLogoType =
              detectedMime;
          }

          if (appIconFile) {
            const detectedMime =
              getUploadMime(
                appIconFile
              );

            if (
              !hasAllowedUploadType(
                appIconFile,
                ALLOWED_BRAND_ICON_TYPES
              )
            ) {
              sendJson(res, 400, {
                error:
                  "El icono instalable de la app debe ser imagen JPG, PNG, WEBP o GIF. No puede ser video MP4.",
              });
              return;
            }

            if (
              appIconFile.size >
              BRAND_ICON_MAX_BYTES
            ) {
              sendJson(res, 400, {
                error:
                  "El icono de la app no debe superar 10 MB.",
              });
              return;
            }

            appIconFile.mimetype =
              detectedMime ||
              appIconFile.mimetype;
            const uploadedIcon =
              await uploadFileToStorage(
                appIconFile,
                {
                  resource_type: "auto",
                  folder:
                    "parchar/brand",
                }
              );
            appIconPath =
              uploadedIcon.secure_url;
            appIconType =
              detectedMime;
          }

          await pool.query(
            `
            UPDATE brand_settings
            SET
              home_logo_path = $1,
              home_logo_type = $2,
              app_icon_path = $3,
              app_icon_type = $4,
              updated_at = NOW()
            WHERE id = 1
            `,
            [
              homeLogoPath,
              homeLogoType,
              appIconPath,
              appIconType,
            ]
          );

          sendJson(res, 200, {
            ok: true,
            brand:
              await getBrandSettings(),
          });
          return;
        }

        if (
          pathname ===
            "/api/admin/ad-banner" &&
          req.method === "GET"
        ) {
          if (
            !requireStaffRole(
              staffAuth,
              res,
              ["admin"]
            )
          ) {
            return;
          }

          const result =
            await pool.query(`
              SELECT *
              FROM ad_banner_settings
              WHERE id = 1
              LIMIT 1
            `);

          sendJson(res, 200, {
            banner:
              normalizeAdBanner(
                result.rows[0]
              ),
          });
          return;
        }

        if (
          pathname ===
            "/api/admin/ad-banner" &&
          req.method === "POST"
        ) {
          if (
            !requireStaffRole(
              staffAuth,
              res,
              ["admin"]
            )
          ) {
            return;
          }

          await runMiddleware(
            req,
            res,
            upload.single("media")
          );

          const body = req.body || {};
          const enabled =
            parseBooleanFlag(
              body.enabled
            );
          const title =
            cleanLimitedText(
              body.title ||
                "Publicidad",
              60
            );
          const message =
            cleanLimitedText(
              body.message,
              180
            );
          const ctaLabel =
            cleanLimitedText(
              body.ctaLabel ||
                "Anunciar",
              40
            );
          const advertiserName =
            cleanLimitedText(
              body.advertiserName,
              120
            );
          const targetUrl =
            normalizeExternalUrl(
              body.targetUrl
            );
          const clearMedia =
            parseBooleanFlag(
              body.clearMedia
            );

          if (!message) {
            sendJson(res, 400, {
              error:
                "Escribe el texto del banner.",
            });
            return;
          }

          if (enabled && !advertiserName) {
            sendJson(res, 400, {
              error:
                "Escribe el cliente o marca antes de activar la campana.",
            });
            return;
          }

          if (targetUrl === null) {
            sendJson(res, 400, {
              error:
                "El enlace del anunciante debe comenzar con http:// o https://.",
            });
            return;
          }

          const currentResult =
            await pool.query(`
              SELECT media_path, media_type
              FROM ad_banner_settings
              WHERE id = 1
              LIMIT 1
            `);
          let mediaPath =
            currentResult.rows[0]
              ?.media_path || "";
          let mediaType =
            currentResult.rows[0]
              ?.media_type || "";

          if (clearMedia) {
            mediaPath = "";
            mediaType = "";
          }

          const mediaFile = req.file;

          if (mediaFile) {
            if (
              !ALLOWED_AD_MEDIA_TYPES.has(
                mediaFile.mimetype || ""
              )
            ) {
              sendJson(res, 400, {
                error:
                  "La publicidad debe ser JPG, PNG, WEBP, GIF, MP4, WEBM o MOV.",
              });
              return;
            }

            if (
              mediaFile.size >
              AD_MEDIA_MAX_BYTES
            ) {
              sendJson(res, 400, {
                error:
                  "El archivo de publicidad no debe superar 15 MB.",
              });
              return;
            }

            const uploadedMedia =
              await uploadFileToStorage(
                mediaFile,
                {
                  resource_type: "auto",
                  folder:
                    "parchar/ads",
                }
              );
            mediaPath =
              uploadedMedia.secure_url;
            mediaType =
              mediaFile.mimetype;
          }

          if (enabled && !mediaPath) {
            sendJson(res, 400, {
              error:
                "Sube una imagen o video antes de activar la campana.",
            });
            return;
          }

          await pool.query(
            `
            UPDATE ad_banner_settings
            SET
              enabled = $1,
              title = $2,
              message = $3,
              cta_label = $4,
              advertiser_name = $5,
              media_path = $6,
              media_type = $7,
              target_url = $8,
              updated_at = NOW()
            WHERE id = 1
            `,
            [
              enabled,
              title,
              message,
              ctaLabel,
              advertiserName,
              mediaPath,
              mediaType,
              targetUrl,
            ]
          );

          sendJson(res, 200, {
            ok: true,
          });
          return;
        }

        if (
          pathname ===
            "/api/admin/ad-requests" &&
          req.method === "GET"
        ) {
          if (
            !requireStaffRole(
              staffAuth,
              res,
              ["admin", "publicidad"]
            )
          ) {
            return;
          }

          const result =
            await pool.query(`
              SELECT *
              FROM ad_requests
              ORDER BY created_at DESC
            `);

          sendJson(res, 200, {
            items:
              result.rows,
          });
          return;
        }

        if (
          pathname.match(
            /^\/api\/admin\/ad-requests\/\d+\/resolve$/
          ) &&
          req.method === "POST"
        ) {
          if (
            !requireStaffRole(
              staffAuth,
              res,
              ["admin", "publicidad"]
            )
          ) {
            return;
          }

          const id =
            pathname.split(
              "/"
            )[4];

          await pool.query(
            `
            UPDATE ad_requests
            SET
              status = 'contactado',
              contacted_by = $1,
              contacted_at = NOW()
            WHERE id = $2
            `,
            [
              staffAuth.staff.username,
              id,
            ]
          );
          await logAdvisorActivity({
            staffAuth,
            actionType:
              "resolve_ad_request",
            entityType: "ad_request",
            entityId: id,
            notes:
              "Solicitud de pauta contactada",
          });

          sendJson(res, 200, {
            ok: true,
          });
          return;
        }

        if (
          pathname.match(
            /^\/api\/admin\/businesses\/\d+\/approve$/
          ) &&
          req.method === "POST"
        ) {
          if (
            !requireStaffRole(
              staffAuth,
              res,
              ["admin", "asesor"]
            )
          ) {
            return;
          }

          const id =
            pathname.split(
              "/"
            )[4];
          const existing =
            await pool.query(
              `
              SELECT *
              FROM businesses
              WHERE id = $1
              LIMIT 1
              `,
              [id]
            );
          const business =
            existing.rows[0];
          if (!business) {
            sendJson(res, 404, { error: "Local no encontrado." });
            return;
          }
          if (!business.rut_document || !business.commerce_document) {
            sendJson(res, 400, {
              error: "Para aprobar el local se requieren el RUT y la Cámara de Comercio. Solicita al propietario que complete los documentos.",
            });
            return;
          }
          const nearest =
            business
              ? findNearestCoverageZone(
                  Number(
                    business.latitude
                  ),
                  Number(
                    business.longitude
                  )
                )
              : null;

          await pool.query(
            `
            UPDATE businesses
            SET
              status = 'activo',
              reviewed_by = $1,
              reviewed_at = NOW(),
              review_note = $2
            WHERE id = $3
            `,
            [
              staffAuth.staff.username,
              "Aprobado",
              id,
            ]
          );
          await logAdvisorActivity({
            staffAuth,
            actionType:
              "approve_business",
            entityType: "business",
            entityId: id,
            zoneSlug:
              nearest?.zone?.slug || "",
            zoneLabel:
              nearest?.zone?.label || "",
            notes:
              business?.business_name ||
              "Local aprobado",
          });

          sendJson(res, 200, {
            ok: true,
          });
          return;
        }

        if (
          pathname.match(
            /^\/api\/admin\/businesses\/\d+\/reject$/
          ) &&
          req.method === "POST"
        ) {
          if (
            !requireStaffRole(
              staffAuth,
              res,
              ["admin", "asesor"]
            )
          ) {
            return;
          }

          const id =
            pathname.split(
              "/"
            )[4];
          const existing =
            await pool.query(
              `
              SELECT *
              FROM businesses
              WHERE id = $1
              LIMIT 1
              `,
              [id]
            );
          const business =
            existing.rows[0];
          const nearest =
            business
              ? findNearestCoverageZone(
                  Number(
                    business.latitude
                  ),
                  Number(
                    business.longitude
                  )
                )
              : null;

          const body =
            await parseJsonBody(
              req
            );
          const reason =
            cleanLimitedText(
              body.reason,
              180
            );

          await pool.query(
            `
            UPDATE businesses
            SET
              status = 'rechazado',
              reviewed_by = $1,
              reviewed_at = NOW(),
              review_note = $2
            WHERE id = $3
            `,
            [
              staffAuth.staff.username,
              reason || "Rechazado",
              id,
            ]
          );
          await logAdvisorActivity({
            staffAuth,
            actionType:
              "reject_business",
            entityType: "business",
            entityId: id,
            zoneSlug:
              nearest?.zone?.slug || "",
            zoneLabel:
              nearest?.zone?.label || "",
            notes:
              reason ||
              business?.business_name ||
              "Local rechazado",
          });

          sendJson(res, 200, {
            ok: true,
            message: reason
              ? `Negocio rechazado: ${reason}`
              : "Negocio rechazado.",
          });
          return;
        }

        if (
          pathname.match(
            /^\/api\/admin\/businesses\/\d+\/pause$/
          ) &&
          req.method === "POST"
        ) {
          if (
            !requireStaffRole(
              staffAuth,
              res,
              ["admin"]
            )
          ) {
            return;
          }

          const id =
            pathname.split(
              "/"
            )[4];

          await pool.query(
            `
            UPDATE businesses
            SET
              status = 'pausado',
              reviewed_by = $1,
              reviewed_at = NOW(),
              review_note = $2
            WHERE id = $3
            `,
            [
              staffAuth.staff.username,
              "Pausado por admin",
              id,
            ]
          );

          sendJson(res, 200, {
            ok: true,
          });
          return;
        }

        if (
          pathname.match(
            /^\/api\/admin\/businesses\/\d+\/activate$/
          ) &&
          req.method === "POST"
        ) {
          if (
            !requireStaffRole(
              staffAuth,
              res,
              ["admin"]
            )
          ) {
            return;
          }

          const id =
            pathname.split(
              "/"
            )[4];

          await pool.query(
            `
            UPDATE businesses
            SET
              status = 'activo',
              reviewed_by = $1,
              reviewed_at = NOW(),
              review_note = $2
            WHERE id = $3
            `,
            [
              staffAuth.staff.username,
              "Activado por admin",
              id,
            ]
          );

          sendJson(res, 200, {
            ok: true,
          });
          return;
        }

        if (
          pathname.match(
            /^\/api\/admin\/businesses\/\d+\/edit$/
          ) &&
          req.method === "POST"
        ) {
          if (
            !requireStaffRole(
              staffAuth,
              res,
              ["admin"]
            )
          ) {
            return;
          }

          const id =
            pathname.split(
              "/"
            )[4];

          const body =
            await parseJsonBody(
              req
            );
          const businessName =
            cleanText(
              body.businessName
            );
          const category =
            normalizeCategory(
              body.category
            );

          if (
            !businessName ||
            !ALLOWED_CATEGORIES.has(
              category
            )
          ) {
            sendJson(res, 400, {
              error:
                "Debes enviar nombre y categoria validos.",
            });
            return;
          }

          await pool.query(
            `
            UPDATE businesses
            SET business_name = $1,
                category = $2
            WHERE id = $3
            `,
            [
              businessName,
              category,
              id,
            ]
          );

          sendJson(res, 200, {
            ok: true,
          });
          return;
        }

        if (
          pathname.match(
            /^\/api\/admin\/businesses\/\d+\/delete$/
          ) &&
          req.method === "POST"
        ) {
          if (
            !requireStaffRole(
              staffAuth,
              res,
              ["admin"]
            )
          ) {
            return;
          }

          const id =
            pathname.split(
              "/"
            )[4];

          await pool.query(
            `
            DELETE FROM businesses
            WHERE id = $1
            `,
            [id]
          );

          sendJson(res, 200, {
            ok: true,
          });
          return;
        }

        if (
          pathname.match(
            /^\/api\/businesses\/\d+\/parchar$/
          ) &&
          req.method === "POST"
        ) {
          const id =
            pathname.split(
              "/"
            )[3];
          const body =
            await parseJsonBody(
              req
            );
          const visitorKey =
            getRequestVisitorKey(
              req,
              body.visitorKey,
            );

          const business =
            await pool.query(
              `
              SELECT id
              FROM businesses
              WHERE id = $1 AND status = 'activo'
              LIMIT 1
              `,
              [id]
            );

          if (!business.rows.length) {
            sendJson(res, 404, {
              error:
                "Local no disponible.",
            });
            return;
          }

          let already = false;

          try {
            await pool.query(
              `
              INSERT INTO business_parches (
                business_id,
                visitor_key
              )
              VALUES ($1,$2)
              `,
              [id, visitorKey]
            );
          } catch {
            already = true;
          }

          const countResult =
            await pool.query(
              `
              SELECT COUNT(*) AS count
              FROM business_parches
              WHERE business_id = $1
              `,
              [id]
            );

          sendJson(res, 200, {
            ok: true,
            already,
            count: Number(
              countResult.rows[0]
                ?.count || 0
            ),
          });
          return;
        }

        if (
          pathname.match(
            /^\/api\/businesses\/\d+\/reviews$/
          ) &&
          req.method === "POST"
        ) {
          const id =
            pathname.split(
              "/"
            )[3];

          await runMiddleware(
            req,
            res,
            upload.single("reviewVideo")
          );

          const business =
            await pool.query(
              `
              SELECT id
              FROM businesses
              WHERE id = $1 AND status = 'activo'
              LIMIT 1
              `,
              [id]
            );

          if (!business.rows.length) {
            sendJson(res, 404, {
              error:
                "Local no disponible.",
            });
            return;
          }

          const videoFile = req.file;
          const visitorKey =
            getRequestVisitorKey(
              req,
              req.body?.visitorKey,
            );
          const videoSeconds =
            Number(
              req.body
                ?.videoDurationSeconds
            );

          if (!videoFile) {
            sendJson(res, 400, {
              error:
                "Debes grabar una resena en video.",
            });
            return;
          }

          if (
            !isAllowedReviewVideo(
              videoFile
            )
          ) {
            sendJson(res, 400, {
              error:
                "La resena debe ser video MP4, WEBM o MOV.",
            });
            return;
          }

          if (
            videoFile.size >
            REVIEW_VIDEO_MAX_BYTES
          ) {
            sendJson(res, 400, {
              error:
                "La resena no debe superar 25 MB.",
            });
            return;
          }

          if (
            !Number.isFinite(
              videoSeconds
            ) ||
            Math.abs(
              videoSeconds -
                REVIEW_VIDEO_SECONDS
            ) >
              REVIEW_VIDEO_TOLERANCE_SECONDS
          ) {
            sendJson(res, 400, {
              error:
                "La resena debe durar 15 segundos.",
            });
            return;
          }

          const uploadedReview =
            await uploadFileToStorage(
              videoFile,
              {
                resource_type:
                  "video",
                folder:
                  "parchar/reviews",
              }
            );

          const expiresAtSql =
            USE_POSTGRES
              ? "NOW() + INTERVAL '15 days'"
              : "datetime('now', '+15 days')";

          await pool.query(
            `
            INSERT INTO business_reviews (
              business_id,
              visitor_key,
              video_path,
              video_seconds,
              status,
              expires_at
            )
            VALUES (
              $1,$2,$3,$4,'activa',${expiresAtSql}
            )
            `,
            [
              id,
              visitorKey,
              uploadedReview.secure_url,
              Number(
                videoSeconds.toFixed(
                  2
                )
              ),
            ]
          );

          sendJson(res, 201, {
            ok: true,
            message:
              "Resena publicada por 15 dias.",
          });
          return;
        }

        if (
          pathname ===
            "/api/social/reviews" &&
          req.method === "GET"
        ) {
          const reviews =
            await pool.query(`
              SELECT
                r.id,
                r.business_id,
                r.video_path,
                r.video_seconds,
                r.expires_at,
                r.created_at,
                b.business_name,
                b.category,
                b.city,
                b.address,
                COALESCE((
                  SELECT COUNT(*)
                  FROM business_parches p
                  WHERE p.business_id = b.id
                ), 0) AS parchar_count
              FROM business_reviews r
              JOIN businesses b
                ON b.id = r.business_id
              WHERE
                r.status = 'activa'
                AND r.expires_at > CURRENT_TIMESTAMP
                AND b.status = 'activo'
              ORDER BY r.created_at DESC
              LIMIT 60
            `);

          sendJson(res, 200, {
            items: reviews.rows,
          });
          return;
        }

        if (
          pathname.match(
            /^\/api\/social\/reviews\/\d+\/report$/
          ) &&
          req.method === "POST"
        ) {
          const id =
            pathname.split(
              "/"
            )[4];
          const body =
            await parseJsonBody(req);
          const visitorKey =
            getRequestVisitorKey(
              req,
              body.visitorKey
            );
          const reason =
            cleanLimitedText(
              body.reason,
              80
            );
          const details =
            cleanLimitedText(
              body.details,
              500
            );

          if (!reason) {
            sendJson(res, 400, {
              error:
                "Selecciona un motivo para denunciar.",
            });
            return;
          }

          const review =
            await pool.query(
              `
              SELECT r.id
              FROM business_reviews r
              JOIN businesses b
                ON b.id = r.business_id
              WHERE
                r.id = $1
                AND r.status = 'activa'
                AND r.expires_at > CURRENT_TIMESTAMP
                AND b.status = 'activo'
              LIMIT 1
              `,
              [id]
            );

          if (!review.rows.length) {
            sendJson(res, 404, {
              error:
                "La resena ya no esta disponible.",
            });
            return;
          }

          let already = false;

          try {
            await pool.query(
              `
              INSERT INTO business_review_reports (
                review_id,
                visitor_key,
                reason,
                details
              )
              VALUES ($1,$2,$3,$4)
              `,
              [
                id,
                visitorKey,
                reason,
                details,
              ]
            );
          } catch {
            already = true;
          }

          sendJson(res, 200, {
            ok: true,
            already,
            message: already
              ? "Ya habias denunciado esta resena."
              : "Denuncia enviada a moderacion.",
          });
          return;
        }

        if (
          pathname ===
            "/api/admin/reviews" &&
          req.method === "GET"
        ) {
          if (
            !requireStaffRole(
              staffAuth,
              res,
              ["admin", "asesor"]
            )
          ) {
            return;
          }

          const reviews =
            await pool.query(`
              SELECT
                r.id,
                r.business_id,
                r.video_path,
                r.video_seconds,
                r.status,
                r.expires_at,
                r.created_at,
                COALESCE((
                  SELECT COUNT(*)
                  FROM business_review_reports rr
                  WHERE
                    rr.review_id = r.id
                    AND rr.status = 'pendiente'
                ), 0) AS report_count,
                (
                  SELECT rr.reason
                  FROM business_review_reports rr
                  WHERE
                    rr.review_id = r.id
                    AND rr.status = 'pendiente'
                  ORDER BY rr.created_at DESC
                  LIMIT 1
                ) AS latest_report_reason,
                (
                  SELECT rr.details
                  FROM business_review_reports rr
                  WHERE
                    rr.review_id = r.id
                    AND rr.status = 'pendiente'
                  ORDER BY rr.created_at DESC
                  LIMIT 1
                ) AS latest_report_details,
                (
                  SELECT rr.created_at
                  FROM business_review_reports rr
                  WHERE
                    rr.review_id = r.id
                    AND rr.status = 'pendiente'
                  ORDER BY rr.created_at DESC
                  LIMIT 1
                ) AS latest_report_at,
                b.business_name,
                b.category,
                b.city
              FROM business_reviews r
              JOIN businesses b
                ON b.id = r.business_id
              ORDER BY r.created_at DESC
              LIMIT 100
            `);

          sendJson(res, 200, {
            items: reviews.rows,
          });
          return;
        }

        if (
          pathname.match(
            /^\/api\/admin\/reviews\/\d+\/remove$/
          ) &&
          req.method === "POST"
        ) {
          if (
            !requireStaffRole(
              staffAuth,
              res,
              ["admin", "asesor"]
            )
          ) {
            return;
          }

          const id =
            pathname.split(
              "/"
            )[4];

          await pool.query(
            `
            UPDATE business_reviews
            SET status = 'retirada'
            WHERE id = $1
            `,
            [id]
          );

          await pool.query(
            `
            UPDATE business_review_reports
            SET status = 'resuelta'
            WHERE review_id = $1
            `,
            [id]
          );

          sendJson(res, 200, {
            ok: true,
            message:
              "Resena retirada del muro.",
          });
          return;
        }

        if (
          ["/api/bike/routes", "/api/bike/cycleways", "/api/bike/mtb"].includes(pathname) &&
          req.method === "GET"
        ) {
          const latText = requestUrl.searchParams.get("lat");
          const lngText = requestUrl.searchParams.get("lng");
          const lat = latText === null ? 6.2442 : Number(latText);
          const lng = lngText === null ? -75.5812 : Number(lngText);
          const radius = Number(requestUrl.searchParams.get("radius") || 25);
          if (!isWithinAntioquiaBounds(lat, lng) || ![10, 25, 40].includes(radius)) {
            sendJson(res, 400, { error: "Ubicacion o radio no valido para Antioquia." });
            return;
          }
          try {
            const kind = pathname.split("/").pop();
            const items = await bikeRoutes.listRoutes(kind, lat, lng, radius);
            sendJson(res, 200, { items, centre: { lat, lng }, radius_km: radius });
          } catch (error) {
            console.error("Bike routes source:", error);
            sendJson(res, 503, { error: "La fuente de rutas no responde. Intenta de nuevo mas tarde." });
          }
          return;
        }

        if (pathname.startsWith("/api/bike/route/") && req.method === "GET") {
          const parts = pathname.split("/");
          const id = decodeURIComponent(parts[4] || "");
          const route = bikeRoutes.routeById(id);
          if (!route) {
            sendJson(res, 404, { error: "Ruta no disponible. Actualiza la lista." });
            return;
          }
          if (parts[5] === "stops") {
            const [businesses, sites] = await Promise.all([
              pool.query("SELECT id, business_name AS name, category, city, latitude, longitude FROM businesses WHERE status = 'activo'"),
              pool.query("SELECT id, name, site_type, city, latitude, longitude FROM open_sites WHERE status = 'activo'"),
            ]);
            const items = [
              ...businesses.rows.map((row) => ({ ...row, kind: "business" })),
              ...sites.rows.map((row) => ({ ...row, kind: "site" })),
            ].filter((row) => row.latitude !== null && row.longitude !== null)
              .map((row) => ({
                id: row.id, name: row.name, kind: row.kind,
                category: row.category || row.site_type || null, city: row.city || null,
                latitude: Number(row.latitude), longitude: Number(row.longitude),
                distance_from_route_km: bikeRoutes.nearLineKm(
                  { lat: Number(row.latitude), lng: Number(row.longitude) }, route.geometry
                ),
              }))
              .filter((row) => Number.isFinite(row.distance_from_route_km) && row.distance_from_route_km <= 0.75)
              .sort((a, b) => a.distance_from_route_km - b.distance_from_route_km)
              .slice(0, 30);
            sendJson(res, 200, { items });
            return;
          }
          if (parts.length === 5) {
            sendJson(res, 200, { route });
            return;
          }
          sendJson(res, 404, { error: "Ruta no encontrada." });
          return;
        }

        if (
          pathname ===
            "/api/recommendations/track" &&
          req.method === "POST"
        ) {
          const body = await parseJsonBody(req);
          const entityType = cleanText(body.entityType).toLowerCase();
          const entityId = Number(body.entityId);
          const eventType = cleanText(body.eventType).toLowerCase();
          const visitorKey = cleanText(body.visitorKey).toLowerCase();
          const allowedEntityTypes = new Set(["site", "business"]);
          const allowedEventTypes = new Set([
            "view",
            "route",
            "call",
            "save",
            "open",
            "parchar",
          ]);

          if (
            !allowedEntityTypes.has(entityType) ||
            !Number.isSafeInteger(entityId) ||
            entityId <= 0 ||
            !allowedEventTypes.has(eventType) ||
            !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(visitorKey) ||
            (["call", "parchar"].includes(eventType) && entityType !== "business")
          ) {
            sendJson(res, 400, { error: "Evento de recomendacion invalido." });
            return;
          }

          const activeEntity = entityType === "site"
            ? await pool.query(
                "SELECT id FROM open_sites WHERE id = $1 AND status = 'activo' LIMIT 1",
                [entityId]
              )
            : await pool.query(
                "SELECT id FROM businesses WHERE id = $1 AND status = 'activo' LIMIT 1",
                [entityId]
              );

          if (!activeEntity.rows.length) {
            sendJson(res, 404, { error: "El elemento no esta activo." });
            return;
          }

          const eventDay = new Date().toISOString().slice(0, 10);
          await pool.query(
            `
            INSERT INTO recommendation_events (
              entity_type, entity_id, event_type, visitor_key, event_day
            )
            VALUES ($1, $2, $3, $4, $5)
            ON CONFLICT (entity_type, entity_id, event_type, visitor_key, event_day) DO NOTHING
            `,
            [entityType, entityId, eventType, visitorKey, eventDay]
          );

          sendJson(res, 202, { ok: true });
          return;
        }

        if (
          pathname ===
            "/api/recommendations/trending" &&
          req.method === "GET"
        ) {
          const now = new Date();
          const today = now.toISOString().slice(0, 10);
          if (lastRecommendationCleanupDay !== today) {
            const retentionDate = new Date(now);
            retentionDate.setUTCDate(retentionDate.getUTCDate() - 90);
            await pool.query(
              "DELETE FROM recommendation_events WHERE event_day < $1",
              [retentionDate.toISOString().slice(0, 10)]
            );
            lastRecommendationCleanupDay = today;
          }

          const cutoff = new Date(now);
          cutoff.setUTCDate(cutoff.getUTCDate() - 29);
          const [siteResult, businessResult, eventResult] = await Promise.all([
            pool.query(`
              SELECT *
              FROM open_sites
              WHERE status = 'activo'
              ORDER BY created_at DESC
            `),
            pool.query(`
              SELECT id, business_name, category, description, address, city, latitude, longitude, video_path, status, created_at
              FROM businesses
              WHERE status = 'activo'
              ORDER BY created_at DESC
              LIMIT 500
            `),
            pool.query(`
              SELECT entity_type, entity_id, event_type, COUNT(*) AS event_count
              FROM recommendation_events
              WHERE event_day >= $1
              GROUP BY entity_type, entity_id, event_type
            `, [cutoff.toISOString().slice(0, 10)]),
          ]);
          const burgerMasterPromotion = getBurgerMasterPromotionStatus();
          const sites = siteResult.rows.filter(
            (site) => burgerMasterPromotion.active || site.site_type !== "burgermaster"
          );
          const result = rankTrendingRecommendations(
            sites,
            businessResult.rows,
            eventResult.rows
          );

          sendJson(res, 200, result);
          return;
        }

        if (
          pathname ===
            "/api/sites/active" &&
          req.method === "GET"
        ) {
          const burgerMasterPromotion =
            getBurgerMasterPromotionStatus();
          const result =
            await pool.query(`
              SELECT *
              FROM open_sites
              WHERE status = 'activo'
              ORDER BY created_at DESC
            `);
          const items = result.rows
            .map(normalizeOpenSiteRow)
            .filter(
              (site) =>
                burgerMasterPromotion.active ||
                site.siteType !==
                  "burgermaster"
            );

          sendJson(res, 200, {
            items,
            promotions: {
              burgermaster:
                burgerMasterPromotion,
            },
          });
          return;
        }

        if (
          pathname ===
            "/api/businesses/approved" &&
          req.method === "GET"
        ) {
          const result =
            await pool.query(`
              SELECT *
              FROM businesses
              WHERE status = 'activo'
              ORDER BY created_at DESC
            `);
          const items =
            result.rows;

          for (const item of items) {
            const parches =
              await pool.query(
                `
                SELECT COUNT(*) AS count
                FROM business_parches
                WHERE business_id = $1
                `,
                [item.id]
              );

            const reviews =
              await pool.query(
                `
                SELECT
                  id,
                  video_path,
                  video_seconds,
                  expires_at,
                  created_at
                FROM business_reviews
                WHERE
                  business_id = $1
                  AND status = 'activa'
                  AND expires_at > CURRENT_TIMESTAMP
                ORDER BY created_at DESC
                LIMIT 3
                `,
                [item.id]
              );

            item.parchar_count =
              Number(
                parches.rows[0]
                  ?.count || 0
              );
            item.active_reviews =
              reviews.rows;
          }

          sendJson(res, 200, {
            items:
              items,
          });
          return;
        }

        if (
          pathname.startsWith(
            "/uploads/"
          ) &&
          req.method === "GET"
        ) {
          const relativeUploadPath =
            decodeURIComponent(
              pathname.replace(
                /^\/uploads\//,
                ""
              )
            );
          const uploadPath =
            path.resolve(
              UPLOADS_DIR,
              relativeUploadPath
            );

          if (
            uploadPath ===
              UPLOADS_DIR ||
            !uploadPath.startsWith(
              `${UPLOADS_DIR}${path.sep}`
            )
          ) {
            sendJson(res, 403, {
              error:
                "Acceso no permitido.",
            });
            return;
          }

          sendFile(
            res,
            uploadPath
          );
          return;
        }

        if (
          req.method === "GET"
        ) {
          const publicPath =
            readPublicPath(
              pathname
            );
          if (pathname === "/creative-world-3d.module.js" || pathname === "/spatial-wall.bundle.js" || pathname === "/planet.bundle.js" || pathname.startsWith("/planet-chunks/")) {
            require("./lib/creative-bundle").sendCreativeBundle(req, res, publicPath);
            return;
          }
          sendFile(
            res,
            publicPath
          );
          return;
        }

        sendJson(res, 404, {
          error:
            "Ruta no encontrada.",
        });
      } catch (error) {
        console.error(error);
        sendJson(res, 500, {
          error:
            "Error interno del servidor.",
        });
      }
    }
  );

initializeDatabase()
  .then(async () => {
    await eventAgenda.init();
    await creativeWall.init();
    await planetCommunity.init();
    server.listen(PORT, () => {
      console.log(
        `Parchar corriendo en puerto ${PORT}`
      );
    });
  })
  .catch((error) => {
    console.error(
      "Error inicializando DB",
      error
    );
    process.exit(1);
  });
