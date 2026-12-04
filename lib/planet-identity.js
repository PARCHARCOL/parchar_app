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

function planetName(value) {
  const id = canonicalPlanetId(value);
  if (!id) return null;
  if (id === "0:0:0") return "Jard\u00edn origen";
  const seed = worldHash(...id.split(":").map(Number));
  return `${NAMES[(seed >>> 3) % NAMES.length]} ${1 + ((seed >>> 8) % 997)}`;
}

module.exports = { NAMES, worldHash, canonicalPlanetId, planetName };
