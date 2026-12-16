/* Copyright (c) JOSIDIA. Parchar source attribution. */
import * as THREE from "three";
import { RADIUS } from "./spec";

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
  const height = 2.2, width = 1.75, depth = BAY_END_Z - HATCH_Z;
  // A slim frame fits beneath the tail; the doorway remains open, not box-shaped.
  block(group, [width + 0.3, 0.14, depth], [0, HATCH_FLOOR - 0.07, HATCH_Z + depth / 2], metal);
  block(group, [width + 0.24, 0.14, 1.55], [0, HATCH_FLOOR + height + 0.06, HATCH_Z + 0.775], armor);
  block(group, [width, height, 0.1], [0, HATCH_FLOOR + height / 2, BAY_END_Z], dark);
  block(group, [width + 0.24, 0.12, 0.16], [0, HATCH_FLOOR + height, HATCH_Z + 0.3], armor);
  block(group, [0.08, height * 0.72, 0.035], [-width * 0.34, HATCH_FLOOR + height * 0.56, BAY_END_Z + 0.08], dark);
  block(group, [0.08, height * 0.72, 0.035], [width * 0.34, HATCH_FLOOR + height * 0.56, BAY_END_Z + 0.08], dark);
  for (const side of [-1, 1]) {
    const profile = new THREE.Shape();
    const outline = [[HATCH_Z, HATCH_FLOOR], [HATCH_Z, HATCH_FLOOR + height],
      [HATCH_Z + 1.55, HATCH_FLOOR + height + 0.12], [HATCH_Z + 1.8, 1.65], [HATCH_Z + 0.65, HATCH_FLOOR]];
    outline.forEach(([z, y], i) => i ? profile.lineTo(z, y) : profile.moveTo(z, y));
    profile.closePath();
    const fairing = new THREE.Mesh(new THREE.ExtrudeGeometry(profile, {
      depth: 0.12, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.025, bevelSegments: 2,
    }), armor);
    fairing.rotation.y = -Math.PI / 2;
    fairing.position.x = side * (width / 2 + 0.06) + 0.06;
    fairing.castShadow = fairing.receiveShadow = true;
    group.add(fairing);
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
  const { length } = rampKinematics(scale, 1);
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
  const half = width / 2, tip = half * 0.88, sectionLength = length / 2;
  const outer = new THREE.Group();
  outer.name = "rear-hatch-ramp-outer";
  outer.position.set(0, 0.12, -sectionLength);
  ramp.add(outer);
  for (const [parent, startWidth, endWidth, top] of [
    [ramp, half, (half + tip) / 2, 0.06], [outer, (half + tip) / 2, tip, -0.06],
  ]) {
    deck(parent, [[-startWidth, 0], [startWidth, 0], [endWidth, -sectionLength], [-endWidth, -sectionLength]], top, 0.12, metal);
    for (let i = 0; i < 4; i++) {
      const a = (i + 0.08) / 4, b = (i + 0.92) / 4;
      const wa = (startWidth + (endWidth - startWidth) * a) * 0.84;
      const wb = (startWidth + (endWidth - startWidth) * b) * 0.84;
      deck(parent, [[-wa, -sectionLength * a], [wa, -sectionLength * a], [wb, -sectionLength * b], [-wb, -sectionLength * b]],
        top + 0.013, 0.012, dark);
    }
    for (const side of [-1, 1]) {
      const a = new THREE.Vector3(side * startWidth * 0.94, top + 0.03, 0);
      const b = new THREE.Vector3(side * endWidth * 0.94, top + 0.03, -sectionLength);
      const rail = block(parent, [0.035, 0.045, a.distanceTo(b)], [0, 0, 0], armor);
      rail.position.copy(a).lerp(b, 0.5);
      rail.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), b.clone().sub(a).normalize());
    }
  }
  block(ramp, [width * 0.95, 0.12, 0.1], [0, 0.03, -sectionLength], metal);
  ramp.userData.length = length;
  function setOpen(value) {
    const t = THREE.MathUtils.clamp(value, 0, 1);
    leaves.forEach((leaf, i) => {
      leaf.position.x = (i ? 1 : -1) * width * (0.25 + t * 0.75);
    });
    door.visible = t < 0.95;
    const pose = rampKinematics(scale, t);
    // The outer leaf folds back onto the inner leaf before the assembly stows.
    ramp.rotation.x = pose.inner;
    outer.rotation.x = pose.outer;
    ramp.visible = t > 0.015;
    group.visible = true;
  }
  setOpen(0);
  return { group, setOpen };
}
