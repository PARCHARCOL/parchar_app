/* Copyright (c) JOSIDA. Parchar source attribution. */
import * as THREE from "three";

export const SHIP_SURFACE_OFFSET = 1.88;

function addPart(parent, name, geometry, material, position = [0, 0, 0]) {
  const part = new THREE.Mesh(geometry, material);
  part.name = name;
  part.position.set(...position);
  part.castShadow = true;
  part.receiveShadow = true;
  parent.add(part);
  return part;
}

function makeFlameGeometry(length, radius, phase) {
  const rings = 18,
    sides = 20,
    positions = [],
    colors = [],
    indices = [],
    palette = ["#e9fbff", "#8be8ff", "#4aaaff", "#2672e8"].map(
      (color) => new THREE.Color(color),
    );
  for (let ring = 0; ring <= rings; ring++) {
    const t = ring / rings,
      taper = Math.pow(1 - t, 0.9) * (0.94 + Math.sin(t * 17 + phase) * 0.09),
      centerX = Math.sin(t * 9 + phase) * t * radius * 0.075,
      centerY = Math.cos(t * 12 + phase) * t * radius * 0.07,
      colorPosition = t * (palette.length - 1),
      colorIndex = Math.min(palette.length - 2, Math.floor(colorPosition)),
      color = palette[colorIndex]
        .clone()
        .lerp(palette[colorIndex + 1], colorPosition - colorIndex);
    for (let side = 0; side <= sides; side++) {
      const angle = (side / sides) * Math.PI * 2,
        r = radius * taper * (1 + 0.08 * Math.sin(angle * 3 + t * 13 + phase));
      positions.push(
        centerX + Math.cos(angle) * r,
        centerY + Math.sin(angle) * r,
        -length * t,
      );
      colors.push(color.r, color.g, color.b);
      if (ring < rings && side < sides) {
        const a = ring * (sides + 1) + side,
          b = a + sides + 1;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function makeFuselage() {
  const sections = [
      [-2.65, 0.2, 0.19, 0.02],
      [-2.4, 0.53, 0.31, 0.01],
      [-1.9, 0.78, 0.41, 0],
      [-1.1, 0.86, 0.47, 0],
      [0, 0.76, 0.45, 0],
      [1.15, 0.62, 0.37, 0.01],
      [2.15, 0.43, 0.28, 0.015],
      [2.75, 0.18, 0.15, 0.025],
      [2.96, 0.012, 0.018, 0.025],
    ],
    positions = [],
    indices = [],
    radialSegments = 40,
    rowsPerSection = 5;
  for (let section = 0; section < sections.length - 1; section++) {
    const a = sections[section],
      b = sections[section + 1];
    for (let row = section === 0 ? 0 : 1; row <= rowsPerSection; row++) {
      const t = row / rowsPerSection,
        z = THREE.MathUtils.lerp(a[0], b[0], t),
        width = THREE.MathUtils.lerp(a[1], b[1], t),
        height = THREE.MathUtils.lerp(a[2], b[2], t),
        centerY = THREE.MathUtils.lerp(a[3], b[3], t);
      for (let radial = 0; radial <= radialSegments; radial++) {
        const angle = (radial / radialSegments) * Math.PI * 2;
        positions.push(width * Math.cos(angle), centerY + height * Math.sin(angle), z);
        if (section || row) {
          const vertex = positions.length / 3 - 1,
            previousRing = vertex - (radialSegments + 1);
          if (radial < radialSegments)
            indices.push(
              previousRing,
              previousRing + 1,
              vertex,
              previousRing + 1,
              vertex + 1,
              vertex,
            );
        }
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function makeWing(side, materials) {
  const outline = new THREE.Shape();
  outline.moveTo(side * 0.56, 1.46);
  outline.lineTo(side * 1.02, 1.42);
  outline.lineTo(side * 1.86, 0.74);
  outline.lineTo(side * 2.18, -0.82);
  outline.lineTo(side * 2.14, -1.52);
  outline.lineTo(side * 1.8, -1.64);
  outline.lineTo(side * 0.65, -1.18);
  outline.closePath();
  const wing = addPart(
    materials.root,
    side < 0 ? "spacecraft-wing-left" : "spacecraft-wing-right",
    new THREE.ExtrudeGeometry(outline, {
      depth: 0.14,
      bevelEnabled: true,
      bevelSegments: 3,
      steps: 1,
      bevelSize: 0.055,
      bevelThickness: 0.045,
      curveSegments: 8,
    }),
    materials.wing,
    [0, 0.1, 0],
  );
  wing.rotation.x = Math.PI / 2;
  wing.material.side = THREE.DoubleSide;
  const edgePoints = [
    [side * 1.86, 0.74],
    [side * 2.18, -0.82],
    [side * 2.14, -1.52],
  ].map(([x, z]) => new THREE.Vector3(x, 0.16, z));
  addPart(
    materials.root,
    side < 0 ? "spacecraft-wing-edge-left" : "spacecraft-wing-edge-right",
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edgePoints), 20, 0.025, 6, false),
    materials.edge,
  );
  return wing;
}

export function createTravelShip() {
  const ship = new THREE.Group();
  ship.name = "parchar-twin-engine-shuttle";
  const hull = new THREE.MeshPhysicalMaterial({
      color: "#e8edf0",
      metalness: 0.38,
      roughness: 0.27,
      clearcoat: 0.86,
      clearcoatRoughness: 0.2,
    }),
    wingMaterial = hull.clone(),
    hullShadow = new THREE.MeshStandardMaterial({
      color: "#66747c",
      metalness: 0.76,
      roughness: 0.3,
    }),
    edge = new THREE.MeshStandardMaterial({
      color: "#aebbc1",
      metalness: 0.82,
      roughness: 0.22,
    }),
    carbon = new THREE.MeshStandardMaterial({
      color: "#171f26",
      metalness: 0.72,
      roughness: 0.34,
    }),
    glass = new THREE.MeshPhysicalMaterial({
      color: "#06141e",
      metalness: 0.46,
      roughness: 0.095,
      clearcoat: 1,
      clearcoatRoughness: 0.025,
      emissive: "#092a3b",
      emissiveIntensity: 0.3,
    }),
    cyan = new THREE.MeshBasicMaterial({ color: "#55deff", toneMapped: false }),
    amber = new THREE.MeshBasicMaterial({ color: "#ff9b45", toneMapped: false });

  const body = addPart(ship, "spacecraft-main-fuselage", makeFuselage(), hull);
  body.material.side = THREE.DoubleSide;
  const belly = addPart(
    ship,
    "spacecraft-armored-belly",
    new THREE.SphereGeometry(1, 28, 18),
    hullShadow,
    [0, -0.47, -0.28],
  );
  belly.scale.set(0.65, 0.12, 1.45);

  for (const side of [-1, 1]) makeWing(side, { root: ship, wing: hull, edge });

  const cockpit = addPart(
    ship,
    "spacecraft-cockpit-glass",
    new THREE.SphereGeometry(1, 36, 24),
    glass,
    [0, 0.39, 0.42],
  );
  cockpit.scale.set(0.59, 0.22, 1.39);
  const canopyLine = [];
  for (let step = 0; step <= 64; step++) {
    const angle = (step / 64) * Math.PI * 2;
    canopyLine.push(
      new THREE.Vector3(
        Math.cos(angle) * 0.61,
        0.405 + Math.sin(angle) * 0.11,
        0.42 + Math.sin(angle) * 1.42,
      ),
    );
  }
  addPart(
    ship,
    "spacecraft-cockpit-titanium-rim",
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(canopyLine), 64, 0.036, 8, true),
    edge,
  );
  for (const [x, z] of [
    [-0.23, 0.68],
    [0.23, 0.68],
    [-0.28, 1.02],
    [0.28, 1.02],
  ]) {
    const cockpitDisplay = addPart(
      ship,
      "spacecraft-cockpit-display",
      new THREE.BoxGeometry(0.16, 0.012, 0.025),
      cyan,
      [x, 0.565, z],
    );
    cockpitDisplay.rotation.z = x * -0.12;
  }
  addPart(
    ship,
    "spacecraft-nose-sensor",
    new THREE.SphereGeometry(0.075, 16, 12),
    cyan,
    [0, 0.04, 2.82],
  );

  const engineCores = [],
    landingGear = [];
  for (const side of [-1, 1]) {
    const nacelle = new THREE.Group();
    nacelle.name = side < 0 ? "spacecraft-engine-pod-left" : "spacecraft-engine-pod-right";
    nacelle.position.set(side * 1.4, -0.015, -0.05);
    ship.add(nacelle);
    const profile = [
      new THREE.Vector2(0.12, -1.83),
      new THREE.Vector2(0.24, -1.68),
      new THREE.Vector2(0.29, -1.42),
      new THREE.Vector2(0.3, -0.85),
      new THREE.Vector2(0.28, 0.72),
      new THREE.Vector2(0.24, 1.35),
      new THREE.Vector2(0.16, 1.68),
      new THREE.Vector2(0.07, 1.78),
    ];
    const casing = addPart(
      nacelle,
      "spacecraft-engine-casing",
      new THREE.LatheGeometry(profile, 28),
      hull,
    );
    casing.rotation.x = Math.PI / 2;
    const collar = addPart(
      nacelle,
      "spacecraft-engine-rear-collar",
      new THREE.TorusGeometry(0.265, 0.055, 12, 32),
      edge,
      [0, 0, -1.68],
    );
    collar.rotation.x = Math.PI / 2;
    addPart(
      nacelle,
      "spacecraft-engine-nozzle",
      new THREE.CylinderGeometry(0.205, 0.24, 0.26, 28, 1, true),
      carbon,
      [0, 0, -1.73],
    ).rotation.x = Math.PI / 2;
    const core = addPart(
      nacelle,
      "spacecraft-engine-core",
      new THREE.CircleGeometry(0.17, 24),
      new THREE.MeshBasicMaterial({
        color: "#18435d",
        transparent: true,
        opacity: 0.08,
        toneMapped: false,
        side: THREE.DoubleSide,
      }),
      [0, 0, -1.88],
    );
    engineCores.push(core);
    addPart(
      nacelle,
      "spacecraft-engine-running-light",
      new THREE.SphereGeometry(0.045, 12, 8),
      amber,
      [0, 0.205, 1.24],
    );
  }

  const rearEntry = new THREE.Group();
  rearEntry.name = "spacecraft-rear-entry";
  rearEntry.position.set(0, -0.27, -1.42);
  ship.add(rearEntry);
  addPart(
    rearEntry,
    "spacecraft-rear-entry-frame",
    new THREE.BoxGeometry(0.68, 0.1, 0.58),
    edge,
  );
  addPart(
    rearEntry,
    "spacecraft-rear-entry-seal",
    new THREE.BoxGeometry(0.48, 0.045, 0.4),
    carbon,
    [0, -0.065, -0.02],
  );
  const rearDoor = addPart(
    rearEntry,
    "spacecraft-rear-entry-door",
    new THREE.BoxGeometry(0.42, 0.05, 0.32),
    hull,
    [0, -0.095, -0.03],
  );
  const boardingRamp = new THREE.Group();
  boardingRamp.name = "spacecraft-boarding-ramp";
  boardingRamp.position.set(0, -0.38, -1.52);
  ship.add(boardingRamp);
  const ramp = addPart(
    boardingRamp,
    "spacecraft-ramp-plate",
    new THREE.BoxGeometry(0.55, 0.075, 1.18),
    hullShadow,
    [0, -0.03, -0.58],
  );
  ramp.rotation.x = -0.55;
  for (const x of [-0.2, 0.2])
    addPart(
      boardingRamp,
      "spacecraft-ramp-grip-rail",
      new THREE.BoxGeometry(0.035, 0.035, 1.06),
      edge,
      [x, 0.005, -0.58],
    );
  for (let z = -0.12; z >= -1.02; z -= 0.18)
    addPart(
      boardingRamp,
      "spacecraft-ramp-tread",
      new THREE.BoxGeometry(0.43, 0.018, 0.022),
      carbon,
      [0, 0.014, z],
    );

  for (const [side, x, z] of [
    ["left", -1.18, 0.84],
    ["right", 1.18, 0.84],
    ["rear", 0, -1.72],
  ]) {
    const leg = new THREE.Group();
    leg.name = `spacecraft-landing-leg-${side}`;
    leg.position.set(x, -0.28, z);
    ship.add(leg);
    addPart(
      leg,
      "spacecraft-landing-strut",
      new THREE.CylinderGeometry(0.045, 0.065, 0.75, 14),
      edge,
      [0, -0.35, 0],
    );
    addPart(
      leg,
      "spacecraft-landing-hydraulic",
      new THREE.CylinderGeometry(0.022, 0.028, 0.49, 10),
      carbon,
      [0.09, -0.35, 0.03],
    );
    addPart(
      leg,
      "spacecraft-landing-foot",
      new THREE.CylinderGeometry(0.18, 0.2, 0.085, 20),
      hullShadow,
      [0, -0.75, 0],
    );
    landingGear.push(leg);
  }

  const engineFlame = new THREE.Group();
  engineFlame.name = "spacecraft-engine-flame";
  engineFlame.position.set(0, -0.015, -2.12);
  engineFlame.visible = false;
  const outerFlame = addPart(
      engineFlame,
      "comet-fire-tail",
      makeFlameGeometry(5.1, 0.48, 0.6),
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.84,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    ),
    innerFlame = addPart(
      engineFlame,
      "comet-fire-core",
      makeFlameGeometry(3.5, 0.23, 2.1),
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    );
  innerFlame.position.z = -0.04;
  ship.add(engineFlame);
  const nozzleIgniter = addPart(
    ship,
    "spacecraft-nozzle-igniter",
    new THREE.CircleGeometry(0.24, 24),
    new THREE.MeshBasicMaterial({
      color: "#b9f2ff",
      transparent: true,
      opacity: 0,
      toneMapped: false,
      side: THREE.DoubleSide,
    }),
    [0, 0, -2.04],
  );

  ship.userData.setEnginePower = (value) => {
    const power = THREE.MathUtils.clamp(Number(value) || 0, 0, 1);
    ship.userData.enginePower = power;
    engineFlame.visible = power > 0.025;
    engineFlame.scale.set(
      0.82 + power * 0.18,
      0.82 + power * 0.18,
      0.42 + power * 0.78,
    );
    engineFlame.rotation.x = Math.sin(power * 5.7) * 0.025;
    engineFlame.rotation.y = Math.cos(power * 6.3) * 0.025;
    outerFlame.material.opacity = 0.65 + power * 0.28;
    innerFlame.material.opacity = 0.78 + power * 0.2;
    nozzleIgniter.material.opacity = power * 0.82;
    nozzleIgniter.scale.setScalar(0.6 + power * 0.4);
    rearDoor.rotation.x = -0.12 * (1 - power);
    boardingRamp.rotation.x = 0.38 * (1 - power);
    boardingRamp.visible = power < 0.96;
    landingGear.forEach((leg) => {
      leg.visible = power < 0.985;
      leg.position.y = -0.28 + power * 0.25;
      leg.scale.y = 1 - power * 0.72;
    });
    for (const core of engineCores)
      core.material.opacity = 0.08 + power * 0.86;
  };
  ship.userData.setEnginePower(0);
  return ship;
}
