import { Vector3 } from "three";
import { RADIUS } from "./spec";
export const unit = (x, y, z) => new Vector3(x, y, z).normalize();
export function random(seed = 73) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
export const LANDMARKS = [
  {
    id: "casa",
    name: "Casa del jardín",
    normal: unit(0.31, 0.94, -0.12),
    radius: 4.6,
  },
  {
    id: "fuente",
    name: "Fuente azul",
    normal: unit(-0.22, 0.97, -0.12),
    radius: 2.4,
  },
  {
    id: "mirador",
    name: "Mirador de las estrellas",
    normal: unit(0.3, -0.82, 0.47),
    radius: 4,
  },
  {
    id: "jardin",
    name: "Jardín de flores",
    normal: unit(-0.36, 0.87, 0.32),
    radius: 3,
  },
];
export function createLayout(seed = 73, { trees = 30, pondScale = 1 } = {}) {
  const rotation = seed === 73 ? 0 : random(seed)() * Math.PI * 2,
    axis = unit(0, 1, 0),
    landmarks = LANDMARKS.map((l) => ({
      ...l,
      normal: l.normal.clone().applyAxisAngle(axis, rotation),
      radius: l.radius * (l.id === "fuente" ? pondScale : 1),
    })),
    rng = random(seed),
    candidates = [];
  for (let i = 0; i < 180; i++) {
    const y = 1 - (2 * (i + 0.5)) / 180,
      angle = i * 2.3999632297,
      n = unit(
        Math.sqrt(1 - y * y) * Math.cos(angle),
        y,
        Math.sqrt(1 - y * y) * Math.sin(angle),
      );
    n.applyAxisAngle(axis, rotation);
    if (
      Math.abs(n.x * Math.cos(rotation) - n.z * Math.sin(rotation)) < 0.11 ||
      landmarks.some((l) => n.distanceTo(l.normal) * RADIUS < l.radius + 1.2)
    )
      continue;
    candidates.push({
      normal: n,
      scale: 0.8 + rng() * 0.36,
      variant: candidates.length % 3,
    });
  }
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }
  return {
    trees: candidates.slice(0, trees),
    landmarks,
    rotation,
    seed,
    pondScale,
  };
}
export function obstaclesFor(layout) {
  return [
    ...layout.trees.map((t) => ({
      normal: t.normal.toArray(),
      height: 0.7,
      radius: 0.24 * t.scale,
    })),
    {
      normal: layout.landmarks[0].normal.toArray(),
      height: 1.4,
      half: [2.7, 1.4, 2.1],
    },
    {
      normal: layout.landmarks[1].normal.toArray(),
      height: 0.18 * layout.pondScale,
      half: [
        1.3 * layout.pondScale,
        0.18 * layout.pondScale,
        1.3 * layout.pondScale,
      ],
    },
  ];
}
