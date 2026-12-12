/* Copyright (c) JOSIDIA. Parchar source attribution. */
import * as CANNON from "cannon-es";
import { Vector3, Quaternion } from "three";
import { RADIUS, PLAYER_RADIUS, SPEED } from "./spec";

export function createWalker(obstacles = []) {
  const world = new CANNON.World({
    gravity: new CANNON.Vec3(),
    frictionGravity: new CANNON.Vec3(0, -18, 0),
  });
  // The controller supplies tangential grip; dry contact friction would vary with world orientation.
  world.defaultContactMaterial.friction = 0;
  world.defaultContactMaterial.restitution = 0;
  world.solver.iterations = 12;
  const planet = new CANNON.Body({
    mass: 0,
    shape: new CANNON.Sphere(RADIUS),
    collisionFilterGroup: 1,
    collisionFilterMask: 4,
  });
  world.addBody(planet);
  function addObstacle(obstacle) {
    const normal = new Vector3(...obstacle.normal).normalize(),
      center = normal.clone().multiplyScalar(RADIUS + (obstacle.height || 0));
    const q = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), normal);
    const shape = obstacle.half
      ? new CANNON.Box(new CANNON.Vec3(...obstacle.half))
      : new CANNON.Sphere(obstacle.radius);
    const body = new CANNON.Body({
      mass: 0,
      shape,
      position: new CANNON.Vec3(...center.toArray()),
      quaternion: new CANNON.Quaternion(q.x, q.y, q.z, q.w),
      collisionFilterGroup: 2,
      collisionFilterMask: 4,
    });
    world.addBody(body);
    obstacles.push({ ...obstacle, normal: normal.toArray() });
    return body;
  }
  for (const obstacle of [...obstacles]) addObstacle(obstacle);
  const body = new CANNON.Body({
    mass: 60,
    shape: new CANNON.Sphere(PLAYER_RADIUS),
    fixedRotation: true,
    linearDamping: 0,
    collisionFilterGroup: 4,
    collisionFilterMask: 3,
  });
  world.addBody(body);
  world.addEventListener("preStep", () => {
    const r = body.position.length() || 1,
      force = (-18 * body.mass) / r;
    body.force.set(
      body.position.x * force,
      body.position.y * force,
      body.position.z * force,
    );
  });
  const normal = new Vector3(0, 1, 0),
    forward = new Vector3(0, 0, -1),
    previous = new Vector3(),
    transport = new Quaternion(),
    position = new Vector3(),
    velocity = new Vector3();
  function reset() {
    body.position.set(0, RADIUS + PLAYER_RADIUS + 0.03, 0);
    body.velocity.setZero();
    body.force.setZero();
    normal.set(0, 1, 0);
    forward.set(0, 0, -1);
    world.accumulator = 0;
  }
  reset();
  function turn(angle) {
    forward.applyAxisAngle(normal, angle).projectOnPlane(normal).normalize();
  }
  function locate(targetNormal, angularOffset = 0.25) {
    const target = new Vector3(...targetNormal).normalize(),
      tangent = new Vector3(1, 0, 0).projectOnPlane(target),
      offset = Math.max(
        0.08,
        Math.min(0.75, Number.isFinite(angularOffset) ? angularOffset : 0.25),
      );
    if (tangent.lengthSq() < 0.01) tangent.set(0, 0, 1).projectOnPlane(target);
    tangent.normalize();
    for (let i = 0; i < 16; i++) {
      const side = tangent.clone().applyAxisAngle(target, (i * Math.PI) / 8);
      const candidate = target
        .clone()
        .multiplyScalar(Math.cos(offset))
        .addScaledVector(side, Math.sin(offset))
        .normalize();
      if (
        obstacles.some(
          (o) =>
            candidate.distanceTo(new Vector3(...o.normal).normalize()) *
              RADIUS <
            (o.radius || Math.hypot(...o.half)) + PLAYER_RADIUS + 0.5,
        )
      )
        continue;
      normal.copy(candidate);
      forward.copy(target).projectOnPlane(normal).normalize();
      body.position.copy(
        new CANNON.Vec3(
          ...normal
            .clone()
            .multiplyScalar(RADIUS + PLAYER_RADIUS + 0.03)
            .toArray(),
        ),
      );
      body.velocity.setZero();
      body.force.setZero();
      world.accumulator = 0;
      return true;
    }
    return false;
  }
  function step(dt, input = { x: 0, y: 0 }, enabled = true) {
    dt = Math.max(0, Math.min(0.2, dt));
    previous.copy(normal);
    position.set(body.position.x, body.position.y, body.position.z);
    normal.copy(position).normalize();
    transport.setFromUnitVectors(previous, normal);
    forward.applyQuaternion(transport).projectOnPlane(normal).normalize();
    const x =
        enabled && Number.isFinite(input.x)
          ? Math.max(-1, Math.min(1, input.x))
          : 0,
      y =
        enabled && Number.isFinite(input.y)
          ? Math.max(-1, Math.min(1, input.y))
          : 0;
    // Side input steers the heading; negative forward input walks backwards.
    turn(-x * 2 * dt);
    const target = forward.clone().multiplyScalar(y * SPEED);
    velocity.set(body.velocity.x, body.velocity.y, body.velocity.z);
    const radial = velocity.dot(normal),
      tangent = velocity
        .clone()
        .addScaledVector(normal, -radial)
        .lerp(target, 1 - Math.exp(-dt * 16));
    velocity.copy(tangent).addScaledVector(normal, Math.min(2, radial));
    body.velocity.set(velocity.x, velocity.y, velocity.z);
    world.step(1 / 60, dt, 16);
    position.set(body.position.x, body.position.y, body.position.z);
    if (
      !Number.isFinite(position.length()) ||
      position.length() < RADIUS - 0.1 ||
      position.length() > RADIUS + 12
    )
      reset();
    normal.set(body.position.x, body.position.y, body.position.z).normalize();
    return {
      position: new Vector3(body.position.x, body.position.y, body.position.z),
      normal: normal.clone(),
      forward: forward.clone(),
      speed: tangent.length(),
    };
  }
  function cameraPosition(from, to) {
    const hit = new CANNON.RaycastResult();
    if (
      world.raycastClosest(
        new CANNON.Vec3(...from.toArray()),
        new CANNON.Vec3(...to.toArray()),
        { collisionFilterMask: 2, skipBackfaces: true },
        hit,
      )
    ) {
      const direction = to.clone().sub(from).normalize();
      return new Vector3(
        hit.hitPointWorld.x,
        hit.hitPointWorld.y,
        hit.hitPointWorld.z,
      ).addScaledVector(direction, -0.35);
    }
    return to;
  }
  return {
    step,
    turn,
    reset,
    locate,
    addObstacle,
    cameraPosition,
    world,
    body,
    normal,
    forward,
  };
}
