/* Copyright (c) JOSIDIA. Parchar source attribution. */
import * as THREE from "three";
import { createTravelShip, loadTravelShipAsset } from "./ship-model";

export function createFlightShips(scene) {
  const group = new THREE.Group(), ships = [], direction = new THREE.Vector3(),
    origin = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), basis = new THREE.Matrix4(),
    transform = new THREE.Object3D(), glowTransform = new THREE.Object3D(),
    glowPosition = new THREE.Vector3();
  const detailLimit = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches ? 1 : 5;
  group.name = "parchar-flight-ships";
  scene.add(group);
  let template = null, loading = false, lod = null, glows = null, outlets = [],
    lodLoading = false, retryAt = 0, disposed = false, count = 0, detailedCount = 0, lodCount = 0;

  function prepare(detailed) {
    if (disposed) return;
    if (detailed && !loading && !template) {
      loading = true;
      loadTravelShipAsset().then((asset) => {
        if (disposed) return;
        template = createTravelShip(asset);
        template.userData.setEnginePower(1);
      }).catch(() => {}).finally(() => { loading = false; });
    }
    if (lod || lodLoading || performance.now() < retryAt) return;
    lodLoading = true;
    fetch("/models/josidia03-flight-lod-exterior-v5.json").then((response) => {
      if (!response.ok) throw new Error("Flight LOD unavailable");
      return response.json();
    }).then((data) => {
      if (disposed) return;
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.Float32BufferAttribute(data.positions, 3));
      geometry.setAttribute("normal", new THREE.Float32BufferAttribute(data.normals, 3));
      geometry.setAttribute("color", new THREE.Float32BufferAttribute(data.colors, 3));
      geometry.setIndex(data.indices);
      lod = new THREE.InstancedMesh(geometry, new THREE.MeshStandardMaterial({
        vertexColors: true, metalness: 0.25, roughness: 0.45,
      }), 24);
      lod.name = "parchar-flight-ship-lod";
      lod.frustumCulled = false;
      lod.count = 0;
      group.add(lod);
      outlets = data.outlets;
      const glowGeometry = new THREE.SphereGeometry(1, 8, 6);
      const glowVertices = glowGeometry.getAttribute("position"), glowColors = [];
      for (let i = 0; i < glowVertices.count; i++) {
        const z = (glowVertices.getZ(i) - 1) * 0.5;
        glowVertices.setZ(i, z);
        glowColors.push(1, 1, 1, Math.pow(1 + z, 1.5));
      }
      glowGeometry.setAttribute("color", new THREE.Float32BufferAttribute(glowColors, 4));
      glows = new THREE.InstancedMesh(glowGeometry, new THREE.MeshBasicMaterial({
        color: "#ffb65b", vertexColors: true, transparent: true, opacity: 0.8,
        blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
      }), 24 * outlets.length);
      glows.name = "parchar-flight-engine-glows";
      glows.frustumCulled = false;
      glows.count = 0;
      group.add(glows);
    }).catch(() => { retryAt = performance.now() + 15000; })
      .finally(() => { lodLoading = false; });
  }

  return {
    begin() {
      count = 0;
      detailedCount = 0;
      lodCount = 0;
      if (lod) lod.count = 0;
      if (glows) glows.count = 0;
      ships.forEach((ship) => { ship.visible = false; });
    },
    place(slot, position, previous, detailed = true) {
      if (disposed || slot >= 24) return false;
      if ((detailed && !template) || !lod) prepare(detailed);
      direction.copy(position).sub(previous);
      if (direction.lengthSq() < 1e-10) return false;
      direction.normalize();
      basis.lookAt(direction, origin, up);
      if (detailed && template && detailedCount < detailLimit) {
        let ship = ships[detailedCount];
        if (!ship) {
          ship = template.clone(true);
          ships[detailedCount] = ship;
          group.add(ship);
        }
        ship.quaternion.setFromRotationMatrix(basis);
        ship.position.copy(position);
        ship.visible = true;
        detailedCount++;
      } else if (lod && glows && lodCount < 24) {
        transform.position.copy(position);
        transform.quaternion.setFromRotationMatrix(basis);
        transform.updateMatrix();
        lod.setMatrixAt(lodCount, transform.matrix);
        for (let i = 0; i < outlets.length; i++) {
          const [x, y, z, rx, ry] = outlets[i];
          glowPosition.set(x, y, z).applyMatrix4(transform.matrix);
          glowTransform.position.copy(glowPosition);
          glowTransform.quaternion.copy(transform.quaternion);
          glowTransform.scale.set(rx, ry, 1.5);
          glowTransform.updateMatrix();
          glows.setMatrixAt(lodCount * outlets.length + i, glowTransform.matrix);
        }
        lodCount++;
        lod.count = lodCount;
        glows.count = lodCount * outlets.length;
        lod.instanceMatrix.needsUpdate = glows.instanceMatrix.needsUpdate = true;
      } else return false;
      count++;
      return true;
    },
    get count() { return count; },
    dispose() {
      disposed = true;
      lod?.dispose();
      lod?.geometry.dispose();
      lod?.material.dispose();
      glows?.dispose();
      glows?.geometry.dispose();
      glows?.material.dispose();
      scene.remove(group);
      // Shared model resources are disposed by the scene's normal cleanup.
    },
  };
}
