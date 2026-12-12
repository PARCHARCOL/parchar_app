/* Copyright (c) JOSIDIA. Parchar source attribution. */
import * as THREE from "three";
import { TrackballControls } from "three/addons/controls/TrackballControls.js";
import { MapControls } from "three/addons/controls/MapControls.js";

export const SPACE_NEAR_REACH = 70,
  SPACE_FAR_REACH = 6500;

export function advanceZoomAnchor(
  camera,
  target,
  near = SPACE_NEAR_REACH,
  far = SPACE_FAR_REACH,
  offset = new THREE.Vector3(),
) {
  offset.subVectors(camera.position, target);
  const distance = offset.length();
  const reach = THREE.MathUtils.clamp(distance, near, far);
  if (Math.abs(reach - distance) < 1e-7) return false;
  if (distance < 1e-7) camera.getWorldDirection(offset).negate();
  target.copy(camera.position).addScaledVector(offset.normalize(), -reach);
  camera.lookAt(target);
  return true;
}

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
  const events = new THREE.EventDispatcher(),
    target = new THREE.Vector3(),
    anchorOffset = new THREE.Vector3(),
    zoomOffset = new THREE.Vector3();
  let inner,
    mode = "",
    enabled = true;
  const changed = () => events.dispatchEvent({ type: "change" });
  function setMode(next, force = false) {
    if (!["move", "rotate"].includes(next) || (next === mode && !force)) return;
    if (canvas) inner?.dispose();
    mode = next;
    // Both proven controls share one target and retain the current 3D orientation.
    inner =
      mode === "rotate"
        ? new TrackballControls(camera, canvas)
        : new MapControls(camera, canvas);
    inner.target = target;
    inner.enabled = enabled;
    inner.minDistance = 0.1;
    inner.maxDistance = SPACE_FAR_REACH * 4;
    inner.zoomSpeed = 0.9;
    if (mode === "rotate") {
      inner.keys = [];
      inner.rotateSpeed = 1.35;
      inner.panSpeed = 0.65;
      inner.rollSpeed = 0.8;
      inner.multiTouchRoll = true;
      inner.staticMoving = true;
    } else {
      inner.screenSpacePanning = true;
      inner.enableRotate = false;
      inner.enableDamping = false;
      inner.panSpeed = 1;
      inner.mouseButtons.RIGHT = THREE.MOUSE.PAN;
      inner.touches.TWO = THREE.TOUCH.DOLLY_PAN;
    }
    inner.addEventListener("change", changed);
    inner.update();
    changed();
  }
  setMode("move");
  return {
    target,
    minDistance: SPACE_NEAR_REACH,
    maxDistance: SPACE_FAR_REACH,
    get mode() {
      return mode;
    },
    get enabled() {
      return enabled;
    },
    set enabled(value) {
      enabled = value;
      inner.enabled = value;
    },
    setMode,
    addEventListener: (...args) => events.addEventListener(...args),
    update() {
      inner.update();
      // Past either zoom reach, advance the focal point instead of hitting a wall.
      if (
        advanceZoomAnchor(
          camera,
          target,
          SPACE_NEAR_REACH,
          SPACE_FAR_REACH,
          anchorOffset,
        )
      )
        changed();
    },
    zoom(factor) {
      zoomOffset.subVectors(camera.position, target);
      camera.position
        .copy(target)
        .addScaledVector(zoomOffset, THREE.MathUtils.clamp(factor, 0.1, 4));
      advanceZoomAnchor(
        camera,
        target,
        SPACE_NEAR_REACH,
        SPACE_FAR_REACH,
        anchorOffset,
      );
      inner.update();
      changed();
    },
    handleResize: () => inner.handleResize?.(),
    dispose: () => {
      if (canvas) inner.dispose();
    },
  };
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
