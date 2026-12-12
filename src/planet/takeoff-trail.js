/* Copyright (c) JOSIDIA. Parchar source attribution. */
import * as THREE from "three";

const SEGMENTS = 36,
  MAX_POINTS = SEGMENTS + 1,
  SAMPLE_INTERVAL_MS = 70,
  COLORS = ["#fff7e2", "#ffc05e", "#ff7b2e", "#c43c1e"].map(
    (color) => new THREE.Color(color),
  );

export function createTakeoffTrail(scene) {
  const trail = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(1, 0.01, 1, 12, 1, true),
      new THREE.MeshBasicMaterial({
        color: "#ffffff",
        transparent: true,
        opacity: 0.68,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
      SEGMENTS,
    ),
    helper = new THREE.Object3D(),
    head = new THREE.Group(),
    up = new THREE.Vector3(0, 1, 0),
    direction = new THREE.Vector3(),
    samples = [];
  head.name = "ship-takeoff-comet-head";
  const corona = new THREE.Mesh(
      new THREE.SphereGeometry(0.48, 16, 12),
      new THREE.MeshBasicMaterial({
        color: "#ff873c",
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
    ),
    nucleus = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 16, 12),
      new THREE.MeshBasicMaterial({ color: "#fff8e9", toneMapped: false }),
    );
  corona.name = "ship-takeoff-comet-corona";
  nucleus.name = "ship-takeoff-comet-nucleus";
  head.add(corona, nucleus);
  head.visible = false;
  scene.add(head);
  trail.name = "ship-takeoff-comet-trail";
  trail.count = 0;
  trail.visible = false;
  trail.frustumCulled = false;
  trail.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(trail);

  let lastSampleAt = -Infinity;
  function update(position, now) {
    if (now - lastSampleAt < SAMPLE_INTERVAL_MS) return trail.count;
    lastSampleAt = now;
    samples.push(position.clone());
    head.position.copy(position);
    head.scale.setScalar(0.9 + Math.sin(now * 0.018) * 0.08);
    head.visible = true;
    if (samples.length > MAX_POINTS) samples.shift();
    let count = 0;
    for (let i = samples.length - 1; i > 0; i--) {
      const newer = samples[i],
        older = samples[i - 1];
      direction.copy(newer).sub(older);
      const length = direction.length();
      if (length < 0.001) continue;
      const age = count / SEGMENTS,
        width = 0.95 * Math.pow(1 - age, 1.35) + 0.025;
      helper.position.copy(newer).add(older).multiplyScalar(0.5);
      helper.quaternion.setFromUnitVectors(up, direction.multiplyScalar(1 / length));
      helper.scale.set(width, length, width);
      helper.updateMatrix();
      trail.setMatrixAt(count, helper.matrix);
      trail.setColorAt(count, COLORS[age < 0.22 ? 0 : age < 0.62 ? 1 : 2]);
      count++;
    }
    trail.count = count;
    trail.visible = count > 0;
    trail.instanceMatrix.needsUpdate = true;
    if (trail.instanceColor) trail.instanceColor.needsUpdate = true;
    return count;
  }

  function clear() {
    samples.length = 0;
    lastSampleAt = -Infinity;
    head.visible = false;
    trail.count = 0;
    trail.visible = false;
  }

  return { update, clear, mesh: trail, head };
}
