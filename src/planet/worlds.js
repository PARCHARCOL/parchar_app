import { REFERENCE_STARS, galaxyForSector } from "./astronomy";
export const SECTOR_SIZE = 2000;
export const MAX_SECTOR_RADIUS = 1;
export const WORLDS_PER_SECTOR = 12;
export const ORBIT_RADII = Array.from({ length: 12 }, (_, i) => 110 + i * 70);
export const STAR_TYPES = {
  solar: {
    label: "Tipo solar",
    color: "#fff4e7",
    tint: "#fff0d0",
    radius: 23,
    power: 1,
  },
  redDwarf: {
    label: "Enana roja",
    color: "#ff9978",
    tint: "#ffd9c7",
    radius: 10,
    power: 0.5,
  },
  orange: {
    label: "Estrella naranja",
    color: "#ffbc75",
    tint: "#ffe2bc",
    radius: 21,
    power: 0.95,
  },
  blueWhite: {
    label: "Blanco-azulada",
    color: "#b8dcff",
    tint: "#d8eaff",
    radius: 27,
    power: 1.5,
  },
  whiteDwarf: {
    label: "Enana blanca",
    color: "#eef5ff",
    tint: "#e6efff",
    radius: 6,
    power: 0.45,
  },
  redGiant: {
    label: "Gigante roja",
    color: "#ff9871",
    tint: "#ffe0cd",
    radius: 42,
    power: 1.4,
  },
};
export const BIOMES = {
  jardin: {
    label: "Jard\u00edn",
    ground: "#5b8f39",
    water: "#49b8c7",
    roof: "#c97650",
    palette: "jardin",
    trees: 30,
    rocks: 22,
    pondScale: 1,
    leaves: ["#619449", "#4f803d", "#729e4f", "#477449"],
  },
  laguna: {
    label: "Laguna",
    ground: "#539582",
    water: "#42bada",
    roof: "#dfad72",
    palette: "turquesa",
    trees: 22,
    rocks: 34,
    pondScale: 1.65,
    leaves: ["#399d86", "#4d927a", "#76b79a", "#427d74"],
  },
  bosque: {
    label: "Bosque",
    ground: "#42674e",
    water: "#70b7b4",
    roof: "#a990ae",
    palette: "jardin",
    trees: 42,
    rocks: 18,
    pondScale: 1,
    leaves: ["#488b63", "#316f54", "#77a36c", "#47816e"],
  },
  dorado: {
    label: "Dorado",
    ground: "#a49b5e",
    water: "#8ac8d1",
    roof: "#bd8069",
    palette: "dorado",
    trees: 18,
    rocks: 58,
    pondScale: 1.2,
    leaves: ["#b1b952", "#97a855", "#d3c370", "#829a60"],
  },
};
const TYPES = Object.keys(BIOMES);
const NAMES = [
  "Brisa",
  "Aurora",
  "Alba",
  "Prisma",
  "N\u00e1car",
  "Armon\u00eda",
  "Lumbre",
  "Celeste",
  "\u00c1mbar",
  "Violeta",
  "Serena",
  "Estela",
];
function hash(x, z, slot) {
  let n =
    (Math.imul(x, 73856093) ^
      Math.imul(z, 19349663) ^
      Math.imul(slot + 1, 83492791)) >>>
    0;
  n = Math.imul(n ^ (n >>> 16), 2246822507);
  return (Math.imul(n ^ (n >>> 13), 3266489909) ^ (n >>> 16)) >>> 0;
}
export function systemAt(x, z) {
  if (
    ![x, z].every((n) => Number.isSafeInteger(n) && Math.abs(n) <= 1000000000)
  )
    return null;
  const seed = hash(x, z, 9),
    home = x === 0 && z === 0,
    reference = REFERENCE_STARS[`${x}:${z}`],
    starType =
      reference?.type ||
      (home ? "solar" : Object.keys(STAR_TYPES)[(((x + 3 * z) % 6) + 6) % 6]);
  return {
    id: `${x}:${z}`,
    sx: x,
    sz: z,
    x: x * SECTOR_SIZE,
    y: 8,
    z: z * SECTOR_SIZE,
    seed,
    starType,
    star: STAR_TYPES[starType],
    galaxy: galaxyForSector(x, z),
    reference: !!reference,
    rotation: home ? Math.PI * 1.25 : (seed % 6283) / 1000,
    name: reference
      ? reference.name
      : `Sistema ${NAMES[(seed >>> 3) % NAMES.length]} ${1 + ((seed >>> 8) % 997)}`,
  };
}
export function systemForWorld(world) {
  return systemAt(Math.floor(world.sx / 3), world.sz);
}
export function worldAt(sx, sz, slot) {
  if (
    !Number.isSafeInteger(sx) ||
    Math.abs(sx) > 3000000002 ||
    !Number.isSafeInteger(sz) ||
    Math.abs(sz) > 1000000000 ||
    !Number.isInteger(slot) ||
    slot < 0 ||
    slot >= 4
  )
    return null;
  const home = sx === 0 && sz === 0 && slot === 0,
    seed = home ? 73 : hash(sx, sz, slot),
    biome = home ? "jardin" : TYPES[seed % 4],
    systemX = Math.floor(sx / 3),
    system = systemAt(systemX, sz);
  if (!system) return null;
  const member = (((sx % 3) + 3) % 3) * 4 + slot,
    band = Math.floor(member / 3),
    angle =
      system.rotation +
      ((member % 3) * Math.PI * 2) / 3 +
      band * 0.44 +
      (((seed >>> 9) % 101) - 50) / 500,
    r = ORBIT_RADII[member];
  return {
    id: `${sx}:${sz}:${slot}`,
    sx,
    sz,
    slot,
    seed,
    biome,
    systemId: system.id,
    systemX,
    systemZ: sz,
    member,
    orbit: member,
    name: home
      ? "Jard\u00edn origen"
      : `${NAMES[(seed >>> 3) % NAMES.length]} ${1 + ((seed >>> 8) % 997)}`,
    radius: home ? 18 : 16 + (seed % 7),
    x: system.x + Math.cos(angle) * r,
    z: system.z + Math.sin(angle) * r,
    y: ((seed >>> 24) % 13) - 6,
  };
}
export function worldFromId(id) {
  if (typeof id !== "string" || !/^-?\d{1,10}:-?\d{1,10}:[0-3]$/.test(id))
    return null;
  return worldAt(...id.split(":").map(Number));
}
export const HOME_WORLD = worldAt(0, 0, 0);
export function sectorWindow(sx, sz, radius = 1) {
  if (
    ![sx, sz].every((n) => Number.isSafeInteger(n) && Math.abs(n) <= 1000000000)
  )
    return [];
  radius = Math.max(1, Math.min(MAX_SECTOR_RADIUS, Math.floor(radius) || 1));
  const worlds = [];
  for (let x = sx - radius; x <= sx + radius; x++)
    for (let z = sz - radius; z <= sz + radius; z++)
      for (let column = 0; column < 3; column++)
        for (let slot = 0; slot < 4; slot++) {
          const w = worldAt(x * 3 + column, z, slot);
          if (w) worlds.push(w);
        }
  return worlds;
}
export function defaultMapState(world = HOME_WORLD) {
  const system = systemForWorld(world);
  return {
    sx: system.sx,
    sz: system.sz,
    target: [0, 0, 0],
    offset: [0, 1750, 1100],
    overview: true,
    selected: world.id,
  };
}

// Only the local window reaches WebGL; logical sector coordinates stay separate.
export function rebaseMap(sx, sz, target, camera) {
  const dx = Math.floor((target[0] + SECTOR_SIZE / 2) / SECTOR_SIZE),
    dz = Math.floor((target[2] + SECTOR_SIZE / 2) / SECTOR_SIZE);
  if (!dx && !dz)
    return { sx, sz, target: [...target], camera: [...camera], changed: false };
  const nextX = Math.max(-1000000000, Math.min(1000000000, sx + dx)),
    nextZ = Math.max(-1000000000, Math.min(1000000000, sz + dz)),
    x = (nextX - sx) * SECTOR_SIZE,
    z = (nextZ - sz) * SECTOR_SIZE;
  return {
    sx: nextX,
    sz: nextZ,
    target: [target[0] - x, target[1], target[2] - z],
    camera: [camera[0] - x, camera[1], camera[2] - z],
    changed: true,
  };
}
