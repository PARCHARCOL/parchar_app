/* Copyright (c) JOSIDIA. Parchar source attribution. */
import * as THREE from "three";

export function createTakeoffTrail(scene) {
  const trail = new THREE.Group(),
    head = new THREE.Group(),
    outerPlume = new THREE.Mesh(
      new THREE.CylinderGeometry(0.52, 0.006, 1, 24, 1, true),
      new THREE.MeshBasicMaterial({
        color: "#ff7b2e",
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
    ),
    innerPlume = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.003, 1, 20, 1, true),
      new THREE.MeshBasicMaterial({
        color: "#fff0c2",
        transparent: true,
        opacity: 0.64,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
    ),
    up = new THREE.Vector3(0, 1, 0),
    direction = new THREE.Vector3(),
    midpoint = new THREE.Vector3(),
    origin = new THREE.Vector3();
  let hasOrigin = false;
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
  trail.name = "ship-takeoff-comet-trail";
  trail.add(outerPlume, innerPlume);
  trail.visible = false;
  scene.add(head);
  scene.add(trail);

  function update(position) {
    if (!hasOrigin) {
      origin.copy(position);
      hasOrigin = true;
    }
    direction.copy(position).sub(origin);
    const length = direction.length();
    head.position.copy(position);
    head.scale.setScalar(1);
    head.visible = true;
    trail.visible = length > 0.3;
    if (!trail.visible) return length;
    direction.normalize();
    trail.quaternion.setFromUnitVectors(up, direction);
    midpoint.copy(origin).add(position).multiplyScalar(0.5);
    trail.position.copy(midpoint);
    trail.scale.set(1, length, 1);
    return length;
  }

  function clear() {
    hasOrigin = false;
    head.visible = false;
    trail.visible = false;
  }

  return { update, clear, mesh: trail, head };
}
