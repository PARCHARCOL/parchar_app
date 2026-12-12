/* Copyright (c) JOSIDIA. Parchar source attribution. */
import { Color } from "three";

const NIGHT = {
  sky: "#171b36",
  skyLight: "#b9caff",
  groundLight: "#63729b",
  keyColor: "#bed5ff",
  fillColor: "#c3b5ef",
  hemisphere: 1.3,
  key: 0.85,
  fill: 0.8,
  exposure: 1.15,
  night: 1,
};
const DAWN = {
  sky: "#d2a1c6",
  skyLight: "#ffe5d5",
  groundLight: "#81788e",
  keyColor: "#ffd5a9",
  fillColor: "#c8c8ef",
  hemisphere: 2,
  key: 2.2,
  fill: 1,
  exposure: 1.25,
  night: 0.2,
};
const DAY = {
  sky: "#be90c9",
  skyLight: "#fff7dd",
  groundLight: "#737c89",
  keyColor: "#fff0ce",
  fillColor: "#b8e1ed",
  hemisphere: 2.3,
  key: 3.2,
  fill: 1.2,
  exposure: 1.28,
  night: 0,
};
const DUSK = {
  sky: "#956f9e",
  skyLight: "#ffdccc",
  groundLight: "#79729a",
  keyColor: "#ffc295",
  fillColor: "#c2b5ee",
  hemisphere: 1.8,
  key: 1.8,
  fill: 0.95,
  exposure: 1.22,
  night: 0.25,
};
const STOPS = [
  [0, NIGHT],
  [5, NIGHT],
  [7, DAWN],
  [9, DAY],
  [16, DAY],
  [18, DUSK],
  [20, NIGHT],
  [24, NIGHT],
];

// Local device time, not the server timezone or an astronomical sunset estimate.
export function getEnvironment(date = new Date()) {
  let hour =
    date.getHours() + date.getMinutes() / 60 + date.getSeconds() / 3600;
  if (!Number.isFinite(hour)) hour = 12;
  const end = STOPS.findIndex(([h]) => h > hour),
    [startHour, a] = STOPS[end - 1],
    [endHour, b] = STOPS[end],
    t = (hour - startHour) / (endHour - startHour),
    mix = t * t * (3 - 2 * t);
  const result = {
    hour,
    phase:
      hour < 5 || hour >= 19
        ? "night"
        : hour < 8
          ? "dawn"
          : hour < 17
            ? "day"
            : "dusk",
  };
  for (const key of ["sky", "skyLight", "groundLight", "keyColor", "fillColor"])
    result[key] = new Color(a[key]).lerp(new Color(b[key]), mix);
  for (const key of ["hemisphere", "key", "fill", "exposure", "night"])
    result[key] = a[key] + (b[key] - a[key]) * mix;
  return result;
}
