/* Copyright (c) JOSIDIA. Parchar source attribution. */
import { Color } from "three";
import { random } from "./layout";

export const SKY_RADIUS = 13000;
const array = () => ({
  positions: [],
  colors: [],
  sizes: [],
  phases: [],
  flares: [],
});
function append(data, x, y, z, size, tint, phase, flare = 0) {
  const length = Math.hypot(x, y, z);
  data.positions.push(
    (x / length) * SKY_RADIUS,
    (y / length) * SKY_RADIUS,
    (z / length) * SKY_RADIUS,
  );
  data.colors.push(tint.r, tint.g, tint.b);
  data.sizes.push(size);
  data.phases.push(phase);
  data.flares.push(flare);
}
function typed(data) {
  return Object.fromEntries(
    Object.entries(data).map(([key, value]) => [key, new Float32Array(value)]),
  );
}

export function createCosmicField(small = false) {
  const rng = random(72591),
    stars = array(),
    color = new Color();
  const starCount = small ? 16000 : 26000;
  for (let i = 0; i < starCount; i++) {
    const y = 1 - rng() * 2,
      a = rng() * Math.PI * 2,
      r = Math.sqrt(1 - y * y),
      bright = i % 110 === 0;
    color.set(["#f5f7ff", "#ccdfff", "#fff0cf", "#e5d9ff", "#ffd9c0"][i % 5]);
    append(
      stars,
      Math.cos(a) * r,
      y,
      Math.sin(a) * r,
      bright ? 8 + rng() * 7 : 1.4 + rng() * 1.5,
      color,
      rng() * 6.28,
      bright ? 1 : 0,
    );
  }
  return {
    stars: typed(stars),
    starCount,
  };
}
