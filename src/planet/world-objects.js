/* Copyright (c) JOSIDIA. Parchar source attribution. */
import * as THREE from "three";
import { RADIUS } from "./spec";

// Four shared instance pools keep a planted world cheap to render on phones.
export function createWorldObjects(scene) {
  const root = new THREE.Group();
  root.name = "siembras-y-construcciones";
  scene.add(root);
  const MAX_LANTERN_LIGHTS = 8,
    bulbMaterial = new THREE.MeshStandardMaterial({
      color: "#fff1b0",
      emissive: "#ffbd52",
      emissiveIntensity: 0,
      roughness: 0.28,
    }),
    lanternLights = [];
  const material = new THREE.MeshStandardMaterial({
    color: "#ffffff",
    roughness: 0.72,
  });
  const definitions = {
    box: new THREE.BoxGeometry(1, 1, 1),
    sphere: new THREE.SphereGeometry(1, 10, 8),
    cylinder: new THREE.CylinderGeometry(1, 1, 1, 8),
    cone: new THREE.ConeGeometry(1, 1, 7),
  };
  let pools = {},
    bulbPool = null,
    night = 0,
    capacity = 0;
  const anchor = new THREE.Object3D(),
    part = new THREE.Object3D(),
    matrix = new THREE.Matrix4(),
    color = new THREE.Color(),
    up = new THREE.Vector3(0, 1, 0);
  function reserve(count) {
    if (count <= capacity) return;
    capacity = Math.max(96, count);
    for (const pool of Object.values(pools)) {
      root.remove(pool);
      pool.dispose();
    }
    pools = Object.fromEntries(
      Object.entries(definitions).map(([key, geometry]) => {
        const pool = new THREE.InstancedMesh(geometry, material, capacity * 48);
        pool.frustumCulled = false;
        pool.castShadow = pool.receiveShadow = true;
        pool.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        root.add(pool);
        return [key, pool];
      }),
    );
    bulbPool = new THREE.InstancedMesh(definitions.sphere, bulbMaterial, capacity);
    bulbPool.frustumCulled = false;
    bulbPool.castShadow = false;
    root.add(bulbPool);
  }
  function getLanternLight(index) {
    if (!lanternLights[index]) {
      lanternLights[index] = new THREE.PointLight("#ffd17a", 0, 8, 2);
      lanternLights[index].castShadow = false;
      scene.add(lanternLights[index]);
    }
    return lanternLights[index];
  }
  function add(shape, tint, x, y, z, sx, sy, sz, angle = 0) {
    const pool = pools[shape],
      index = pool.count++;
    part.position.set(x, y, z);
    part.rotation.set(0, 0, angle);
    part.scale.set(sx, sy, sz);
    part.updateMatrix();
    pool.setMatrixAt(
      index,
      matrix.multiplyMatrices(anchor.matrix, part.matrix),
    );
    pool.setColorAt(index, color.set(tint));
  }
  return {
    set(items) {
      const valid = items.filter(
        (o) =>
          Array.isArray(o.normal) &&
          o.normal.length === 3 &&
          o.normal.every(Number.isFinite),
      );
      reserve(valid.length || 1);
      Object.values(pools).forEach((pool) => {
        pool.count = 0;
      });
      bulbPool.count = 0;
      let lightCount = 0;
      for (const item of valid) {
        const n = new THREE.Vector3(...item.normal).normalize(),
          type = item.type || (item.kind === "cultivate" ? "flowers" : "tree");
        anchor.position.copy(n).multiplyScalar(RADIUS + 0.025);
        anchor.quaternion.setFromUnitVectors(up, n);
        anchor.scale.setScalar(
          ["tree", "fruit", "flowers", "grass"].includes(type)
            ? 0.7 +
                0.3 *
                  Math.min(
                    1,
                    Math.max(
                      0,
                      (Date.now() - Date.parse(item.createdAt || 0)) / 86400000,
                    ),
                  )
            : 1,
        );
        anchor.updateMatrix();
        if (type === "tree" || type === "fruit") {
          add("cylinder", "#a87c4d", 0, 1.05, 0, 0.13, 2.1, 0.13);
          for (const [x, y, z, s] of [
            [0, 2.6, 0, 1],
            [-0.55, 2.1, 0.1, 0.75],
            [0.5, 2.15, 0, 0.8],
          ])
            add(
              "sphere",
              type === "fruit" ? "#68ad49" : "#34946a",
              x,
              y,
              z,
              s,
              s * 0.9,
              s,
            );
          if (type === "fruit")
            for (let i = 0; i < 6; i++)
              add(
                "sphere",
                "#ffb94a",
                Math.cos(i) * 1.08,
                2.35 + (i % 2) * 0.3,
                Math.sin(i) * 1.03,
                0.18,
                0.19,
                0.18,
              );
        } else if (type === "grass") {
          add("sphere", "#4b9f55", 0, 0.03, 0, 1.1, 0.07, 1.1);
          for (let i = 0; i < 12; i++)
            add(
              "cone",
              i % 2 ? "#8cc95b" : "#45af79",
              Math.cos(i * 2.4) * 0.8,
              0.22,
              Math.sin(i * 2.4) * 0.8,
              0.14,
              0.45 + (i % 3) * 0.1,
              0.14,
            );
        } else if (type === "flowers") {
          for (let i = 0; i < 7; i++) {
            const x = Math.cos(i * 2.4) * 0.65,
              z = Math.sin(i * 2.4) * 0.65,
              y = 0.48 + (i % 3) * 0.15;
            add("cylinder", "#4d9f52", x, y / 2, z, 0.025, y, 0.025);
            add("sphere", "#ffe283", x, y + 0.03, z, 0.12, 0.1, 0.12);
            for (let p = 0; p < 4; p++)
              add(
                "sphere",
                i % 2 ? "#ee8acc" : "#ba9dff",
                x + Math.cos(p * 1.57) * 0.14,
                y,
                z + Math.sin(p * 1.57) * 0.14,
                0.16,
                0.06,
                0.14,
              );
          }
        } else if (type === "bench") {
          for (const x of [-0.7, 0.7])
            add("box", "#4c7278", x, 0.35, 0, 0.1, 0.7, 0.65);
          add("box", "#d9a766", 0, 0.73, 0, 1.9, 0.12, 0.8);
          add("box", "#d9a766", 0, 1.15, 0.35, 1.9, 0.65, 0.1);
        } else if (type === "lantern") {
          add("cylinder", "#577d88", 0, 1.3, 0, 0.07, 2.6, 0.07);
          part.position.set(0, 2.8, 0);
          part.rotation.set(0, 0, 0);
          part.scale.set(0.3, 0.4, 0.3);
          part.updateMatrix();
          bulbPool.setMatrixAt(
            bulbPool.count,
            matrix.multiplyMatrices(anchor.matrix, part.matrix),
          );
          bulbPool.setColorAt(bulbPool.count++, color.set("#fff1b0"));
          if (lightCount < MAX_LANTERN_LIGHTS) {
            const light = getLanternLight(lightCount++);
            light.position.set(0, 2.8, 0).applyMatrix4(anchor.matrix);
            light.intensity = night * 5;
            light.visible = night > 0.02;
          }
          add("cone", "#719792", 0, 3.16, 0, 0.45, 0.26, 0.45);
          add("cylinder", "#698577", 0, 0.06, 0, 0.25, 0.12, 0.25);
        } else if (type === "shelter") {
          for (const x of [-1, 1])
            for (const z of [-1, 1])
              add("box", "#c79560", x, 1.2, z, 0.16, 2.4, 0.16);
          for (let i = 0; i < 6; i++)
            add("box", "#e8c28b", -1.2 + i * 0.48, 2.45, 0, 0.2, 0.16, 2.7);
          add("box", "#b8aa84", 0, 0.05, 0, 2.6, 0.1, 2.6);
        }
      }
      for (const pool of Object.values(pools)) {
        pool.instanceMatrix.needsUpdate = true;
        if (pool.instanceColor) pool.instanceColor.needsUpdate = true;
      }
      bulbPool.instanceMatrix.needsUpdate = true;
      if (bulbPool.instanceColor) bulbPool.instanceColor.needsUpdate = true;
      for (const light of lanternLights.slice(lightCount)) {
        light.visible = false;
        light.intensity = 0;
      }
      root.userData.count = valid.length;
    },
    setNight(value) {
      night = Math.max(0, Math.min(1, Number(value) || 0));
      bulbMaterial.emissiveIntensity = night * 2.2;
      for (const light of lanternLights) {
        light.intensity = night * 5;
        light.visible = night > 0.02;
      }
    },
  };
}
