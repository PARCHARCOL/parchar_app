/* Copyright (c) JOSIDIA. Parchar source attribution. */
// Shared catalog: costs and object identities are validated again on the server.
const WORKS = {
  tree: {
    label: "Arbol",
    group: "seed",
    water: 1,
    seeds: 1,
    materials: 0,
    gain: 12,
  },
  grass: {
    label: "Pasto",
    group: "seed",
    water: 1,
    seeds: 1,
    materials: 0,
    gain: 8,
  },
  flowers: {
    label: "Flores",
    group: "seed",
    water: 1,
    seeds: 1,
    materials: 0,
    gain: 10,
  },
  fruit: {
    label: "Arbol frutal",
    group: "seed",
    water: 1,
    seeds: 1,
    materials: 0,
    gain: 12,
  },
  bench: {
    label: "Banca",
    group: "build",
    water: 0,
    seeds: 0,
    materials: 1,
    gain: 2,
  },
  lantern: {
    label: "Farol",
    group: "build",
    water: 0,
    seeds: 0,
    materials: 1,
    gain: 2,
  },
  shelter: {
    label: "Pergola",
    group: "build",
    water: 0,
    seeds: 0,
    materials: 2,
    gain: 3,
  },
  restore: {
    label: "Recuperar suelo",
    group: "repair",
    water: 2,
    seeds: 0,
    materials: 0,
    gain: 25,
  },
};
const MAX_OBJECTS = 96;
function validNormal(n) {
  return (
    Array.isArray(n) &&
    n.length === 3 &&
    n.every(Number.isFinite) &&
    Math.hypot(...n) >= 0.5 &&
    Math.hypot(...n) <= 1.5
  );
}
module.exports = { WORKS, MAX_OBJECTS, validNormal };
