import * as THREE from "three";

export const SHIP_SURFACE_OFFSET = 2.42;

export function createTravelShip() {
  const group = new THREE.Group();
  group.name = "parchar-rocket-ship";
  const shell = new THREE.MeshStandardMaterial({
      color: "#f4f5f4",
      metalness: 0.28,
      roughness: 0.31,
    }),
    panelAlt = new THREE.MeshStandardMaterial({
      color: "#c7ccd0",
      metalness: 0.42,
      roughness: 0.34,
    }),
    trim = new THREE.MeshStandardMaterial({
      color: "#65727c",
      metalness: 0.78,
      roughness: 0.22,
    }),
    glass = new THREE.MeshPhysicalMaterial({
      color: "#101820",
      metalness: 0.48,
      roughness: 0.19,
      clearcoat: 1,
      clearcoatRoughness: 0.08,
    }),
    blue = new THREE.MeshPhysicalMaterial({
      color: "#138ce0",
      metalness: 0.32,
      roughness: 0.15,
      clearcoat: 1,
      emissive: "#007dcc",
      emissiveIntensity: 0.48,
    }),
    blueHalo = new THREE.MeshBasicMaterial({
      color: "#70dfff",
      transparent: true,
      opacity: 0.74,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
    exhaust = new THREE.MeshBasicMaterial({
      color: "#57d9ff",
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
    exhaustCore = new THREE.MeshBasicMaterial({
      color: "#e3fbff",
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

  function add(name, geometry, material, position, scale = [1, 1, 1]) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.position.set(...position);
    mesh.scale.set(...scale);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  }

  function ring(name, radius, thickness, material, position) {
    return add(
      name,
      new THREE.TorusGeometry(radius, thickness, 10, 48),
      material,
      position,
    );
  }

  const rearHull = add(
      "saucer-rear-hull",
      new THREE.SphereGeometry(1, 28, 20),
      panelAlt,
      [0, 0, -0.08],
      [1.34, 1.34, 0.52],
    ),
    core = add(
      "saucer-core",
      new THREE.SphereGeometry(1, 32, 24),
      glass,
      [0, 0, 0.34],
      [1.12, 1.12, 0.48],
    );
  rearHull.castShadow = true;
  ring("cockpit-rim", 1.08, 0.105, trim, [0, 0, 0.42]);
  ring("outer-hull-ring", 1.78, 0.34, trim, [0, 0, -0.03]);

  const panelCount = 8,
    panelGap = 0.075,
    panelInner = 1.42,
    panelOuter = 2.08;
  for (let i = 0; i < panelCount; i++) {
    const start = (i * Math.PI * 2) / panelCount + panelGap,
      end = ((i + 1) * Math.PI * 2) / panelCount - panelGap,
      shape = new THREE.Shape();
    shape.moveTo(panelInner * Math.cos(start), panelInner * Math.sin(start));
    shape.lineTo(panelOuter * Math.cos(start), panelOuter * Math.sin(start));
    shape.absarc(0, 0, panelOuter, start, end, false);
    shape.lineTo(panelInner * Math.cos(end), panelInner * Math.sin(end));
    shape.absarc(0, 0, panelInner, end, start, true);
    shape.closePath();
    const geometry = new THREE.ExtrudeGeometry(shape, {
      depth: 0.28,
      bevelEnabled: true,
      bevelSegments: 2,
      steps: 1,
      bevelSize: 0.035,
      bevelThickness: 0.035,
      curveSegments: 6,
    });
    add(
      `white-armor-panel-${i + 1}`,
      geometry,
      i % 3 === 1 ? panelAlt : shell,
      [0, 0, -0.12],
    );
  }

  for (const [index, x] of [-0.49, 0.49].entries()) {
    const lampRing = ring(
        `blue-cockpit-light-rim-${index + 1}`,
        0.205,
        0.045,
        trim,
        [x, 0, 0.827],
      ),
      lamp = add(
        `blue-cockpit-light-${index + 1}`,
        new THREE.SphereGeometry(0.17, 20, 14),
        blue,
        [x, 0, 0.83],
        [1, 1, 0.48],
      ),
      glow = add(
        `blue-cockpit-halo-${index + 1}`,
        new THREE.SphereGeometry(0.28, 14, 10),
        blueHalo,
        [x, 0, 0.82],
        [1, 1, 0.24],
      );
    lampRing.castShadow = false;
    lamp.castShadow = glow.castShadow = false;
  }

  for (const [i, angle] of [0, Math.PI / 2, Math.PI, (Math.PI * 3) / 2].entries()) {
    const brace = add(
      `radial-hull-brace-${i + 1}`,
      new THREE.BoxGeometry(0.105, 0.52, 0.16),
      i % 2 ? trim : shell,
      [Math.cos(angle) * 1.24, Math.sin(angle) * 1.24, 0.13],
    );
    brace.rotation.z = angle;
  }

  const engines = [];
  for (const [index, x] of [-0.74, 0, 0.74].entries()) {
    const nozzle = add(
        index === 1 ? "main-engine-nozzle" : `side-engine-nozzle-${index}`,
        new THREE.CylinderGeometry(0.105, 0.15, 0.24, 12),
        trim,
        [x, 0, -0.45],
      ),
      flame = add(
        index === 1 ? "main-engine-flame" : `side-engine-flame-${index}`,
        new THREE.ConeGeometry(index === 1 ? 0.2 : 0.12, 1, 12),
        exhaust,
        [x, 0, -0.8],
      ),
      coreFlame = add(
        index === 1 ? "main-engine-core" : `side-engine-core-${index}`,
        new THREE.ConeGeometry(index === 1 ? 0.1 : 0.065, 1, 10),
        exhaustCore,
        [x, 0, -0.74],
      );
    nozzle.rotation.x = flame.rotation.x = coreFlame.rotation.x = -Math.PI / 2;
    flame.visible = coreFlame.visible = false;
    flame.material = exhaust.clone();
    coreFlame.material = exhaustCore.clone();
    engines.push({ nozzle, flame, core: coreFlame, index });
  }

  group.userData.setEnginePower = (value) => {
    const power = THREE.MathUtils.clamp(Number(value) || 0, 0, 1);
    engines.forEach(({ nozzle, flame, core: inner, index }) => {
      const length = (index === 1 ? 1.25 : 0.72) + power * (index === 1 ? 1.9 : 1.1);
      flame.visible = inner.visible = power > 0.03;
      flame.scale.set(1, 1, length);
      inner.scale.set(1, 1, length * 0.72);
      flame.position.set(nozzle.position.x, 0, nozzle.position.z - length * 0.46);
      inner.position.set(nozzle.position.x, 0, nozzle.position.z - length * 0.36);
      flame.material.opacity = 0.42 + power * 0.48;
      inner.material.opacity = 0.55 + power * 0.42;
    });
    group.userData.enginePower = power;
  };
  group.userData.setEnginePower(0);
  return group;
}
