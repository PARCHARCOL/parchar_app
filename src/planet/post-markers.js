import * as THREE from "three";
import { RADIUS } from "./spec";
export function createPostMarkers(scene) {
  const stem = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.12, 0.22, 0.65, 6),
      new THREE.MeshLambertMaterial({ color: "#b29772" }),
      30,
    ),
    rune = new THREE.InstancedMesh(
      new THREE.OctahedronGeometry(0.3),
      new THREE.MeshStandardMaterial({
        color: "#8de6d5",
        emissive: "#378779",
        emissiveIntensity: 0.5,
        roughness: 0.4,
      }),
      30,
    ),
    temp = new THREE.Object3D(),
    up = new THREE.Vector3(0, 1, 0),
    ray = new THREE.Raycaster(),
    pointer = new THREE.Vector2(),
    sphere = new THREE.Sphere(),
    point = new THREE.Vector3();
  let items = [];
  stem.count = rune.count = 0;
  scene.add(stem, rune);
  return {
    set(itemsIn) {
      items = itemsIn
        .filter((p) => p.status === "activo" && Array.isArray(p.normal))
        .slice(0, 30);
      items.forEach((p, i) => {
        const n = new THREE.Vector3(...p.normal).normalize();
        temp.position.copy(n).multiplyScalar(RADIUS + 0.34);
        temp.quaternion.setFromUnitVectors(up, n);
        temp.scale.setScalar(1);
        temp.updateMatrix();
        stem.setMatrixAt(i, temp.matrix);
        temp.position.copy(n).multiplyScalar(RADIUS + 0.96);
        temp.updateMatrix();
        rune.setMatrixAt(i, temp.matrix);
      });
      stem.count = rune.count = items.length;
      stem.instanceMatrix.needsUpdate = rune.instanceMatrix.needsUpdate = true;
    },
    pick(x, y, canvas, camera) {
      const r = canvas.getBoundingClientRect();
      pointer.set(
        ((x - r.left) / r.width) * 2 - 1,
        (-(y - r.top) / r.height) * 2 + 1,
      );
      ray.setFromCamera(pointer, camera);
      sphere.center.set(0, 0, 0);
      sphere.radius = RADIUS;
      const surface = ray.ray.intersectSphere(sphere, point)
        ? point.distanceTo(camera.position)
        : Infinity;
      let found = null,
        distance = Infinity;
      for (const p of items) {
        sphere.center
          .set(...p.normal)
          .normalize()
          .multiplyScalar(RADIUS + 0.96);
        sphere.radius = 0.55;
        if (ray.ray.intersectSphere(sphere, point)) {
          const d = point.distanceTo(camera.position);
          if (d < distance && d <= surface + 0.4) {
            distance = d;
            found = p.id;
          }
        }
      }
      return found;
    },
  };
}
