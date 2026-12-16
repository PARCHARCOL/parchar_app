/* Copyright (c) JOSIDIA. Parchar source attribution. */
export const RADIUS = 18;
export const PLAYER_RADIUS = 0.46;
export const SHIP_MODEL_LENGTH = 12.8;
export const DOCKED_SHIP_SCALE = 1.12;
export const SHIP_LENGTH_TO_WINGSPAN = 1.35;
export const SHIP_HALF_WINGSPAN =
  SHIP_MODEL_LENGTH / SHIP_LENGTH_TO_WINGSPAN / 2;
export const SHIP_LANDING_CLEARANCE_RADIUS = SHIP_MODEL_LENGTH * DOCKED_SHIP_SCALE / 2;
export const SHIP_COLLISION_RADIUS = 3.05;
export const START = [0, 1, 0];
export const SPEED = 4.2;
export const PALETTES = {
  jardin: { ground: "#5b8f39", sky: "#be90c9" },
  turquesa: { ground: "#337d70", sky: "#bc9cce" },
  dorado: { ground: "#9b9651", sky: "#bba1c4" },
};
