/* Copyright (c) JOSIDIA. Parchar source attribution. */
const catalog = require("./planet-name-catalog.json");
// Retained as search aliases. Changing display names never changes an address or seed.
const LEGACY_NAMES = [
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

function worldHash(x, z, slot) {
  let n =
    (Math.imul(x, 73856093) ^
      Math.imul(z, 19349663) ^
      Math.imul(slot + 1, 83492791)) >>>
    0;
  n = Math.imul(n ^ (n >>> 16), 2246822507);
  return (Math.imul(n ^ (n >>> 13), 3266489909) ^ (n >>> 16)) >>> 0;
}

function canonicalPlanetId(value) {
  if (
    typeof value !== "string" ||
    !/^(-?\d{1,10}):(-?\d{1,10}):[0-3]$/.test(value)
  )
    return null;
  const [x, z] = value.split(":").map(Number);
  if (
    Math.floor(x / 3) < -1000000000 ||
    Math.floor(x / 3) > 1000000000 ||
    Math.abs(z) > 1000000000
  )
    return null;
  return value.split(":").map(Number).join(":");
}

function legacyPlanetName(value) {
  const id = canonicalPlanetId(value);
  if (!id) return null;
  if (id === "0:0:0") return "Jard\u00edn origen";
  const seed = worldHash(...id.split(":").map(Number));
  return `${LEGACY_NAMES[(seed >>> 3) % LEGACY_NAMES.length]} ${1 + ((seed >>> 8) % 997)}`;
}

const STARTER_NAMES = [
  "Dimidium",
  "Galileo",
  "Hypatia",
  "Quijote",
  "Asgard",
  "Vormir",
  "Morag",
  "Xandar",
  "Knowhere",
  "Sakaar",
  "Tit\u00e1n",
  "Nidavellir",
];
const ASTRONOMY_POOL = [
  ...catalog.astronomicalNames,
  ...catalog.unofficialNames,
];
function planetReference(value) {
  const id = canonicalPlanetId(value);
  if (!id) return null;
  const [x, z, slot] = id.split(":").map(Number),
    seed = worldHash(x, z, slot),
    starter = z === 0 && x >= 0 && x <= 2;
  const pool = seed % 7 === 0 ? catalog.fictionNames : ASTRONOMY_POOL;
  const referenceName = starter
    ? STARTER_NAMES[x * 4 + slot]
    : pool[(seed >>> 3) % pool.length];
  const code = [x, z]
    .map((n) => (n < 0 ? -n * 2 - 1 : n * 2).toString(36).toUpperCase())
    .concat(String(slot))
    .join("-");
  return {
    name: starter ? referenceName : `${referenceName} ${code}`,
    referenceName,
    origin: catalog.fictionNames.includes(referenceName)
      ? "fiction"
      : catalog.unofficialNames.includes(referenceName)
        ? "unofficial"
        : "astronomy",
  };
}
function planetName(value) {
  return planetReference(value)?.name || null;
}
function planetAliases(value) {
  const current = planetName(value),
    legacy = legacyPlanetName(value);
  return current ? [...new Set([current, legacy])] : [];
}
function systemName(x, z) {
  const seed = worldHash(x, z, 9);
  return `Sistema ${catalog.starNames[(seed >>> 3) % catalog.starNames.length]} ${1 + ((seed >>> 8) % 997)}`;
}

module.exports = {
  LEGACY_NAMES,
  worldHash,
  canonicalPlanetId,
  planetName,
  legacyPlanetName,
  planetAliases,
  planetReference,
  systemName,
  NAME_CATALOG_VERSION: catalog.version,
};
