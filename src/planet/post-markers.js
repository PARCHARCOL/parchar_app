/* Copyright (c) JOSIDIA. Parchar source attribution. */
import * as THREE from "three";
import { RADIUS } from "./spec";

const MOON_COLORS = ["#b8d8ea", "#f3c892", "#bfdbbd", "#d7b8ed", "#f0b8ad"];
const hash = (text) => {
  let value = 2166136261;
  for (const char of String(text)) value = Math.imul(value ^ char.charCodeAt(0), 16777619);
  return value >>> 0;
};

export function createPostMarkers(scene) {
  const stem = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.1, 0.16, 0.42, 6),
      new THREE.MeshLambertMaterial({ color: "#b29772" }),
      30,
    ),
    rune = new THREE.InstancedMesh(
      new THREE.OctahedronGeometry(0.28),
      new THREE.MeshStandardMaterial({
        color: "#ffd66e",
        emissive: "#977333",
        emissiveIntensity: 0.6,
        roughness: 0.36,
      }),
      30,
    ),
    temp = new THREE.Object3D(),
    up = new THREE.Vector3(0, 1, 0),
    ray = new THREE.Raycaster(),
    pointer = new THREE.Vector2(),
    sphere = new THREE.Sphere(),
    hit = new THREE.Vector3(),
    center = new THREE.Vector3(),
    storyRing = new THREE.Group(),
    ring = new THREE.Mesh(
      new THREE.TorusGeometry(RADIUS + 2.7, 0.045, 5, 96),
      new THREE.MeshBasicMaterial({
        color: "#69f5ef",
        transparent: true,
        opacity: 0.68,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
  storyRing.name = "status-orbit";
  storyRing.rotation.x = Math.PI / 2;
  storyRing.add(ring);
  const ringPositions = new Float32Array(48 * 3);
  for (let i = 0; i < 48; i++) {
    const angle = (i / 48) * Math.PI * 2;
    ringPositions.set(
      [Math.cos(angle) * (RADIUS + 2.7), Math.sin(angle) * (RADIUS + 2.7), 0],
      i * 3,
    );
  }
  const ringPoints = new THREE.BufferGeometry();
  ringPoints.setAttribute("position", new THREE.BufferAttribute(ringPositions, 3));
  storyRing.add(
    new THREE.Points(
      ringPoints,
      new THREE.PointsMaterial({
        color: "#c7ffff",
        size: 0.4,
        transparent: true,
        opacity: 0.9,
        sizeAttenuation: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    ),
  );
  storyRing.visible = false;
  const moonLayer = new THREE.Group();
  moonLayer.name = "post-moons";
  stem.count = rune.count = 0;
  scene.add(stem, rune, storyRing, moonLayer);

  let items = [],
    thoughts = [],
    moons = [];

  function clearMoons() {
    for (const orbit of moons) {
      moonLayer.remove(orbit.group);
      orbit.group.traverse((object) => {
        object.geometry?.dispose();
        object.material?.dispose();
      });
    }
    moons = [];
  }

  function makeMoon(post, index) {
    const isStory = post.kind === "story",
      moonColor = isStory ? "#75f8ed" : MOON_COLORS[index % MOON_COLORS.length],
      seed = hash(post.id),
      radius = RADIUS + 5 + (index % 5) * 2.2,
      phase = ((seed % 10000) / 10000) * Math.PI * 2,
      inclination = 0.12 + (((seed >>> 5) % 1000) / 1000) * 0.82,
      ascending = (((seed >>> 13) % 1000) / 1000) * Math.PI * 2,
      orbit = new THREE.Group(),
      path = new THREE.EllipseCurve(0, 0, radius, radius, 0, Math.PI * 2, false, 0),
      points = path.getPoints(80).map((point) => new THREE.Vector3(point.x, 0, point.y)),
      guide = new THREE.LineLoop(
        new THREE.BufferGeometry().setFromPoints(points),
        new THREE.LineBasicMaterial({
          color: MOON_COLORS[index % MOON_COLORS.length],
          transparent: true,
          opacity: 0.16,
          depthWrite: false,
        }),
      ),
      group = new THREE.Group(),
      moon = new THREE.Mesh(
        new THREE.SphereGeometry(
          (isStory ? 1.12 : 0.92) + ((seed >>> 20) % 25) / 100,
          16,
          12,
        ),
        new THREE.MeshStandardMaterial({
          color: moonColor,
          roughness: 0.82,
          metalness: 0.03,
          emissive: moonColor,
          emissiveIntensity: isStory ? 0.38 : 0.14,
        }),
      );
    orbit.rotation.set(inclination, 0, ascending);
    guide.renderOrder = 1;
    guide.material.depthWrite = false;
    moon.position.set(radius, 0, 0);
    moon.userData.planetPostId = post.id;
    moon.userData.isPostMoon = true;
    moon.userData.postKind = post.kind;
    group.add(guide, moon);
    orbit.add(group);
    moonLayer.add(orbit);
    return {
      group: orbit,
      moon,
      phase,
      speed: 0.12 + ((seed >>> 25) % 100) / 550,
    };
  }

  return {
    set(itemsIn) {
      items = itemsIn
        .filter((post) => post.status === "activo" && Array.isArray(post.normal))
        .slice(0, 30);
      thoughts = items.filter((post) => post.kind === "thought");
      const stories = items.filter((post) => post.kind === "story"),
        orbitalPosts = items.filter((post) => post.kind !== "thought");
      storyRing.visible = stories.length > 0;
      const fade = stories.length
        ? stories.reduce(
            (sum, post) => sum + Math.max(0, Math.min(1, post.timeRemainingMs / 86400000)),
            0,
          ) / stories.length
        : 0;
      storyRing.userData.fade = fade;
      ring.material.opacity = 0.2 + fade * 0.55;
      storyRing.children[1].material.opacity = 0.3 + fade * 0.7;
      storyRing.children[1].geometry.setDrawRange(0, Math.min(48, Math.max(4, stories.length * 4)));

      clearMoons();
      orbitalPosts.slice(0, 12).forEach((post, index) => moons.push(makeMoon(post, index)));

      thoughts.forEach((post, index) => {
        const normal = new THREE.Vector3(...post.normal).normalize();
        temp.position.copy(normal).multiplyScalar(RADIUS + 0.65);
        temp.quaternion.setFromUnitVectors(up, normal);
        temp.scale.setScalar(0.56);
        temp.updateMatrix();
        stem.setMatrixAt(index, temp.matrix);
        temp.position.copy(normal).multiplyScalar(RADIUS + 1.3);
        temp.scale.setScalar(1.2);
        temp.updateMatrix();
        rune.setMatrixAt(index, temp.matrix);
        rune.setColorAt(index, new THREE.Color("#ffd66e"));
      });
      stem.count = rune.count = thoughts.length;
      stem.instanceMatrix.needsUpdate = rune.instanceMatrix.needsUpdate = true;
      if (rune.instanceColor) rune.instanceColor.needsUpdate = true;
      moonLayer.userData.postMoonCount = moons.length;
    },
    update(camera) {
      if (storyRing.visible) {
        storyRing.rotation.z += 0.00045;
        const pulse = 0.78 + Math.sin(performance.now() * 0.0016) * 0.22;
        ring.material.opacity = (0.18 + storyRing.userData.fade * 0.48) * pulse;
      }
      const time = performance.now() * 0.001;
      for (const orbit of moons) {
        orbit.group.rotation.y = orbit.phase + time * orbit.speed;
        orbit.moon.quaternion.copy(camera.quaternion);
      }
    },
    getMoonCount() {
      return moons.length;
    },
    pick(x, y, canvas, camera) {
      const rect = canvas.getBoundingClientRect();
      pointer.set(
        ((x - rect.left) / rect.width) * 2 - 1,
        (-(y - rect.top) / rect.height) * 2 + 1,
      );
      ray.setFromCamera(pointer, camera);
      sphere.center.set(0, 0, 0);
      sphere.radius = RADIUS;
      const surface = ray.ray.intersectSphere(sphere, hit)
        ? hit.distanceTo(camera.position)
        : Infinity;
      let found = null,
        distance = Infinity;
      for (const orbit of moons) {
        orbit.moon.getWorldPosition(center);
        sphere.center.copy(center);
        sphere.radius = 1.15;
        if (ray.ray.intersectSphere(sphere, hit)) {
          const current = hit.distanceTo(camera.position);
          if (current < distance && current <= surface + 0.4) {
            distance = current;
            found = orbit.moon.userData.planetPostId;
          }
        }
      }
      if (found) return found;
      for (const post of thoughts) {
        sphere.center
          .set(...post.normal)
          .normalize()
          .multiplyScalar(RADIUS + 1.3);
        sphere.radius = 0.9;
        if (ray.ray.intersectSphere(sphere, hit)) {
          const current = hit.distanceTo(camera.position);
          if (current < distance && current <= surface + 0.4) {
            distance = current;
            found = post.id;
          }
        }
      }
      return found;
    },
    dispose() {
      clearMoons();
      for (const object of [stem, rune, storyRing])
        object.traverse((child) => {
          child.geometry?.dispose();
          if (Array.isArray(child.material)) child.material.forEach((material) => material.dispose());
          else child.material?.dispose();
        });
    },
  };
}
