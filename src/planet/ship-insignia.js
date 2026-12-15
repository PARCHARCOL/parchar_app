/* Copyright (c) JOSIDIA. Parchar source attribution. */
import * as THREE from "three";
import { DecalGeometry } from "three/addons/geometries/DecalGeometry.js";

export const SHIP_INSIGNIA_URL = "/assets/parchar-uniform-patch.webp";

function makeRimTexture() {
  const size = 128, pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const radius = Math.hypot((x + 0.5) / size * 2 - 1, (y + 0.5) / size * 2 - 1);
      const alpha = Math.min(1, Math.max(0, (1 - radius) * size / 2),
        Math.max(0, (radius - 0.86) * size / 2));
      const i = (y * size + x) * 4;
      pixels.set([255, 255, 255, Math.round(alpha * 255)], i);
    }
  }
  const texture = new THREE.DataTexture(pixels, size, size, THREE.RGBAFormat);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export function applyShipInsignia(scene, texture) {
  if (scene.getObjectByName("parchar-hull-insignia")) return;
  scene.updateMatrixWorld(true);
  const inverse = scene.matrixWorld.clone().invert();
  const ray = new THREE.Raycaster();
  const decals = new THREE.Group();
  decals.name = "parchar-hull-insignia";
  const rim = new THREE.MeshStandardMaterial({
    color: "#343b42", metalness: 0.78, roughness: 0.3,
    map: makeRimTexture(), transparent: true, alphaTest: 0.1,
    depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3,
  });
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  const face = new THREE.MeshStandardMaterial({
    map: texture, metalness: 0.12, roughness: 0.61,
    transparent: true, alphaTest: 0.12, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -5,
  });
  for (const sign of [-1, 1]) {
    ray.set(new THREE.Vector3(sign * 30, 2.88, -1.05), new THREE.Vector3(-sign, 0, 0));
    const hit = ray.intersectObject(scene, true)[0];
    if (!hit?.face) continue;
    const normal = hit.face.normal.clone()
      .applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(hit.object.matrixWorld));
    if (normal.x * sign < 0) normal.negate();
    const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), normal).normalize();
    const up = new THREE.Vector3().crossVectors(normal, right).normalize();
    const basis = new THREE.Matrix4().makeBasis(right, up, normal);
    const orientation = new THREE.Euler().setFromRotationMatrix(basis);
    for (const [name, diameter, material] of [["rim", 1.32, rim], ["logo", 1.18, face]]) {
      const geometry = new DecalGeometry(hit.object, hit.point, orientation,
        new THREE.Vector3(diameter, diameter, 0.6));
      geometry.applyMatrix4(inverse);
      const decal = new THREE.Mesh(geometry, material);
      decal.name = `parchar-hull-${name}-${sign}`;
      decal.renderOrder = name === "logo" ? 2 : 1;
      decals.add(decal);
    }
  }
  scene.add(decals);
}

export async function loadShipInsignia(scene) {
  const texture = await new THREE.TextureLoader().loadAsync(SHIP_INSIGNIA_URL);
  applyShipInsignia(scene, texture);
}
