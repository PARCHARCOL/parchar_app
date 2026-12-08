import * as THREE from "three";

export const SHIP_SURFACE_OFFSET = 0.66;

export function createTravelShip() {
  const group = new THREE.Group();
  group.name = "parchar-rocket-ship";
  const shell = new THREE.MeshStandardMaterial({
      color: "#f3f4f6",
      metalness: 0.22,
      roughness: 0.32,
    }),
    blue = new THREE.MeshStandardMaterial({
      color: "#147fd1",
      metalness: 0.35,
      roughness: 0.28,
    }),
    blueLight = new THREE.MeshStandardMaterial({
      color: "#49b7ff",
      metalness: 0.22,
      roughness: 0.2,
      emissive: "#087bd1",
      emissiveIntensity: 0.18,
    }),
    silver = new THREE.MeshStandardMaterial({
      color: "#aab5c1",
      metalness: 0.7,
      roughness: 0.24,
    }),
    windowMaterial = new THREE.MeshPhysicalMaterial({
      color: "#168ce0",
      metalness: 0.25,
      roughness: 0.14,
      clearcoat: 1,
      clearcoatRoughness: 0.08,
      emissive: "#07569d",
      emissiveIntensity: 0.24,
    }),
    fire = new THREE.MeshBasicMaterial({
      color: "#ff4d26",
      transparent: true,
      opacity: 0,
      depthWrite: false,
    }),
    fireCore = new THREE.MeshBasicMaterial({
      color: "#ffe27b",
      transparent: true,
      opacity: 0,
      depthWrite: false,
    }),
    glow = new THREE.MeshBasicMaterial({
      color: "#ffae42",
      transparent: true,
      opacity: 0,
      depthWrite: false,
    }),
    engines = [];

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

  const body = add(
    "rocket-fuselage",
    new THREE.CylinderGeometry(0.4, 0.37, 1.82, 20, 1),
    shell,
    [0, 0.96, 0],
  );
  body.name = "rocket-fuselage";
  add(
    "blue-nose-cone",
    new THREE.ConeGeometry(0.405, 0.74, 20),
    blue,
    [0, 2.24, 0],
  );

  for (const y of [1.78, 0.2]) {
    const band = add(
      "blue-hull-band",
      new THREE.TorusGeometry(y > 1 ? 0.398 : 0.373, 0.035, 8, 28),
      y > 1 ? blueLight : silver,
      [0, y, 0],
    );
    band.rotation.x = Math.PI / 2;
  }

  const windowFrame = add(
    "cockpit-window-frame",
    new THREE.TorusGeometry(0.235, 0.047, 10, 28),
    silver,
    [0, 1.16, -0.37],
  );
  windowFrame.name = "cockpit-window-frame";
  const window = add(
    "cockpit-window",
    new THREE.SphereGeometry(0.22, 20, 14),
    windowMaterial,
    [0, 1.16, -0.375],
    [1, 1, 0.3],
  );
  window.name = "cockpit-window";

  for (const side of [-1, 1]) {
    const finShape = new THREE.Shape();
    finShape.moveTo(side * 0.32, 0.66);
    finShape.lineTo(side * 0.76, -0.22);
    finShape.lineTo(side * 0.38, -0.56);
    finShape.lineTo(side * 0.29, -0.17);
    finShape.closePath();
    const fin = add(
      side < 0 ? "left-blue-fin" : "right-blue-fin",
      new THREE.ExtrudeGeometry(finShape, {
        depth: 0.16,
        bevelEnabled: true,
        bevelSegments: 1,
        steps: 1,
        bevelSize: 0.025,
        bevelThickness: 0.025,
      }),
      blue,
      [0, 0, -0.04],
    );
    fin.material.side = THREE.DoubleSide;
    fin.castShadow = true;

    const booster = add(
      side < 0 ? "left-booster" : "right-booster",
      new THREE.CapsuleGeometry(0.13, 0.45, 4, 10),
      shell,
      [side * 0.5, 0.57, 0],
    );
    booster.scale.set(0.9, 1, 0.92);
    add(
      side < 0 ? "left-booster-nozzle" : "right-booster-nozzle",
      new THREE.CylinderGeometry(0.09, 0.12, 0.2, 12),
      silver,
      [side * 0.5, 0.21, 0],
    );

    const nozzle = add(
      side < 0 ? "left-engine-nozzle" : "right-engine-nozzle",
      new THREE.CylinderGeometry(0.11, 0.15, 0.23, 12),
      silver,
      [side * 0.5, 0.1, 0],
    );
    nozzle.name = side < 0 ? "left-engine-nozzle" : "right-engine-nozzle";
    const flame = add(
      side < 0 ? "left-engine-flame" : "right-engine-flame",
      new THREE.ConeGeometry(0.14, 1, 12),
      fire,
      [side * 0.5, -0.5, 0],
    );
    flame.scale.y = -1;
    const core = add(
      side < 0 ? "left-engine-core" : "right-engine-core",
      new THREE.ConeGeometry(0.075, 1, 10),
      fireCore,
      [side * 0.5, -0.34, 0],
    );
    core.scale.y = -1;
    engines.push({ nozzle, flame, core, side });
  }

  const centralNozzle = add(
    "main-engine-nozzle",
    new THREE.CylinderGeometry(0.18, 0.25, 0.3, 16),
    silver,
    [0, 0.08, 0],
  );
  const mainFlame = add(
    "main-engine-flame",
    new THREE.ConeGeometry(0.22, 1.25, 16),
    fire,
    [0, -0.62, 0],
  );
  mainFlame.scale.y = -1;
  const mainCore = add(
    "main-engine-core",
    new THREE.ConeGeometry(0.12, 0.94, 14),
    fireCore,
    [0, -0.47, 0],
  );
  mainCore.scale.y = -1;
  const engineGlow = add(
    "main-engine-glow",
    new THREE.SphereGeometry(0.23, 12, 8),
    glow,
    [0, -0.08, 0],
    [1, 0.4, 1],
  );
  engines.push({ nozzle: centralNozzle, flame: mainFlame, core: mainCore, side: 0, glow: engineGlow });

  const cockpitHighlight = add(
    "cockpit-highlight",
    new THREE.SphereGeometry(0.055, 10, 8),
    new THREE.MeshBasicMaterial({ color: "#c9efff" }),
    [-0.065, 1.25, -0.439],
    [1, 1.5, 0.25],
  );
  cockpitHighlight.castShadow = false;

  group.userData.setEnginePower = (value) => {
    const power = THREE.MathUtils.clamp(Number(value) || 0, 0, 1);
    engines.forEach(({ nozzle, flame, core, side, glow: engineHalo }) => {
      const length = (side === 0 ? 0.55 : 0.38) + power * (side === 0 ? 1.1 : 0.78);
      flame.visible = core.visible = power > 0.03;
      flame.scale.y = -length;
      flame.position.y = nozzle.position.y - length * 0.5 - nozzle.geometry.parameters.height * 0.5;
      core.scale.y = -length * 0.72;
      core.position.y = nozzle.position.y - length * 0.36 - nozzle.geometry.parameters.height * 0.5;
      flame.material.opacity = 0.18 + power * 0.72;
      core.material.opacity = 0.25 + power * 0.72;
      if (engineHalo) {
        engineHalo.visible = power > 0.03;
        engineHalo.material.opacity = 0.18 + power * 0.7;
        engineHalo.scale.y = 0.4 + power * 1.2;
      }
    });
    group.userData.enginePower = power;
  };
  group.userData.setEnginePower(0);
  return group;
}
