/* Copyright (c) JOSIDIA. Parchar source attribution. */
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RADIUS, SHIP_MODEL_LENGTH } from "./spec";
import { createProceduralSpacecraft } from "./procedural-ship";
import { applyHullFinish } from "./ship-finish";
import { loadShipInsignia } from "./ship-insignia";
import shipOutlets from "../../lib/ship-outlets.cjs";
import proportions from "../../lib/ship-proportions.cjs";
import palette from "../../lib/ship-palette.cjs";
import { shipFootprint } from "./ship-collision";
import { createRearHatch } from "./ship-hatch";

export const SHIP_SURFACE_OFFSET = 1.3;
export const SHIP_NOSE_PITCH = 0;
export const SHIP_VERTICAL_SCALE = proportions.height;
export const SHIP_WIDTH_SCALE = proportions.width;
export const SHIP_HULL_COLOR = palette.hull;
export { SHIP_MODEL_LENGTH };

const SHIP_LOCAL_PITCH = new THREE.Quaternion().setFromAxisAngle(
  new THREE.Vector3(1, 0, 0),
  -SHIP_NOSE_PITCH,
);

let shipAssetPromise;

export function loadTravelShipAsset() {
  if (!shipAssetPromise) {
    shipAssetPromise = new GLTFLoader()
      .loadAsync("/models/josidia03-forebody-v7.glb")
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
  const rings = 24, sides = 5, planes = 3;
  const positions = [], vertexColors = [], indices = [];
  const lateral = [-1, -0.5, 0, 0.5, 1], opacity = [0, 0.28, 0.8, 0.28, 0];
  const palette = paletteColors.map((color) => new THREE.Color(color));

  // Crossed, feathered strips give the plume volume without a hard cone edge.
  for (let plane = 0; plane < planes; plane++) {
    for (let ring = 0; ring <= rings; ring++) {
      const t = ring / rings;
      const taper = (0.72 + Math.sin(t * Math.PI) * 1.35) * Math.pow(1 - t, 0.8);
      const colorAt = t * (palette.length - 1);
      const colorIndex = Math.min(palette.length - 2, Math.floor(colorAt));
      const color = palette[colorIndex].clone().lerp(palette[colorIndex + 1], colorAt - colorIndex);
      const angle = plane * Math.PI / planes;
      const centerX = Math.sin(t * 9 + phase) * t * t * radius * 0.12;
      const centerY = Math.cos(t * 12 + phase) * t * t * radius * 0.1;
      for (let side = 0; side < sides; side++) {
        const r = radius * taper * lateral[side];
        positions.push(centerX + Math.cos(angle) * r, centerY + Math.sin(angle) * r, -length * t);
        vertexColors.push(color.r, color.g, color.b, opacity[side] * Math.pow(1 - t, 1.25));
        if (ring < rings && side < sides - 1) {
          const a = plane * (rings + 1) * sides + ring * sides + side, b = a + sides;
          indices.push(a, b, a + 1, b, b + 1, a + 1);
        }
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(vertexColors, 4));
  geometry.setIndex(indices);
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

function fitLandingGearToSurface(part, scale) {
  // Extend the feet to the spherical surface while keeping the upper joints fixed.
  const geometry = part.geometry.clone();
  const positions = geometry.getAttribute("position");
  const inverse = part.matrixWorld.clone().invert();
  const point = new THREE.Vector3();
  for (let i = 0; i < positions.count; i++) {
    point.fromBufferAttribute(positions, i).applyMatrix4(part.matrixWorld);
    const radialSquared = (point.x * point.x + point.z * point.z) * scale * scale;
    const sag = (Math.sqrt(Math.max(0, RADIUS * RADIUS - radialSquared)) - RADIUS) / scale;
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

export function createTravelShip(asset, hatchScale = 1) {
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
  verticalScale.scale.x = SHIP_WIDTH_SCALE;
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
  landingGear.forEach(part => fitLandingGearToSurface(part, hatchScale));
  ship.add(verticalScale);
  ship.userData.visualBounds = new THREE.Box3().setFromObject(verticalScale);
  ship.userData.collisionFootprint = shipFootprint(ship);

  const plume = new THREE.Group();
  plume.name = "spacecraft-comet-exhaust";
  plume.visible = false;
  const outerGeometry = makeCometPlume(1, 1, 0.7,
    ["#ffb44f", "#ff8734", "#f45924", "#bb3820", "#76251b"]);
  const coreGeometry = makeCometPlume(1, 1, 2.3,
    ["#fff9e7", "#ffe9bb", "#ffb256", "#ff6a29", "#d83a19"]);
  const diskGeometry = new THREE.CircleGeometry(1, 32);
  const diskColors = [];
  for (let i = 0; i < diskGeometry.attributes.position.count; i++) {
    const color = new THREE.Color(i === 0 ? "#fff4c9" : "#ff6725");
    diskColors.push(color.r, color.g, color.b);
  }
  diskGeometry.setAttribute("color", new THREE.Float32BufferAttribute(diskColors, 3));
  const diskMaterial = new THREE.MeshBasicMaterial({
    vertexColors: true, side: THREE.DoubleSide, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  });
  // Coordinates are in the JOSIDIA03 source model, at the four nozzle lips.
  const flames = shipOutlets.map(([x, y, z, rx, ry], index) => {
    const outlet = new THREE.Group();
    outlet.name = `ship-exhaust-outlet-${index}`;
    outlet.position.set(x * modelScale * SHIP_WIDTH_SCALE, y * modelScale * SHIP_VERTICAL_SCALE + verticalScale.position.y, z * modelScale);
    const disk = new THREE.Mesh(diskGeometry, diskMaterial);
    disk.name = `ship-engine-glow-${index}`;
    disk.scale.set(rx * modelScale * SHIP_WIDTH_SCALE, ry * modelScale * SHIP_VERTICAL_SCALE, 1);
    outlet.add(disk);
    const flame = new THREE.Group();
    flame.scale.set(rx * modelScale * SHIP_WIDTH_SCALE, ry * modelScale * SHIP_VERTICAL_SCALE, 3.8);
    const outer = addPlumePart(flame, "comet-fire-tail", outerGeometry, 0.48);
    const core = addPlumePart(flame, "comet-fire-core", coreGeometry, 0.85);
    outer.scale.set(2.2, 2.2, 1);
    core.scale.set(0.4, 0.4, 0.52);
    outlet.add(flame);
    plume.add(outlet);
    return { flame, outer, core };
  });
  ship.add(plume);

  ship.userData.setEnginePower = (value) => {
    const power = THREE.MathUtils.clamp(Number(value) || 0, 0, 1);
    ship.userData.enginePower = power;
    plume.visible = power > 0.025;
    flames.forEach(({ flame, outer, core }, index) => {
      flame.scale.z = 0.3 + power * (2.2 + index * 0.03);
      outer.material.opacity = 0.12 + power * 0.28;
      core.material.opacity = 0.22 + power * 0.38;
    });
    diskMaterial.opacity = 0.35 + power * 0.65;
    landingGear.forEach((gear) => (gear.visible = power < 0.98));
  };
  ship.userData.modelScale = modelScale;
  ship.userData.verticalScale = SHIP_VERTICAL_SCALE;
  ship.userData.nosePitch = SHIP_NOSE_PITCH;
  ship.userData.model = model.name;
  const hatch = createRearHatch(hatchScale);
  ship.add(hatch.group);
  ship.userData.setHatchOpen = hatch.setOpen;
  ship.userData.setEnginePower(0);
  return ship;
}
