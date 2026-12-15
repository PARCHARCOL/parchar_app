/* Copyright (c) JOSIDIA. Parchar source attribution. */
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RADIUS, SHIP_MODEL_LENGTH } from "./spec";
import { createProceduralSpacecraft } from "./procedural-ship";
import { applyHullFinish } from "./ship-finish";
import { loadShipInsignia } from "./ship-insignia";

export const SHIP_SURFACE_OFFSET = 1.3;
export const SHIP_NOSE_PITCH = 0;
export const SHIP_VERTICAL_SCALE = 1;
export const SHIP_HULL_COLOR = "#c9823e";
export { SHIP_MODEL_LENGTH };

const SHIP_LOCAL_PITCH = new THREE.Quaternion().setFromAxisAngle(
  new THREE.Vector3(1, 0, 0),
  -SHIP_NOSE_PITCH,
);

let shipAssetPromise;

export function loadTravelShipAsset() {
  if (!shipAssetPromise) {
    shipAssetPromise = new GLTFLoader()
      .loadAsync("/models/josidia03-cola-v2.glb")
      .then(async (asset) => {
        applyHullFinish(asset.scene);
        try {
          await loadShipInsignia(asset.scene);
        } catch (error) {
          console.warn("No se pudo cargar el escudo de Parchar.", error);
        }
        return asset;
      })
      .catch((error) => {
        shipAssetPromise = null;
        console.error("No se pudo cargar JOSIDIA03; se usara la nave de respaldo.", error);
        const scene = new THREE.Group(), fallback = createProceduralSpacecraft();
        fallback.rotation.y = Math.PI / 2;
        scene.add(fallback);
        return { scene };
      });
  }
  return shipAssetPromise;
}

