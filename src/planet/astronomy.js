// Reference names and stellar classes; Parchar coordinates and planets are fictional.
export const GALAXIES = [
  { id: "milky-way", name: "V\u00eda L\u00e1ctea", sx: 0, sz: 0 },
  { id: "andromeda", name: "Andr\u00f3meda", sx: 20, sz: 0 },
  { id: "triangulum", name: "Tri\u00e1ngulo", sx: 0, sz: 20 },
  { id: "large-magellanic", name: "Gran Nube de Magallanes", sx: -20, sz: 0 },
  {
    id: "small-magellanic",
    name: "Peque\u00f1a Nube de Magallanes",
    sx: 0,
    sz: -20,
  },
];
export const REFERENCE_STARS = {
  "0:0": { name: "Sol", type: "solar" },
  "-1:0": { name: "Pr\u00f3xima Centauri", type: "redDwarf" },
  "1:0": { name: "Sirio B", type: "whiteDwarf" },
  "0:1": { name: "Sirio A", type: "blueWhite" },
  "0:-1": { name: "Arcturus", type: "redGiant" },
};
export function galaxyForSector(sx, sz) {
  return (
    GALAXIES.find(
      (g) => Math.abs(g.sx - sx) <= 6 && Math.abs(g.sz - sz) <= 6,
    ) || { id: "procedural", name: "Regi\u00f3n procedimental" }
  );
}
export function stellarExposure(star, distance) {
  if (!Number.isFinite(distance) || distance <= 0) return 1;
  // Inverse-square attenuation, visually compressed to keep the social world readable.
  return Math.max(0.4, Math.min(1.5, star.power * (180 / distance) ** 2));
}
