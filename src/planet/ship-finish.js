/* Copyright (c) JOSIDIA. Parchar source attribution. */
import * as THREE from "three";
import { createStudioEnvironment } from "./procedural-ship";
import palette from "../../lib/ship-palette.cjs";

let finishTexture;

function getFinishTexture() {
  if (finishTexture) return finishTexture;
  const size = 256, pixels = new Uint8Array(size * size * 4);
  const hash = (x, y) => {
    const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return n - Math.floor(n);
  };
  function noise(u, v, nx, ny) {
    const x = u * nx, y = v * ny, ix = Math.floor(x), iy = Math.floor(y);
    let a = x - ix, b = y - iy;
    a = a * a * (3 - 2 * a);
    b = b * b * (3 - 2 * b);
    const sample = (dx, dy) => hash((ix + dx) % nx, (iy + dy) % ny);
    return THREE.MathUtils.lerp(
      THREE.MathUtils.lerp(sample(0, 0), sample(1, 0), a),
      THREE.MathUtils.lerp(sample(0, 1), sample(1, 1), a), b,
    );
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size;
    // Isotropic paint grain avoids directional bands resembling wood.
    const broad = noise(u, v, 12, 12);
    const medium = noise(u, v, 48, 48);
    const grain = noise(u, v, 128, 128);
    const value = Math.max(0, Math.min(255, Math.round(255 * (0.2 * broad + 0.3 * medium + 0.5 * grain))));
    const i = (y * size + x) * 4;
    pixels.set([value, value, value, 255], i);
  }
  finishTexture = new THREE.DataTexture(pixels, size, size, THREE.RGBAFormat);
  finishTexture.wrapS = finishTexture.wrapT = THREE.RepeatWrapping;
  finishTexture.magFilter = THREE.LinearFilter;
  finishTexture.minFilter = THREE.LinearMipMapLinearFilter;
  finishTexture.generateMipmaps = true;
  finishTexture.anisotropy = 4;
  finishTexture.needsUpdate = true;
  return finishTexture;
}

export function applyHullFinish(root) {
  const texture = getFinishTexture(), environment = createStudioEnvironment(), processed = new Set();
  root.traverse((part) => {
    if (!part.isMesh) return;
    for (const mat of Array.isArray(part.material) ? part.material : [part.material]) {
      if (!mat || processed.has(mat)) continue;
      processed.add(mat);
      if (/Juntas de blindaje|Titanio expuesto \| borde fino/i.test(mat.name)) {
        // Separate fine panel trim from the hull at grazing camera angles.
        mat.polygonOffset = true;
        mat.polygonOffsetFactor = -1;
        mat.polygonOffsetUnits = -1;
        mat.needsUpdate = true;
      }
      if (mat.isMeshStandardMaterial) {
        const color = palette.surfaceColor(mat.name);
        if (color) mat.color.set(color);
        if (/Juntas (de blindaje|y conductos)/i.test(mat.name)) {
          mat.metalness = 0.15;
          mat.roughness = 0.60;
        }
        if (color === palette.aluminum) {
          mat.metalness = 0.78;
          mat.roughness = 0.30;
        }
        mat.envMap = environment;
        mat.envMapIntensity = /vidrio|cristal/i.test(mat.name) ? 1.7 : 1.1;
        mat.needsUpdate = true;
      }
      if (!/Naranja \| (blindaje ceramico|placas)/i.test(mat.name)) continue;
      mat.color.set(palette.hull);
      mat.metalness = 0.32;
      mat.roughness = 0.40;
      mat.envMapIntensity = 0.8;
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.shipFinishMap = { value: texture };
        shader.vertexShader = shader.vertexShader
          .replace("#include <common>", `#include <common>
            varying vec3 shipFinishPosition;
            varying vec3 shipFinishNormal;`)
          .replace("#include <begin_vertex>", `#include <begin_vertex>
            shipFinishPosition = position;
            shipFinishNormal = normal;`);
        shader.fragmentShader = shader.fragmentShader
          .replace("#include <common>", `#include <common>
            uniform sampler2D shipFinishMap;
            varying vec3 shipFinishPosition;
            varying vec3 shipFinishNormal;
            float shipWeather() {
              vec3 p = shipFinishPosition * 0.22;
              vec3 w = pow(abs(normalize(shipFinishNormal)), vec3(4.0));
              w /= max(w.x + w.y + w.z, 0.0001);
              return texture2D(shipFinishMap, p.zy).r * w.x
                + texture2D(shipFinishMap, p.zx).r * w.y
                + texture2D(shipFinishMap, p.xy).r * w.z;
            }`)
          .replace("#include <color_fragment>", `#include <color_fragment>
            float weather = shipWeather();
            diffuseColor.rgb *= mix(0.97, 1.025, weather);`)
          .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
            roughnessFactor = clamp(roughnessFactor + (0.5 - weather) * 0.12, 0.35, 0.45);`);
      };
      mat.customProgramCacheKey = () => "josidia-hull-finish-v3";
      mat.needsUpdate = true;
    }
  });
}
