import * as THREE from "three";

export const SHIP_SURFACE_OFFSET = 2.42;

export function createTravelShip() {
  const group = new THREE.Group();
  group.name = "parchar-rocket-ship";
  const hull = new THREE.MeshPhysicalMaterial({
      color: "#dfe3e5",
      metalness: 0.72,
      roughness: 0.3,
      clearcoat: 0.72,
      clearcoatRoughness: 0.24,
    }),
    hullLight = new THREE.MeshPhysicalMaterial({
      color: "#f0f1ef",
      metalness: 0.58,
      roughness: 0.27,
      clearcoat: 0.78,
      clearcoatRoughness: 0.2,
    }),
    panelShadow = new THREE.MeshStandardMaterial({
      color: "#30383d",
      metalness: 0.84,
      roughness: 0.32,
    }),
    titanium = new THREE.MeshStandardMaterial({
      color: "#859199",
      metalness: 0.9,
      roughness: 0.24,
    }),
    glass = new THREE.MeshPhysicalMaterial({
      color: "#101820",
      metalness: 0.54,
      roughness: 0.16,
      clearcoat: 1,
      clearcoatRoughness: 0.07,
    }),
    cyanGlass = new THREE.MeshPhysicalMaterial({
      color: "#45caff",
      metalness: 0.3,
      roughness: 0.14,
      clearcoat: 1,
      emissive: "#0876a6",
      emissiveIntensity: 0.55,
    }),
    cyanGlow = new THREE.MeshBasicMaterial({
      color: "#70dfff",
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
    exhaust = new THREE.MeshBasicMaterial({
      color: "#48cfff",
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
    exhaustCore = new THREE.MeshBasicMaterial({
      color: "#edfcff",
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

  function add(parent, name, geometry, material, position, scale = [1, 1, 1]) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.position.set(...position);
    mesh.scale.set(...scale);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  function ring(parent, name, radius, thickness, material, position, arc = Math.PI * 2) {
    return add(
      parent,
      name,
      new THREE.TorusGeometry(radius, thickness, 16, 72, arc),
      material,
      position,
    );
  }

  function axialCylinder(parent, name, radius, depth, material, position) {
    const mesh = add(
      parent,
      name,
      new THREE.CylinderGeometry(radius, radius, depth, 32, 1),
      material,
      position,
    );
    mesh.rotation.x = Math.PI / 2;
    return mesh;
  }

  add(
    group,
    "capsule-pressure-shell",
    new THREE.SphereGeometry(1, 64, 40),
    hull,
    [0, 0, 0],
    [1.25, 1.25, 0.88],
  );
  add(
    group,
    "cockpit-black-glass",
    new THREE.SphereGeometry(1, 64, 40),
    glass,
    [0, 0, 0.34],
    [1.12, 1.12, 0.68],
  );
  ring(group, "cockpit-rim", 1.08, 0.095, titanium, [0, 0, 0.48]);
  ring(group, "cockpit-inner-seal", 0.97, 0.025, panelShadow, [0, 0, 0.53]);

  const panelCount = 8,
    panelInner = 1.25,
    panelOuter = 2.08,
    panelGap = 0.055;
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
    const shell = new THREE.ExtrudeGeometry(shape, {
      depth: 0.3,
      bevelEnabled: true,
      bevelSegments: 3,
      steps: 1,
      bevelSize: 0.045,
      bevelThickness: 0.04,
      curveSegments: 10,
    });
    add(
      group,
      `white-armor-panel-${i + 1}`,
      shell,
      i % 3 === 1 ? hull : hullLight,
      [0, 0, -0.18],
    );

    const angle = (start + end) / 2,
      mid = (panelInner + panelOuter) / 2;
    const seam = add(
      group,
      `panel-inlay-${i + 1}`,
      new THREE.BoxGeometry(0.025, 0.46, 0.018),
      titanium,
      [Math.cos(angle) * mid, Math.sin(angle) * mid, 0.145],
    );
    seam.rotation.z = angle - Math.PI / 2;
  }

  ring(group, "outer-structural-rim", 1.83, 0.105, panelShadow, [0, 0, -0.02]);
  ring(group, "outer-cold-metal-edge", 2.075, 0.055, titanium, [0, 0, 0.02]);
  ring(group, "inner-pressure-seal", 1.27, 0.07, panelShadow, [0, 0, 0.14]);

  const fastenerGeometry = new THREE.CylinderGeometry(0.037, 0.037, 0.035, 12),
    fasteners = new THREE.InstancedMesh(fastenerGeometry, titanium, 24),
    fastener = new THREE.Object3D();
  fasteners.name = "outer-hull-fasteners";
  fasteners.castShadow = true;
  fasteners.receiveShadow = true;
  for (let i = 0; i < 24; i++) {
    const angle = (i * Math.PI * 2) / 24,
      x = Math.cos(angle) * 1.91,
      y = Math.sin(angle) * 1.91;
    fastener.position.set(x, y, 0.17);
    fastener.rotation.set(Math.PI / 2, 0, 0);
    fastener.updateMatrix();
    fasteners.setMatrixAt(i, fastener.matrix);
  }
  group.add(fasteners);

  for (const [index, x] of [-0.48, 0.48].entries()) {
    ring(
      group,
      `blue-cockpit-light-rim-${index + 1}`,
      0.2,
      0.045,
      titanium,
      [x, 0.04, 0.96],
    );
    add(
      group,
      `blue-cockpit-light-${index + 1}`,
      new THREE.SphereGeometry(1, 24, 16),
      cyanGlass,
      [x, 0.04, 0.96],
      [0.15, 0.15, 0.07],
    ).castShadow = false;
    add(
      group,
      `blue-cockpit-halo-${index + 1}`,
      new THREE.SphereGeometry(1, 18, 12),
      cyanGlow,
      [x, 0.04, 0.94],
      [0.25, 0.22, 0.08],
    ).castShadow = false;
  }

  const arms = [];
  for (const side of [-1, 1]) {
    const arm = new THREE.Group();
    arm.name = side < 0 ? "left-deployable-arm" : "right-deployable-arm";
    arm.position.set(side * 1.38, 0.18, 0.03);
    arm.scale.x = side;
    group.add(arm);

    const plate = new THREE.Shape();
    plate.moveTo(-0.08, -0.2);
    plate.quadraticCurveTo(-0.03, 0.12, 0.15, 0.36);
    plate.lineTo(0.42, 0.78);
    plate.quadraticCurveTo(0.58, 1.02, 0.35, 1.28);
    plate.quadraticCurveTo(0.04, 1.42, -0.12, 1.12);
    plate.lineTo(-0.34, 0.57);
    plate.quadraticCurveTo(-0.52, 0.16, -0.34, -0.12);
    plate.closePath();
    add(
      arm,
      side < 0 ? "left-arm-ceramic-shield" : "right-arm-ceramic-shield",
      new THREE.ExtrudeGeometry(plate, {
        depth: 0.32,
        bevelEnabled: true,
        bevelSegments: 4,
        steps: 1,
        bevelSize: 0.065,
        bevelThickness: 0.055,
        curveSegments: 12,
      }),
      hullLight,
      [0, 0, -0.1],
    );
    const armEdge = add(
      arm,
      side < 0 ? "left-arm-titanium-rail" : "right-arm-titanium-rail",
      new THREE.BoxGeometry(0.065, 0.78, 0.075),
      titanium,
      [0.25, 0.64, 0.24],
    );
    armEdge.rotation.z = -0.43;

    const hinge = axialCylinder(
      arm,
      side < 0 ? "left-arm-hinge" : "right-arm-hinge",
      0.23,
      0.37,
      panelShadow,
      [0, 0, 0.12],
    );
    hinge.name = side < 0 ? "left-arm-hinge" : "right-arm-hinge";
    ring(arm, side < 0 ? "left-hinge-collar" : "right-hinge-collar", 0.2, 0.04, titanium, [0, 0, 0.32]);

    arms.push({ group: arm, side });
  }

  const rearEntry = axialCylinder(
    group,
    "rear-entry-hatch",
    0.58,
    0.14,
    panelShadow,
    [0, 0, -1.22],
  );
  rearEntry.rotation.x = -Math.PI / 2;
  ring(group, "rear-entry-frame", 0.6, 0.07, titanium, [0, 0, -1.32]);
  ring(group, "rear-hatch-lock", 0.13, 0.035, hullLight, [0, 0, -1.405]);
  const engines = [];
  for (const [index, x] of [-0.42, 0, 0.42].entries()) {
    const centerNozzle = index === 1,
      nozzle = add(
        group,
        centerNozzle ? "main-engine-nozzle" : `side-engine-nozzle-${index}`,
        new THREE.CylinderGeometry(centerNozzle ? 0.14 : 0.1, centerNozzle ? 0.2 : 0.15, 0.25, 20),
        titanium,
        [x, 0, -1.22],
      ),
      flame = add(
        group,
        centerNozzle ? "main-engine-flame" : `side-engine-flame-${index}`,
        new THREE.ConeGeometry(centerNozzle ? 0.2 : 0.13, 1, 20),
        exhaust,
        [x, 0, -1.72],
      ),
      core = add(
        group,
        centerNozzle ? "main-engine-core" : `side-engine-core-${index}`,
        new THREE.ConeGeometry(centerNozzle ? 0.105 : 0.07, 1, 16),
        exhaustCore,
        [x, 0, -1.68],
      );
    nozzle.rotation.x = flame.rotation.x = core.rotation.x = -Math.PI / 2;
    flame.visible = core.visible = false;
    flame.material = exhaust.clone();
    core.material = exhaustCore.clone();
    engines.push({ nozzle, flame, core, centerNozzle });
  }

  group.userData.setEnginePower = (value) => {
    const power = THREE.MathUtils.clamp(Number(value) || 0, 0, 1),
      raw = THREE.MathUtils.clamp((power - 0.12) / 0.55, 0, 1),
      deploy = raw * raw * (3 - 2 * raw);
    arms.forEach(({ group: arm, side }) => {
      arm.rotation.z = -side * (0.72 + deploy * 0.68);
    });
    engines.forEach(({ nozzle, flame, core, centerNozzle }) => {
      const length = (centerNozzle ? 1.15 : 0.72) + power * (centerNozzle ? 1.95 : 1.2);
      flame.visible = core.visible = power > 0.03;
      flame.scale.set(1, 1, length);
      core.scale.set(1, 1, length * 0.68);
      flame.position.set(nozzle.position.x, 0, nozzle.position.z - length * 0.48);
      core.position.set(nozzle.position.x, 0, nozzle.position.z - length * 0.38);
      flame.material.opacity = 0.3 + power * 0.62;
      core.material.opacity = 0.42 + power * 0.54;
    });
    group.userData.enginePower = power;
    group.userData.armDeployment = deploy;
  };
  group.userData.setEnginePower(0);
  return group;
}
