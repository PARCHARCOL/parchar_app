/* Copyright (c) JOSIDIA. Parchar source attribution. */
import * as THREE from "three";
import { RADIUS } from "./spec";
import palette from "../../lib/ship-palette.cjs";

const ORIGIN_HEIGHT = 1.3;
export const HATCH_Z = -6.15;
export const RAMP_FOOT_Z = -8.6;
export const BAY_END_Z = -5.55;
export const HATCH_FLOOR = 0.35;

export function shipGroundY(x, z, scale = 1) {
  return (Math.sqrt(Math.max(0, RADIUS ** 2 - (x * scale) ** 2 - (z * scale) ** 2)) - RADIUS) / scale - ORIGIN_HEIGHT;
}

export function rampKinematics(scale, value) {
  const run = RAMP_FOOT_Z - (HATCH_Z - 0.05);
  const drop = shipGroundY(0, RAMP_FOOT_Z, scale) - (HATCH_FLOOR - 0.06) + 0.03;
  const length = Math.sqrt(run * run + drop * drop - 0.06 ** 2);
  const ease = v => { const u = THREE.MathUtils.clamp(v, 0, 1); return u * u * u * (u * (u * 6 - 15) + 10); };
  const openAngle = Math.atan2(drop, -run) - Math.atan2(0.06, length);
  return { length, inner: THREE.MathUtils.lerp(Math.PI / 2, openAngle, ease(value / 0.72)),
    outer: Math.PI * (1 - ease((value - 0.42) / 0.58)) };
}

export function createRearHatch(scale = 1) {
  const group = new THREE.Group();
  group.name = "parchar-rear-access";
  const armor = new THREE.MeshStandardMaterial({ color: palette.hull, metalness: 0.32, roughness: 0.40 });
  const metal = new THREE.MeshStandardMaterial({ color: palette.aluminum, metalness: 0.78, roughness: 0.30 });
  const dark = new THREE.MeshStandardMaterial({ color: "#30393e", metalness: 0.35, roughness: 0.64 });
  function block(parent, size, position, material) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
    mesh.position.set(...position);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  // Only the folding deck is added. A separate bulkhead or door would protrude
  // below the thin tail and change the silhouette even when the ramp is stowed.
  const ramp = new THREE.Group();
  ramp.name = "rear-hatch-ramp";
  ramp.position.set(0, HATCH_FLOOR - 0.06, HATCH_Z - 0.05);
  group.add(ramp);
  const { length } = rampKinematics(scale, 1);
  ramp.userData.length = length;
  const half = 0.875, sectionLength = length / 2;
  const outer = new THREE.Group();
  outer.name = "rear-hatch-ramp-outer";
  outer.position.set(0, 0.12, -sectionLength);
  ramp.add(outer);
  for (const parent of [ramp, outer]) {
    block(parent, [half * 2, 0.12, sectionLength], [0, 0, -sectionLength / 2], metal);
    for (let i = 0; i < 4; i++) {
      block(parent, [half * 1.68, 0.014, sectionLength * 0.84 / 4],
        [0, 0.067, -sectionLength * (i + 0.5) / 4], dark);
    }
    for (const side of [-1, 1]) {
      block(parent, [0.035, 0.045, sectionLength], [side * half * 0.94, 0.08, -sectionLength / 2], armor);
    }
  }
  function setOpen(value) {
    const t = THREE.MathUtils.clamp(value, 0, 1);
    const pose = rampKinematics(scale, t);
    ramp.rotation.x = pose.inner;
    outer.rotation.x = pose.outer;
    group.visible = ramp.visible = t > 0.015;
  }
  setOpen(0);
  return { group, setOpen };
}
