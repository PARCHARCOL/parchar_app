/* Copyright (c) JOSIDIA. Parchar source attribution. */
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { SHIP_LENGTH_TO_WINGSPAN, SHIP_MODEL_LENGTH } from "./spec";

export const SHIP_SURFACE_OFFSET = 1.3;
export const SHIP_NOSE_PITCH = 0.09;
export { SHIP_MODEL_LENGTH };

const SHIP_MODEL_URL = "/models/parchar-spacecraft-trellis.glb";
// Align the reconstruction's X-length axis with +Z; its aft end maps to -Z.
const SHIP_SOURCE_ORIENTATION = new THREE.Matrix4().makeRotationY(Math.PI / 2);
const SHIP_LOCAL_PITCH = new THREE.Quaternion().setFromAxisAngle(
  new THREE.Vector3(1, 0, 0),
  -SHIP_NOSE_PITCH,
);

function createShipStudioEnvironment() {
  const width = 256,
    height = 128,
    pixels = new Uint8Array(width * height * 4),
    smooth = (value) => {
      const t = THREE.MathUtils.clamp(value, 0, 1);
      return t * t * (3 - 2 * t);
    };

  for (let y = 0; y < height; y++) {
    const v = y / height,
      horizon = Math.exp(-Math.pow((v - 0.55) / 0.28, 2));
    for (let x = 0; x < width; x++) {
      const u = x / width,
        du = (center) => Math.min(Math.abs(u - center), 1 - Math.abs(u - center)),
        box = (centerU, centerV, halfU, halfV) =>
          smooth(1 - du(centerU) / halfU) *
          smooth(1 - Math.abs(v - centerV) / halfV),
        coolPanel = Math.max(box(0.22, 0.48, 0.075, 0.38), box(0.77, 0.48, 0.06, 0.32)),
        warmPanel = box(0.5, 0.52, 0.045, 0.24),
        glow = Math.min(1, coolPanel * 0.9 + warmPanel * 0.82),
        offset = (y * width + x) * 4;
      pixels[offset] = Math.min(255, 40 + horizon * 42 + glow * (warmPanel ? 238 : 215));
      pixels[offset + 1] = Math.min(255, 48 + horizon * 48 + glow * (warmPanel ? 190 : 222));
      pixels[offset + 2] = Math.min(255, 60 + horizon * 54 + glow * (warmPanel ? 130 : 235));
      pixels[offset + 3] = 255;
    }
  }

  const environment = new THREE.DataTexture(pixels, width, height, THREE.RGBAFormat);
  environment.mapping = THREE.EquirectangularReflectionMapping;
  environment.colorSpace = THREE.SRGBColorSpace;
  environment.minFilter = THREE.LinearFilter;
  environment.magFilter = THREE.LinearFilter;
  environment.needsUpdate = true;
  return environment;
}

export function loadTravelShipAsset(renderer) {
  return new GLTFLoader().loadAsync(SHIP_MODEL_URL).then((asset) => {
    const anisotropy = Math.min(
      16,
      renderer?.capabilities?.getMaxAnisotropy?.() || 1,
    ),
      studioEnvironment = createShipStudioEnvironment();
    asset.scene.traverse((part) => {
      if (!part.isMesh) return;
      for (const material of [].concat(part.material || [])) {
        if (!material.userData.parcharMetalFinish) {
          material.color.multiplyScalar(1.25);
          material.userData.parcharMetalFinish = true;
        }
        material.metalness = 0.52;
        material.roughness = 0.4;
        material.envMap = studioEnvironment;
        material.envMapIntensity = 1.25;
        material.needsUpdate = true;
        for (const texture of new Set([
          material.map,
          material.metalnessMap,
          material.roughnessMap,
          material.normalMap,
        ])) {
          if (!texture) continue;
          texture.anisotropy = anisotropy;
          texture.needsUpdate = true;
        }
      }
    });
    return asset;
  });
}

function makeCometPlume(length, radius, phase, paletteColors) {
  const rings = 28,
    sides = 24,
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

export function createTravelShip(asset) {
  if (!asset?.scene) throw new Error("The Parchar spacecraft model is unavailable.");

  const ship = new THREE.Group();
  ship.name = "parchar-user-spacecraft";

  const model = asset.scene.clone(true);
  model.quaternion.copy(SHIP_LOCAL_PITCH).multiply(
    new THREE.Quaternion().setFromRotationMatrix(SHIP_SOURCE_ORIENTATION),
  );
  model.updateMatrixWorld(true);
  const sourceBounds = new THREE.Box3().setFromObject(model),
    sourceSize = sourceBounds.getSize(new THREE.Vector3()),
    modelScale = SHIP_MODEL_LENGTH / sourceSize.z,
    targetWingSpan = SHIP_MODEL_LENGTH / SHIP_LENGTH_TO_WINGSPAN,
    widthScale = targetWingSpan / (sourceSize.x * modelScale);
  model.name = "parchar-spacecraft-glb";
  model.scale.set(modelScale, modelScale, modelScale * widthScale);
  model.position.y = -SHIP_SURFACE_OFFSET - sourceBounds.min.y * modelScale;
  model.updateMatrixWorld(true);
  model.traverse((part) => {
    if (part.isMesh) {
      part.castShadow = true;
      part.receiveShadow = true;
      part.frustumCulled = false;
    }
  });
  ship.add(model);
  ship.updateMatrixWorld(true);

  const landingGear = [];
  model.traverse((part) => {
    const name = part.name.toLowerCase();
    if (name.includes("pata") || /^pie(?:\s|$)/.test(name)) landingGear.push(part);
  });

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
    landingGear.forEach((part) => {
      part.visible = power < 0.98;
    });
  };
  ship.userData.modelScale = modelScale;
  ship.userData.nosePitch = SHIP_NOSE_PITCH;
  ship.userData.setEnginePower(0);
  return ship;
}
