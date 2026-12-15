/* Copyright (c) JOSIDIA. Parchar source attribution. */
import * as THREE from "three";
import { RADIUS } from "./spec";

const ORIGIN_HEIGHT = 1.3;
export const HATCH_Z = -2.8;
export const RAMP_FOOT_Z = -8.5;
export const BAY_END_Z = -1.45;
export const HATCH_FLOOR = -1.08;

export function shipGroundY(x, z, scale = 1) {
  return (Math.sqrt(Math.max(0, RADIUS ** 2 - (x * scale) ** 2 - (z * scale) ** 2)) - RADIUS) / scale - ORIGIN_HEIGHT;
}

export function createRearHatch(scale = 1) {
  const group = new THREE.Group();
  group.name = "parchar-rear-access";
  const armor = new THREE.MeshStandardMaterial({ color: "#c9823e", metalness: 0.38, roughness: 0.48 });
  const metal = new THREE.MeshStandardMaterial({ color: "#424a4c", metalness: 0.7, roughness: 0.38 });
  const dark = new THREE.MeshStandardMaterial({ color: "#171e22", roughness: 0.75 });
  const light = new THREE.MeshStandardMaterial({ color: "#ffd58a", emissive: "#ff9b38", emissiveIntensity: 0.65 });
  function block(parent, size, position, material) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
    mesh.position.set(...position);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  const height = 1.9, width = 1.38, depth = BAY_END_Z - HATCH_Z;
  // The tapered coaming meets the underside of the tail at both ends.
  const profile = new THREE.Shape();
  profile.moveTo(HATCH_Z, HATCH_FLOOR);
  profile.lineTo(BAY_END_Z, HATCH_FLOOR);
  profile.lineTo(BAY_END_Z, 0.65);
  profile.lineTo(HATCH_Z, 0.85);
  profile.closePath();
  const cheekGeometry = new THREE.ExtrudeGeometry(profile, {
    depth: 0.12, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.025, bevelSegments: 2,
  });
  for (const x of [-width / 2, width / 2 + 0.12]) {
    const cheek = new THREE.Mesh(cheekGeometry, armor);
    cheek.rotation.y = -Math.PI / 2;
    cheek.position.x = x;
    group.add(cheek);
  }
  block(group, [width + 0.3, 0.14, depth], [0, HATCH_FLOOR - 0.07, HATCH_Z + depth / 2], metal);
  block(group, [width + 0.25, 0.12, depth], [0, 0.76, HATCH_Z + depth / 2], armor);
  block(group, [width, height, 0.1], [0, HATCH_FLOOR + height / 2, BAY_END_Z], dark);
  for (const side of [-1, 1]) {
    block(group, [0.11, height + 0.12, 0.15], [side * (width / 2 + 0.045), HATCH_FLOOR + height / 2, HATCH_Z], metal);
    block(group, [0.035, 0.13, 0.55], [side * (width / 2 - 0.015), HATCH_FLOOR + height - 0.22, HATCH_Z + 0.4], light);
  }
  block(group, [width + 0.2, 0.13, 0.17], [0, HATCH_FLOOR + height, HATCH_Z], metal);
  const door = new THREE.Group();
  door.name = "rear-hatch-door";
  door.position.set(0, HATCH_FLOOR + height / 2, HATCH_Z - 0.045);
  group.add(door);
  const leaves = [-1, 1].map((side) => {
    const leaf = new THREE.Group();
    leaf.position.x = side * width / 4;
    door.add(leaf);
    block(leaf, [width / 2 - 0.015, height - 0.08, 0.1], [0, 0, 0], armor);
    block(leaf, [width * 0.3, 0.055, 0.025], [0, -height * 0.22, -0.06], metal);
    return leaf;
  });
  const ramp = new THREE.Group();
  ramp.name = "rear-hatch-ramp";
  ramp.position.set(0, HATCH_FLOOR - 0.06, HATCH_Z - 0.05);
  group.add(ramp);
  const run = RAMP_FOOT_Z - ramp.position.z;
  const drop = shipGroundY(0, RAMP_FOOT_Z, scale) - ramp.position.y + 0.03;
  const length = Math.hypot(run, drop);
  block(ramp, [width, 0.12, length], [0, 0, -length / 2], metal);
  for (let i = 1; i < 10; i++)
    block(ramp, [width * 0.85, 0.025, 0.045], [0, 0.075, -length * i / 10], dark);
  for (const side of [-1, 1])
    block(ramp, [0.055, 0.09, length], [side * width / 2, 0.06, -length / 2], armor);
  const openAngle = Math.atan2(drop, -run);
  function setOpen(value) {
    const t = THREE.MathUtils.clamp(value, 0, 1);
    leaves.forEach((leaf, i) => {
      leaf.position.x = (i ? 1 : -1) * width * (0.25 + t * 0.25);
      leaf.scale.x = Math.max(0.001, 1 - t);
    });
    ramp.rotation.x = Math.PI + (Math.PI + openAngle) * t;
    ramp.visible = t > 0.015;
  }
  setOpen(0);
  return { group, setOpen };
}
