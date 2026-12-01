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
export function createLayout() {
  const rng = random(),
    candidates = [];
  for (let i = 0; i < 180; i++) {
    const y = 1 - (2 * (i + 0.5)) / 180,
      angle = i * 2.3999632297,
      n = unit(
        Math.sqrt(1 - y * y) * Math.cos(angle),
        y,
        Math.sqrt(1 - y * y) * Math.sin(angle),
      );
    if (
      Math.abs(n.x) < 0.11 ||
      LANDMARKS.some((l) => n.distanceTo(l.normal) * RADIUS < l.radius + 1.2)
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
  return { trees: candidates.slice(0, 30), landmarks: LANDMARKS };
}
export function obstaclesFor(layout) {
  return [
    ...layout.trees.map((t) => ({
      normal: t.normal.toArray(),
      height: 0.7,
      radius: 0.24 * t.scale,
    })),
    {
      normal: LANDMARKS[0].normal.toArray(),
      height: 1.4,
      half: [2.7, 1.4, 2.1],
    },
    {
      normal: LANDMARKS[1].normal.toArray(),
      height: 0.18,
      half: [1.3, 0.18, 1.3],
    },
  ];
}
