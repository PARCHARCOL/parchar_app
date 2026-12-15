/* Copyright (c) JOSIDIA. Parchar source attribution. */
import * as CANNON from "cannon-es";
import { Matrix4, Vector3, Quaternion } from "three";
import { RADIUS, PLAYER_RADIUS, SPEED } from "./spec";

export function createWalker(obstacles = []) {
  obstacles = [...obstacles];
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
    if (obstacle.forward) {
      const forward = new Vector3(...obstacle.forward).normalize();
      const right = new Vector3().crossVectors(normal, forward).normalize();
      q.setFromRotationMatrix(new Matrix4().makeBasis(right, normal, forward));
    }
    const body = new CANNON.Body({
      mass: 0,
      position: new CANNON.Vec3(...center.toArray()),
      quaternion: new CANNON.Quaternion(q.x, q.y, q.z, q.w),
      collisionFilterGroup: 2,
      collisionFilterMask: 4,
    });
    if (obstacle.boxes?.length) {
      for (const box of obstacle.boxes)
        body.addShape(new CANNON.Box(new CANNON.Vec3(...box.half)), new CANNON.Vec3(...box.offset));
    } else {
      body.addShape(obstacle.half
        ? new CANNON.Box(new CANNON.Vec3(...obstacle.half))
        : new CANNON.Sphere(obstacle.radius));
    }
    world.addBody(body);
    if (obstacle.cameraRadius) {
      // Canopies move the camera, but only the trunk blocks the walker.
      world.addBody(new CANNON.Body({
        mass: 0,
        shape: new CANNON.Sphere(obstacle.cameraRadius),
        position: new CANNON.Vec3(...normal.clone().multiplyScalar(RADIUS + obstacle.cameraHeight).toArray()),
        collisionFilterGroup: 8,
        collisionFilterMask: 4,
      }));
    }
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
  function placeAt(surfaceNormal, heading) {
    normal.copy(surfaceNormal).normalize();
    forward.copy(heading).projectOnPlane(normal).normalize();
    body.position.copy(new CANNON.Vec3(...normal.clone().multiplyScalar(RADIUS + PLAYER_RADIUS + 0.03).toArray()));
    body.velocity.setZero();
    body.force.setZero();
    world.accumulator = 0;
  }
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
      if (obstacles.some((o) => {
        const n = new Vector3(...o.normal).normalize();
        if (o.boxes?.length && o.forward && candidate.dot(n) > 0) {
          const forward = new Vector3(...o.forward).normalize();
          const right = new Vector3().crossVectors(n, forward).normalize();
          const point = candidate.clone().multiplyScalar(RADIUS);
          const x = point.dot(right), z = point.dot(forward);
          return o.boxes.some(({ half, offset }) =>
            Math.hypot(Math.max(0, Math.abs(x - offset[0]) - half[0]),
              Math.max(0, Math.abs(z - offset[2]) - half[2])) < PLAYER_RADIUS + 0.5);
        }
        return candidate.distanceTo(n) * RADIUS <
          (o.radius || Math.hypot(...o.half)) + PLAYER_RADIUS + 0.5;
      }))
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
    const direction = to.clone().sub(from).normalize();
    let nearest = Infinity;
    world.raycastAll(
      new CANNON.Vec3(...from.toArray()), new CANNON.Vec3(...to.toArray()),
      { collisionFilterMask: 10 }, (hit) => {
        // Ignore exit hits when the look target is already inside a canopy.
        if (hit.hitNormalWorld.x * direction.x + hit.hitNormalWorld.y * direction.y +
          hit.hitNormalWorld.z * direction.z >= 0) return;
        nearest = Math.min(nearest, hit.distance);
      },
    );
    return Number.isFinite(nearest)
      ? from.clone().addScaledVector(direction, Math.max(0.15, nearest - 0.35)) : to;
  }
  return {
    step,
    turn,
    reset,
    locate,
    placeAt,
    addObstacle,
    cameraPosition,
    world,
    body,
    normal,
    forward,
  };
}