function makeCometPlume(length, radius, phase, paletteColors) {
  const rings = 30,
    sides = 28,
    positions = [],
    vertexColors = [],
    indices = [],
    palette = paletteColors.map((color) => new THREE.Color(color));

  for (let ring = 0; ring <= rings; ring++) {
    const t = ring / rings,
      taper = Math.pow(1 - t, 0.72) * (0.94 + Math.sin(t * 22 + phase) * 0.09),
      colorAt = t * (palette.length - 1),
      colorIndex = Math.min(palette.length - 2, Math.floor(colorAt)),
      color = palette[colorIndex]
        .clone()
        .lerp(palette[colorIndex + 1], colorAt - colorIndex),
      centerX = Math.sin(t * 9 + phase) * t * t * radius * 0.18,
      centerY = Math.cos(t * 12 + phase) * t * t * radius * 0.14;

    for (let side = 0; side <= sides; side++) {
      const angle = (side / sides) * Math.PI * 2,
        edge =
          1 +
          0.13 * Math.sin(angle * 3 + t * 18 + phase) +
          0.07 * Math.sin(angle * 5 - t * 27 + phase),
        r = radius * taper * edge;
      positions.push(
        centerX + Math.cos(angle) * r,
        centerY + Math.sin(angle) * r,
        -length * t,
      );
      vertexColors.push(color.r, color.g, color.b);
      if (ring < rings && side < sides) {
        const a = ring * (sides + 1) + side,
          b = a + sides + 1;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(vertexColors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function addPlumePart(parent, name, geometry, opacity) {
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false,
    }),
  );
  mesh.name = name;
  mesh.frustumCulled = false;
  parent.add(mesh);
  return mesh;
}

function fitLandingGearToSurface(part) {
  // Extend the feet to the spherical surface while keeping the upper joints fixed.
  const geometry = part.geometry.clone();
  const positions = geometry.getAttribute("position");
  const inverse = part.matrixWorld.clone().invert();
  const point = new THREE.Vector3();
  for (let i = 0; i < positions.count; i++) {
    point.fromBufferAttribute(positions, i).applyMatrix4(part.matrixWorld);
    const radialSquared = point.x * point.x + point.z * point.z;
    const sag = Math.sqrt(Math.max(0, RADIUS * RADIUS - radialSquared)) - RADIUS;
    const weight = 1 - THREE.MathUtils.smoothstep(
      point.y, -SHIP_SURFACE_OFFSET, -SHIP_SURFACE_OFFSET + 1,
    );
    point.y += sag * weight;
    point.applyMatrix4(inverse);
    positions.setXYZ(i, point.x, point.y, point.z);
  }
  positions.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  part.geometry = geometry;
}

export function createTravelShip(asset) {
  if (!asset?.scene) throw new Error("The Parchar spacecraft model is unavailable.");

  const ship = new THREE.Group();
  ship.name = "parchar-user-spacecraft";

  const model = asset.scene.clone(true);
  model.quaternion.copy(SHIP_LOCAL_PITCH);
  model.updateMatrixWorld(true);
  const sourceBounds = new THREE.Box3().setFromObject(model, true),
    sourceSize = sourceBounds.getSize(new THREE.Vector3()),
    modelScale = SHIP_MODEL_LENGTH / sourceSize.z;
  model.name = "parchar-spacecraft-josidia03";
  model.scale.setScalar(modelScale);
  model.updateMatrixWorld(true);
  const verticalScale = new THREE.Group();
  verticalScale.name = "parchar-spacecraft-vertical-scale";
  verticalScale.scale.y = SHIP_VERTICAL_SCALE;
  verticalScale.add(model);
  verticalScale.updateMatrixWorld(true);
  const scaledBounds = new THREE.Box3().setFromObject(model, true);
  verticalScale.position.y = -SHIP_SURFACE_OFFSET - scaledBounds.min.y;
  verticalScale.updateMatrixWorld(true);
  const landingGear = [];
  model.traverse((part) => {
    if (!part.isMesh) return;
    part.castShadow = true;
    part.receiveShadow = true;
    part.frustumCulled = false;
    if (/^pata(?:\b|_)/i.test(part.name)) landingGear.push(part);
    else if (/^pata(?:\b|_)/i.test(part.parent?.name || "")) landingGear.push(part);
  });
  landingGear.forEach(fitLandingGearToSurface);
  ship.add(verticalScale);

  const plume = new THREE.Group();
  plume.name = "spacecraft-comet-exhaust";
  plume.rotation.x = -SHIP_NOSE_PITCH;
  const exhaustPoints = [];
  model.traverse((part) => {
    if (/^tobera trasera\b/i.test(part.name))
      exhaustPoints.push(ship.worldToLocal(part.getWorldPosition(new THREE.Vector3())));
  });
  const exhaustZ = exhaustPoints.length
    ? exhaustPoints.reduce((sum, point) => sum + point.z, 0) / exhaustPoints.length
    : sourceBounds.min.z * modelScale;
  const exhaustY = exhaustPoints.length
    ? exhaustPoints.reduce((sum, point) => sum + point.y, 0) / exhaustPoints.length
    : 0;
  plume.position.set(0, exhaustY, exhaustZ - 0.24);
  plume.visible = false;
  const outer = addPlumePart(
      plume,
      "comet-fire-tail",
      makeCometPlume(8.4, 0.88, 0.7, [
        "#ffc95e",
        "#ff9d3b",
        "#ff6d2b",
        "#e74720",
        "#a82c19",
      ]),
      0.72,
    ),
    core = addPlumePart(
      plume,
      "comet-fire-core",
      makeCometPlume(5.8, 0.34, 2.3, [
        "#fff9e7",
        "#ffe9bb",
        "#ffb256",
        "#ff6a29",
        "#d83a19",
      ]),
      0.92,
    );
  core.position.z = -0.035;
  const cometGlow = new THREE.Mesh(
    new THREE.SphereGeometry(0.58, 20, 14),
    new THREE.MeshBasicMaterial({
      color: "#ff8a38",
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  cometGlow.name = "comet-fire-glow";
  plume.add(cometGlow);
  const cometHead = new THREE.Mesh(
    new THREE.SphereGeometry(0.34, 20, 14),
    new THREE.MeshBasicMaterial({
      color: "#fff2d5",
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  cometHead.name = "comet-fire-head";
  plume.add(cometHead);
  ship.add(plume);

  ship.userData.setEnginePower = (value) => {
    const power = THREE.MathUtils.clamp(Number(value) || 0, 0, 1);
    ship.userData.enginePower = power;
    plume.visible = power > 0.025;
    plume.scale.set(0.82 + power * 0.18, 0.82 + power * 0.18, 0.2 + power * 0.95);
    outer.material.opacity = 0.58 + power * 0.28;
    core.material.opacity = 0.7 + power * 0.24;
    cometHead.scale.setScalar(0.82 + power * 0.28);
    cometGlow.material.opacity = 0.1 + power * 0.2;
    cometGlow.scale.setScalar(0.75 + power * 0.35);
    landingGear.forEach((gear) => (gear.visible = power < 0.98));
  };
  ship.userData.modelScale = modelScale;
  ship.userData.verticalScale = SHIP_VERTICAL_SCALE;
  ship.userData.nosePitch = SHIP_NOSE_PITCH;
  ship.userData.model = model.name;
  ship.userData.setEnginePower(0);
  return ship;
}
