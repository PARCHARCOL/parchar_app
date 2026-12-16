/* Copyright (c) JOSIDIA. Parchar source attribution. */
import * as THREE from "three";
import { RADIUS } from "./spec";

const ORIGIN_HEIGHT = 1.3;
export const HATCH_Z = -3.7;
export const RAMP_FOOT_Z = -8.8;
export const BAY_END_Z = -2.5;
export const HATCH_FLOOR = 0.78;

export function shipGroundY(x, z, scale = 1) {
  return (Math.sqrt(Math.max(0, RADIUS ** 2 - (x * scale) ** 2 - (z * scale) ** 2)) - RADIUS) / scale - ORIGIN_HEIGHT;
}

export function createRearHatch(scale = 1) {
  const group = new THREE.Group();
  group.name = "parchar-rear-access";
  const armor = new THREE.MeshStandardMaterial({ color: "#c9823e", metalness: 0.38, roughness: 0.48 });
  const metal = new THREE.MeshStandardMaterial({ color: "#626b70", metalness: 0.55, roughness: 0.46 });
  const dark = new THREE.MeshStandardMaterial({ color: "#30393e", metalness: 0.35, roughness: 0.64 });
  const light = new THREE.MeshStandardMaterial({ color: "#ffd58a", emissive: "#ff9b38", emissiveIntensity: 0.65 });
  function block(parent, size, position, material) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
    mesh.position.set(...position);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  const height = 1.05, width = 1.45, depth = BAY_END_Z - HATCH_Z;
  // A slim frame fits beneath the tail; the doorway remains open, not box-shaped.
  block(group, [width + 0.3, 0.14, depth], [0, HATCH_FLOOR - 0.07, HATCH_Z + depth / 2], metal);
  block(group, [width + 0.24, 0.12, 0.16], [0, HATCH_FLOOR + height, HATCH_Z + 0.3], armor);
  block(group, [0.08, height * 0.72, 0.035], [-width * 0.34, HATCH_FLOOR + height * 0.56, BAY_END_Z + 0.08], dark);
  block(group, [0.08, height * 0.72, 0.035], [width * 0.34, HATCH_FLOOR + height * 0.56, BAY_END_Z + 0.08], dark);
  for (const side of [-1, 1]) {
    block(group, [0.075, height, 0.12], [side * (width / 2 + 0.06), HATCH_FLOOR + height / 2, HATCH_Z], metal);
    block(group, [0.035, 0.13, 0.4], [side * (width / 2 - 0.01), HATCH_FLOOR + height - 0.22, HATCH_Z + 0.3], light);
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
  function deck(parent, outline, top, thickness, material) {
    const shape = new THREE.Shape();
    outline.forEach(([x, z], i) => i ? shape.lineTo(x, z) : shape.moveTo(x, z));
    shape.closePath();
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false });
    geometry.rotateX(Math.PI / 2);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.y = top;
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
  }
  const half = width / 2, tip = half * 0.88;
  deck(ramp, [[-half, 0], [half, 0], [tip, -length], [-tip, -length]], 0.06, 0.12, metal);
  // Separate inset tread plates retain a rigid, tapered outline while unfolding.
  for (let i = 0; i < 8; i++) {
    const a = (i + 0.08) / 8, b = (i + 0.92) / 8;
    const wa = (half + (tip - half) * a) * 0.84, wb = (half + (tip - half) * b) * 0.84;
    deck(ramp, [[-wa, -length * a], [wa, -length * a], [wb, -length * b], [-wb, -length * b]],
      0.073, 0.012, dark);
  }
  for (const side of [-1, 1]) {
    const a = new THREE.Vector3(side * half * 0.94, 0.09, 0);
    const b = new THREE.Vector3(side * tip * 0.94, 0.09, -length);
    const rail = block(ramp, [0.035, 0.045, a.distanceTo(b)], [0, 0, 0], armor);
    rail.position.copy(a).lerp(b, 0.5);
    rail.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), b.clone().sub(a).normalize());
    block(ramp, [0.035, 0.11, 0.06], [side * width * 0.47, 0.08, 0], metal);
  }
  ramp.userData.length = length;
  const openAngle = Math.atan2(drop, -run);
  function setOpen(value) {
    const t = THREE.MathUtils.clamp(value, 0, 1);
    leaves.forEach((leaf, i) => {
      leaf.position.x = (i ? 1 : -1) * width * (0.25 + t * 0.25);
      leaf.scale.x = Math.max(0.001, 1 - t);
    });
    door.visible = t < 0.3;
    // Stow upright inside the hull. The ramp never swings through the ground.
    ramp.rotation.x = THREE.MathUtils.lerp(Math.PI / 2, openAngle, t);
    ramp.visible = t > 0.015;
    group.visible = t > 0.015;
  }
  setOpen(0);
  return { group, setOpen };
}
