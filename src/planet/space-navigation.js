import * as THREE from "three";
import { TrackballControls } from "three/addons/controls/TrackballControls.js";

export const SPACE_KEYS = new Set([
  "arrowleft",
  "arrowright",
  "arrowup",
  "arrowdown",
  "w",
  "a",
  "s",
  "d",
  "q",
  "e",
  "z",
  "x",
]);

export function createSpaceControls(camera, canvas) {
  const controls = new TrackballControls(camera, canvas);
  controls.keys = [];
  controls.rotateSpeed = 1.35;
  controls.panSpeed = 0.65;
  controls.zoomSpeed = 0.9;
  controls.rollSpeed = 0.8;
  controls.multiTouchRoll = true;
  // Direct manipulation stops on release instead of leaving a drifting horizon.
  controls.staticMoving = true;
  controls.minDistance = 70;
  controls.maxDistance = 6500;
  return controls;
}

export function createSpaceMovement(camera, target) {
  const move = new THREE.Vector3(),
    forward = new THREE.Vector3();
  const pressed = (keys, ...names) =>
    names.some((name) => keys.has(name)) ? 1 : 0;
  return (keys, elapsed) => {
    const dt = Math.max(0, Math.min(0.1, elapsed)),
      x = pressed(keys, "d", "arrowright") - pressed(keys, "a", "arrowleft"),
      y = pressed(keys, "e") - pressed(keys, "q"),
      z = pressed(keys, "s", "arrowdown") - pressed(keys, "w", "arrowup"),
      roll = pressed(keys, "z") - pressed(keys, "x");
    if (!dt || !(x || y || z || roll)) return false;
    if (x || y || z) {
      // Translation is camera-relative in all three axes, never pinned to world Y=0.
      const speed = camera.position.distanceTo(target) * 0.65 * dt;
      move
        .set(x, y, z)
        .normalize()
        .applyQuaternion(camera.quaternion)
        .multiplyScalar(speed);
      target.add(move);
      camera.position.add(move);
    }
    if (roll) {
      camera.getWorldDirection(forward);
      camera.up.applyAxisAngle(forward, roll * dt * 0.9).normalize();
      camera.lookAt(target);
    }
    return true;
  };
}
