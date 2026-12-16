/* Copyright (c) JOSIDIA. Parchar source attribution. */
import * as THREE from "three";

// The source rig faces +Z. Convert world-space bend axes into each bone's
// rest space so mirrored bones bend consistently despite their different rolls.
export function createShepherdMotion(root) {
  root.updateMatrixWorld(true);
  const x = new THREE.Vector3(1, 0, 0),
    y = new THREE.Vector3(0, 1, 0),
    rotation = new THREE.Quaternion();
  function joint(name, axis) {
    const bone = root.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(`DEF-${name}`));
    if (!bone) return null;
    const inverse = bone.getWorldQuaternion(new THREE.Quaternion()).invert();
    return { bone, rest: bone.quaternion.clone().normalize(), axis: axis.clone().applyQuaternion(inverse).normalize() };
  }
  const legs = [
    { upper: joint("front_upper.L", x), lower: joint("front_forearm.L", x), paw: joint("front_paw.L", x), phase: 0 },
    { upper: joint("front_upper.R", x), lower: joint("front_forearm.R", x), paw: joint("front_paw.R", x), phase: Math.PI },
    { upper: joint("hind_thigh.L", x), lower: joint("hind_shin.L", x), paw: joint("hind_hock.L", x), phase: Math.PI },
    { upper: joint("hind_thigh.R", x), lower: joint("hind_shin.R", x), paw: joint("hind_hock.R", x), phase: 0 },
  ];
  const head = joint("head", y),
    neck = joint("neck.01", x),
    spine = joint("spine.02", y),
    tails = ["tail.01", "tail.02", "tail.03", "tail.04"].map(name => joint(name, y));
  let phase = 0, weight = 0;
  function bend(j, angle) {
    if (!j) return;
    rotation.setFromAxisAngle(j.axis, angle);
    j.bone.quaternion.copy(j.rest).multiply(rotation);
  }
  return function update(time, speed = 0, dt = 1 / 30, reduced = false) {
    dt = THREE.MathUtils.clamp(Number.isFinite(dt) ? dt : 0, 0, 0.1);
    const target = THREE.MathUtils.clamp((Number(speed) || 0) / 2.8, 0, 1) * (reduced ? 0.55 : 1);
    weight = weight + (target - weight) * (1 - Math.exp(-dt * 9));
    if (!reduced || weight > 0.001) {
      phase = (phase + dt * (0.8 + weight * 1.35) * Math.PI * 2) % (Math.PI * 2);
    }
    for (const leg of legs) {
      const p = phase + leg.phase,
        swing = Math.sin(p) * weight * 0.68,
        fold = Math.max(0, -Math.cos(p)) * weight * 0.52;
      bend(leg.upper, swing);
      bend(leg.lower, fold);
      bend(leg.paw, -swing * 0.38 - fold * 0.45);
    }
    bend(head, reduced ? 0 : Math.sin(time * 0.85) * 0.16 * (1 - weight * 0.7));
    bend(neck, Math.sin(phase * 2) * weight * 0.035);
    bend(spine, Math.sin(phase) * weight * 0.035);
    tails.forEach((tail, i) => bend(tail,
      reduced ? 0 : Math.sin(time * 2.6 - i * 0.42) * (0.13 + weight * 0.035)));
  };
}
