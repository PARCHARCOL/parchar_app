/* Copyright (c) JOSIDIA. Parchar source attribution. */
const palette = {
  hull: "#d89648",
  joint: "#262320",
  jointEdge: "#6e4b23",
  aluminum: "#8e9399",
};

function surfaceColor(name = "") {
  if (/Naranja \| (blindaje ceramico|placas)/i.test(name)) return palette.hull;
  if (/Juntas (de blindaje|y conductos)/i.test(name)) return palette.joint;
  if (/borde biselado de junta/i.test(name)) return palette.jointEdge;
  if (/Titanio claro|Titanio expuesto \| borde fino|Cola \| titanio de borde/i.test(name)) return palette.aluminum;
  return null;
}

module.exports = { ...palette, surfaceColor };
