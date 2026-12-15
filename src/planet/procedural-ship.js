/* Copyright (c) JOSIDIA. Parchar source attribution. */
import * as THREE from "three";

const HULL_PROFILE = [
  [-6.4, -0.02, 0.12, 0.18],
  [-5.8, 0.02, 0.46, 0.42],
  [-4.7, 0.04, 0.82, 0.62],
  [-3.1, 0.04, 1.08, 0.76],
  [-1.1, 0.02, 1.23, 0.82],
  [1.1, 0.0, 1.3, 0.84],
  [3.0, -0.03, 1.12, 0.76],
  [4.8, -0.08, 0.88, 0.64],
  [6.0, -0.1, 0.65, 0.52],
  [6.4, -0.1, 0.48, 0.4],
];

export function createStudioEnvironment() {
  const width = 256,
    height = 128,
    pixels = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const horizon = Math.exp(-Math.pow((y / height - 0.52) / 0.25, 2));
    for (let x = 0; x < width; x++) {
      const u = x / width,
        band = Math.max(
          Math.exp(-Math.pow((u - 0.22) / 0.055, 2)),
          Math.exp(-Math.pow((u - 0.76) / 0.065, 2)),
        ),
        light = Math.min(1, horizon * 0.35 + band * 0.68),
        offset = (y * width + x) * 4;
      pixels[offset] = 46 + light * 205;
      pixels[offset + 1] = 45 + light * 198;
      pixels[offset + 2] = 43 + light * 186;
      pixels[offset + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(pixels, width, height, THREE.RGBAFormat);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function createMaterial(envMap, color, options = {}) {
  return new THREE.MeshPhysicalMaterial({
    color,
    metalness: options.metalness ?? 0.58,
    roughness: options.roughness ?? 0.34,
    clearcoat: options.clearcoat ?? 0.32,
    clearcoatRoughness: options.clearcoatRoughness ?? 0.24,
    envMap,
    envMapIntensity: options.envMapIntensity ?? 0.9,
    side: THREE.DoubleSide,
  });
}

function addMesh(parent, name, geometry, material, position, { shadow = true } = {}) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  if (position) mesh.position.set(...position);
  mesh.castShadow = shadow;
  mesh.receiveShadow = shadow;
  parent.add(mesh);
  return mesh;
}

function createHullGeometry() {
  const radialSegments = 64,
    longitudinalSegments = 112,
    vertices = [],
    indices = [];
  for (let ring = 0; ring <= longitudinalSegments; ring++) {
    const x = THREE.MathUtils.lerp(
        HULL_PROFILE[0][0],
        HULL_PROFILE[HULL_PROFILE.length - 1][0],
        ring / longitudinalSegments,
      ),
      { center: centerY, width: halfWidth, height: halfHeight } = sampleHullAt(x);
    for (let i = 0; i < radialSegments; i++) {
      const angle = (i / radialSegments) * Math.PI * 2;
      vertices.push(
        x,
        centerY + Math.cos(angle) * halfHeight,
        Math.sin(angle) * halfWidth,
      );
    }
  }
  for (let ring = 0; ring < longitudinalSegments; ring++) {
    for (let i = 0; i < radialSegments; i++) {
      const next = (i + 1) % radialSegments,
        a = ring * radialSegments + i,
        b = ring * radialSegments + next,
        c = (ring + 1) * radialSegments + next,
        d = (ring + 1) * radialSegments + i;
      indices.push(a, c, d, a, b, c);
    }
  }
  const frontCap = vertices.length / 3,
    front = HULL_PROFILE[0],
    rearCap = frontCap + 1,
    rear = HULL_PROFILE[HULL_PROFILE.length - 1];
  vertices.push(front[0], front[1], 0, rear[0], rear[1], 0);
  for (let i = 0; i < radialSegments; i++) {
    const next = (i + 1) % radialSegments,
      rearRing = longitudinalSegments * radialSegments;
    indices.push(frontCap, next, i, rearCap, rearRing + i, rearRing + next);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function planformShape(points) {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) shape.lineTo(points[i][0], points[i][1]);
  shape.closePath();
  return shape;
}

function addPlanform(parent, name, points, material, y, thickness, bevel = 0.06) {
  const geometry = new THREE.ExtrudeGeometry(planformShape(points), {
    depth: thickness,
    bevelEnabled: true,
    bevelSegments: 3,
    bevelSize: bevel,
    bevelThickness: bevel * 0.7,
    curveSegments: 8,
  });
  geometry.rotateX(Math.PI / 2);
  geometry.translate(0, y + thickness / 2, 0);
  return addMesh(parent, name, geometry, material, null);
}

function addFin(parent, name, points, z, material) {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) shape.lineTo(points[i][0], points[i][1]);
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 0.16,
    bevelEnabled: true,
    bevelSegments: 3,
    bevelSize: 0.07,
    bevelThickness: 0.07,
  });
  geometry.translate(0, 0, z - 0.08);
  return addMesh(parent, name, geometry, material, null);
}

function addLine(parent, name, points, material, radius = 0.018, segments = 28) {
  const curve = new THREE.CatmullRomCurve3(
    points.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
  );
  return addMesh(
    parent,
    name,
    new THREE.TubeGeometry(curve, Math.max(segments, points.length * 8), radius, 6, false),
    material,
    null,
    { shadow: false },
  );
}

function sampleHullAt(x) {
  let segment = HULL_PROFILE.findIndex(
    (entry, index) => index < HULL_PROFILE.length - 1 && x >= entry[0] && x <= HULL_PROFILE[index + 1][0],
  );
  if (segment < 0) segment = x < HULL_PROFILE[0][0] ? 0 : HULL_PROFILE.length - 2;
  const a = HULL_PROFILE[segment],
    b = HULL_PROFILE[segment + 1],
    before = HULL_PROFILE[Math.max(0, segment - 1)],
    after = HULL_PROFILE[Math.min(HULL_PROFILE.length - 1, segment + 2)],
    t = THREE.MathUtils.clamp((x - a[0]) / (b[0] - a[0]), 0, 1),
    interpolate = (index) => {
      const t2 = t * t,
        t3 = t2 * t;
      return 0.5 * (
        2 * a[index] +
        (-before[index] + b[index]) * t +
        (2 * before[index] - 5 * a[index] + 4 * b[index] - after[index]) * t2 +
        (-before[index] + 3 * a[index] - 3 * b[index] + after[index]) * t3
      );
    };
  return {
    center: interpolate(1),
    width: Math.max(0.025, interpolate(2)),
    height: Math.max(0.025, interpolate(3)),
  };
}

function hullTopAt(x, z) {
  const { center, width, height } = sampleHullAt(x);
  return center + height * Math.sqrt(Math.max(0.08, 1 - Math.pow(z / width, 2)));
}

function createTopPanel(points) {
  const center = points.reduce(
      (sum, [x, z]) => [sum[0] + x / points.length, sum[1] + z / points.length],
      [0, 0],
    ),
    vertices = [],
    indices = [];
  vertices.push(center[0], hullTopAt(center[0], center[1]) + 0.05, center[1]);
  for (const [x, z] of points) vertices.push(x, hullTopAt(x, z) + 0.05, z);
  for (let i = 0; i < points.length; i++)
    indices.push(0, i + 1, ((i + 1) % points.length) + 1);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function hullSideAt(x, y) {
  const { center, width, height } = sampleHullAt(x),
    ratio = THREE.MathUtils.clamp((y - center) / height, -0.96, 0.96);
  return width * Math.sqrt(1 - ratio * ratio);
}

function addSidePlate(parent, name, points, side, material, trim) {
  const center = points.reduce(
      (sum, [x, y]) => [sum[0] + x / points.length, sum[1] + y / points.length],
      [0, 0],
    ),
    point3 = ([x, y]) => [x, y, side * (hullSideAt(x, y) + 0.025)],
    vertices = [center[0], center[1], side * (hullSideAt(center[0], center[1]) + 0.025)],
    indices = [];
  for (const point of points) vertices.push(...point3(point));
  for (let i = 0; i < points.length; i++)
    indices.push(0, i + 1, ((i + 1) % points.length) + 1);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  addMesh(parent, name, geometry, material, null, { shadow: false });
  addLine(parent, `${name}-border`, [...points, points[0]].map(point3), trim, 0.026, 36);
}

function addHullLines(parent, material) {
  for (const side of [-1, 1]) {
    const longLine = [-4.6, -3.5, -2, 0, 2, 3.8, 5.7].map((x) => {
      const z = side * Math.min(0.8, HULL_PROFILE.find((row) => Math.abs(row[0] - x) < 0.1)?.[2] ?? 0.85);
      return [x, hullTopAt(x, z) + 0.025, z];
    });
    addLine(parent, `hull-longitudinal-seam-${side}`, longLine, material, 0.027, 56);
  }
  for (const x of [-3.6, -1.6, 0.8, 2.8, 4.5]) {
    const width = sampleHullAt(x).width;
    addLine(
      parent,
      `hull-transverse-joint-${String(x).replace("-", "m")}`,
      [-0.72, -0.35, 0, 0.35, 0.72].map((ratio) => {
        const z = width * ratio;
        return [x, hullTopAt(x, z) + 0.026, z];
      }),
      material,
      0.023,
      32,
    );
  }
}

function addWingDetails(parent, side, lineMaterial, panelMaterial, trimMaterial) {
  const mirror = (coords, y = 0.315) => coords.map(([x, z]) => [x, y, side * z]);
  const paths = [
    [[-2.2, 1.52], [-0.4, 1.78], [1.25, 3.55], [2.5, 4.25]],
    [[0.45, 1.55], [1.55, 2.35], [2.25, 3.75]],
    [[1.2, 1.56], [2.25, 2.35], [2.96, 3.15]],
    [[-0.7, 2.05], [-0.2, 2.4], [0.2, 2.76]],
  ];
  paths.forEach((path, index) =>
    addLine(parent, `wing-panel-seam-${side}-${index}`, mirror(path), lineMaterial, 0.025, 32),
  );
  const accessPanel = planformShape([
    [0.65, side * 2.58],
    [1.42, side * 2.58],
    [1.82, side * 3.12],
    [0.98, side * 3.18],
  ]);
  const panel = new THREE.ShapeGeometry(accessPanel, 4);
  panel.rotateX(Math.PI / 2);
  panel.translate(0, 0.32, 0);
  addMesh(parent, `wing-access-panel-${side}`, panel, panelMaterial, null, { shadow: false });
  addLine(
    parent,
    `wing-access-panel-rim-${side}`,
    mirror([[0.65, 2.58], [1.42, 2.58], [1.82, 3.12], [0.98, 3.18], [0.65, 2.58]], 0.35),
    trimMaterial,
    0.024,
    28,
  );
  for (let i = 0; i < 3; i++) {
    const z = side * (2.82 + i * 0.17),
      vent = addMesh(
        parent,
        `wing-vent-${side}-${i}`,
        new THREE.BoxGeometry(0.52, 0.035, 0.045),
        lineMaterial,
        [1.11, 0.36, z],
        { shadow: false },
      );
    vent.rotation.y = side * -0.22;
  }
}

function addEngine(parent, envMap, side, lateral, scale, label) {
  const engine = new THREE.Group();
  engine.name = `engine-pod-${label}`;
  engine.position.set(4.15, lateral > 2 ? 0.18 : 0.52, side * lateral);
  parent.add(engine);
  const shell = createMaterial(envMap, lateral > 2 ? "#c98a50" : "#cf8846", {
      metalness: 0.72,
      roughness: 0.3,
      clearcoat: 0.42,
    }),
    graphite = createMaterial(envMap, "#313b42", { metalness: 0.78, roughness: 0.28 }),
    inner = new THREE.MeshStandardMaterial({
      color: "#0c141a",
      metalness: 0.46,
      roughness: 0.32,
      emissive: "#e95e22",
      emissiveIntensity: 0.13,
      envMap,
      envMapIntensity: 0.8,
    }),
    radius = (lateral > 2 ? 0.37 : 0.51) * scale,
    length = (lateral > 2 ? 1.85 : 2.25) * scale,
    body = addMesh(
      engine,
      `nacelle-shell-${label}`,
      new THREE.CylinderGeometry(radius * 0.86, radius, length, 40, 1),
      shell,
      [0, 0, 0],
    );
  body.rotation.z = -Math.PI / 2;
  const rearX = length * 0.52;
  const collar = addMesh(
    engine,
    `nacelle-exhaust-collar-${label}`,
    new THREE.CylinderGeometry(radius * 0.96, radius * 1.08, 0.19 * scale, 40, 1),
    graphite,
    [rearX + 0.08 * scale, 0, 0],
  );
  collar.rotation.z = -Math.PI / 2;
  const throat = addMesh(
    engine,
    `nacelle-nozzle-${label}`,
    new THREE.CylinderGeometry(radius * 0.76, radius * 0.88, 0.16 * scale, 36, 1),
    inner,
    [rearX + 0.21 * scale, 0, 0],
  );
  throat.rotation.z = -Math.PI / 2;
  const ribMaterial = createMaterial(envMap, "#69747a", {
    metalness: 0.76,
    roughness: 0.38,
  });
  for (let i = 0; i < 10; i++) {
    const angle = (i / 10) * Math.PI * 2,
      rib = addMesh(
        engine,
        `nozzle-rib-${label}-${i}`,
        new THREE.BoxGeometry(0.19 * scale, 0.045 * scale, 0.055 * scale),
        ribMaterial,
        [rearX + 0.07 * scale, Math.sin(angle) * radius * 0.86, Math.cos(angle) * radius * 0.86],
        { shadow: false },
      );
    rib.rotation.x = angle;
  }
  const nozzleMarker = new THREE.Object3D();
  nozzleMarker.name = `Tobera trasera ${label}`;
  nozzleMarker.position.set(rearX + 0.28 * scale, 0, 0);
  engine.add(nozzleMarker);
}

function createCanopyProfile() {
  return [
    [-4.85, 0.54, 0.46, 0.12],
    [-4.38, 0.66, 0.72, 0.34],
    [-3.48, 0.77, 0.86, 0.52],
    [-2.48, 0.79, 0.84, 0.5],
    [-1.65, 0.69, 0.68, 0.3],
    [-1.22, 0.56, 0.38, 0.1],
  ];
}

function sampleCanopy(profile, x, t) {
  let index = profile.findIndex((row, i) => i < profile.length - 1 && x >= row[0] && x <= profile[i + 1][0]);
  if (index < 0) index = x < profile[0][0] ? 0 : profile.length - 2;
  const a = profile[index],
    b = profile[index + 1],
    mix = THREE.MathUtils.clamp((x - a[0]) / (b[0] - a[0]), 0, 1),
    base = THREE.MathUtils.lerp(a[1], b[1], mix),
    width = THREE.MathUtils.lerp(a[2], b[2], mix),
    dome = THREE.MathUtils.lerp(a[3], b[3], mix);
  return [x, base + dome * Math.sqrt(Math.max(0, 1 - t * t)), width * t];
}

function createCanopyGeometry(profile, tStart, tEnd) {
  const vertices = [],
    indices = [],
    columns = 32,
    rows = 18;
  for (let i = 0; i <= columns; i++) {
    const x = THREE.MathUtils.lerp(profile[0][0], profile[profile.length - 1][0], i / columns);
    for (let j = 0; j <= rows; j++) {
      const t = THREE.MathUtils.lerp(tStart, tEnd, j / rows);
      vertices.push(...sampleCanopy(profile, x, t));
    }
  }
  for (let i = 0; i < columns; i++) {
    for (let j = 0; j < rows; j++) {
      const a = i * (rows + 1) + j,
        b = a + rows + 1;
      indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function addCanopy(parent, envMap) {
  const profile = createCanopyProfile(),
    glass = new THREE.MeshPhysicalMaterial({
      color: "#39788b",
      emissive: "#17485a",
      emissiveIntensity: 0.22,
      metalness: 0.34,
      roughness: 0.13,
      clearcoat: 1,
      clearcoatRoughness: 0.045,
      envMap,
      envMapIntensity: 1.2,
      side: THREE.DoubleSide,
    }),
    shadowedGlass = new THREE.MeshPhysicalMaterial({
      color: "#274c59",
      metalness: 0.42,
      roughness: 0.17,
      clearcoat: 1,
      clearcoatRoughness: 0.05,
      envMap,
      envMapIntensity: 1.05,
      side: THREE.DoubleSide,
    }),
    gasket = createMaterial(envMap, "#242c31", { metalness: 0.56, roughness: 0.38 }),
    trim = createMaterial(envMap, "#c1c6c4", { metalness: 0.82, roughness: 0.24 });
  addMesh(parent, "cockpit-dark-gasket", createCanopyGeometry(profile, -1.07, 1.07), gasket, null);
  addMesh(parent, "cockpit-blue-glass", createCanopyGeometry(profile, -0.96, 0.96), glass, [0, 0.012, 0]);
  for (const t of [-0.955, 0.955]) {
    const points = profile.map((row) => sampleCanopy(profile, row[0], t));
    points.forEach((point) => (point[1] += 0.028));
    addLine(parent, `cockpit-side-frame-${t}`, points, trim, 0.045, 52);
  }
  for (const row of [profile[0], profile[profile.length - 1]]) {
    const points = Array.from({ length: 17 }, (_, i) => {
      const point = sampleCanopy(profile, row[0], -0.96 + (1.92 * i) / 16);
      point[1] += 0.03;
      return point;
    });
    addLine(parent, `cockpit-end-frame-${row[0]}`, points, trim, 0.042, 24);
  }
  for (const x of [-3.92, -2.93, -2.0]) {
    const points = Array.from({ length: 15 }, (_, i) => {
      const point = sampleCanopy(profile, x, -0.9 + (1.8 * i) / 14);
      point[1] += 0.03;
      return point;
    });
    addLine(parent, `cockpit-glass-divider-${x}`, points, gasket, 0.036, 20);
  }
  const centerStrip = profile.map(([x]) => {
    const point = sampleCanopy(profile, x, 0);
    point[1] += 0.028;
    return point;
  });
  addLine(parent, "cockpit-center-ridge", centerStrip, shadowedGlass, 0.04, 48);
  for (const side of [-1, 1]) {
    const sidePane = addMesh(
      parent,
      `cockpit-side-pane-${side}`,
      createCanopyGeometry(profile, side * 0.98, side * 0.52),
      glass,
      null,
      { shadow: false },
    );
    sidePane.material = sidePane.material.clone();
    sidePane.material.color.set("#345260");
  }
}

function addNoseViewport(parent, envMap) {
  const createFace = (w, h, material, name, x) => {
    const shape = new THREE.Shape();
    shape.moveTo(-w * 0.62, -h * 0.38);
    shape.lineTo(w * 0.62, -h * 0.38);
    shape.lineTo(w, h * 0.02);
    shape.lineTo(w * 0.54, h * 0.43);
    shape.lineTo(-w * 0.54, h * 0.43);
    shape.lineTo(-w, h * 0.02);
    shape.closePath();
    const geometry = new THREE.ShapeGeometry(shape, 8);
    geometry.rotateY(-Math.PI / 2);
    geometry.translate(x, 0.02, 0);
    addMesh(parent, name, geometry, material, null, { shadow: false });
  };
  createFace(
    0.42,
    0.46,
    createMaterial(envMap, "#353d42", { metalness: 0.72, roughness: 0.26 }),
    "nose-viewport-armored-rim",
    -5.9,
  );
  createFace(
    0.32,
    0.34,
    new THREE.MeshPhysicalMaterial({
      color: "#244b5a",
      metalness: 0.42,
      roughness: 0.12,
      clearcoat: 1,
      clearcoatRoughness: 0.035,
      envMap,
      envMapIntensity: 1.1,
      side: THREE.DoubleSide,
    }),
    "nose-viewport-glass",
    -5.94,
  );
}

function addLandingGear(parent, envMap) {
  const titanium = createMaterial(envMap, "#727b7e", { metalness: 0.8, roughness: 0.32 }),
    dark = createMaterial(envMap, "#293238", { metalness: 0.76, roughness: 0.38 }),
    feet = [];
  const addLeg = (name, x, z, length, tilt = 0) => {
    const gear = new THREE.Group();
    gear.name = `Pata ${name}`;
    gear.position.set(x, -0.52, z);
    gear.rotation.z = tilt;
    parent.add(gear);
    const strut = addMesh(
      gear,
      `landing-strut-${name}`,
      new THREE.CylinderGeometry(0.075, 0.095, length, 14, 1),
      titanium,
      [0, -length / 2, 0],
    );
    strut.rotation.z = -0.08;
    addMesh(
      gear,
      `landing-hydraulic-${name}`,
      new THREE.CylinderGeometry(0.032, 0.032, length * 0.58, 12, 1),
      dark,
      [0.12, -length * 0.38, 0],
    );
    addMesh(
      gear,
      `landing-foot-${name}`,
      new THREE.CylinderGeometry(0.21, 0.23, 0.12, 20, 1),
      dark,
      [0.05, -length - 0.02, 0],
    );
    feet.push(gear);
  };
  addLeg("delantera", -4.85, 0, 0.72, -0.06);
  addLeg("trasera-izquierda", 4.55, -0.88, 0.78, 0.09);
  addLeg("trasera-derecha", 4.55, 0.88, 0.78, 0.09);
  return feet;
}

export function createProceduralSpacecraft(envMap = createStudioEnvironment()) {
  const ship = new THREE.Group();
  ship.name = "pg0847-procedural-metal-spacecraft";
  const hull = createMaterial(envMap, "#d48b45", {
      metalness: 0.7,
      roughness: 0.31,
      clearcoat: 0.4,
      clearcoatRoughness: 0.2,
    }),
    paleArmor = createMaterial(envMap, "#d19354", {
      metalness: 0.72,
      roughness: 0.34,
      clearcoat: 0.35,
    }),
    lightOrange = createMaterial(envMap, "#e3a45d", {
      metalness: 0.68,
      roughness: 0.32,
      clearcoat: 0.38,
    }),
    seam = createMaterial(envMap, "#3b3028", { metalness: 0.45, roughness: 0.48 }),
    seamHighlight = createMaterial(envMap, "#edb66f", { metalness: 0.72, roughness: 0.32 }),
    graphite = createMaterial(envMap, "#384248", { metalness: 0.78, roughness: 0.28 });

  addMesh(ship, "pressure-hull", createHullGeometry(), hull, null);
  addMesh(
    ship,
    "lower-armored-keel",
    new THREE.CapsuleGeometry(0.38, 8.7, 6, 12),
    graphite,
    [0.55, -0.68, 0],
  ).rotation.z = Math.PI / 2;

  const wingRight = [
      [-2.5, 0.9], [-0.8, 1.16], [1.85, 4.72], [3.25, 4.34],
      [3.12, 3.68], [2.58, 2.66], [0.76, 1.3], [-0.88, 0.92],
    ],
    wingLeft = wingRight.map(([x, z]) => [x, -z]);
  addPlanform(ship, "starboard-swept-wing", wingRight, paleArmor, 0.16, 0.2, 0.08);
  addPlanform(ship, "port-swept-wing", wingLeft, paleArmor, 0.16, 0.2, 0.08);

  const rearWingRight = [
      [3.05, 1.15], [4.22, 1.38], [5.48, 3.72], [6.1, 3.48],
      [5.46, 2.22], [4.25, 1.2],
    ],
    rearWingLeft = rearWingRight.map(([x, z]) => [x, -z]);
  addPlanform(ship, "aft-stabilizer-right", rearWingRight, lightOrange, 0.38, 0.16, 0.06);
  addPlanform(ship, "aft-stabilizer-left", rearWingLeft, lightOrange, 0.38, 0.16, 0.06);

  for (const side of [-1, 1]) {
    addFin(
      ship,
      `vertical-tail-fin-${side}`,
      [[3.55, 0.26], [4.18, 1.32], [5.42, 1.66], [5.02, 0.36]],
      side * 2.18,
      hull,
    );
    addWingDetails(ship, side, seam, lightOrange, seamHighlight);
    addEngine(ship, envMap, side, 1.38, 1, `inner-${side}`);
    addEngine(ship, envMap, side, 3.38, 0.78, `outer-${side}`);
  }

  addHullLines(ship, seam);
  for (const side of [-1, 1]) {
    const spar = addLine(
      ship,
      `wing-leading-edge-${side}`,
      [[-2.32, 0.29, side * 1.02], [-0.78, 0.34, side * 1.38], [1.85, 0.34, side * 4.61]],
      seamHighlight,
      0.045,
      40,
    );
    spar.castShadow = true;
  }

  addCanopy(ship, envMap);
  addNoseViewport(ship, envMap);

  const centerline = addLine(
    ship,
    "dorsal-service-rail",
    [[-5.1, 0.3, 0], [-4.2, 0.58, 0], [-2.2, 0.79, 0], [0.8, 0.84, 0], [3.2, 0.72, 0]],
    paleArmor,
    0.07,
    40,
  );
  centerline.castShadow = false;

  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const x = -3.5 + i * 1.1,
        z = side * (0.76 + (i % 2) * 0.12),
        fastener = addMesh(
          ship,
          `hull-rivet-${side}-${i}`,
          new THREE.SphereGeometry(0.043, 12, 8),
          seamHighlight,
          [x, hullTopAt(x, z) + 0.055, z],
          { shadow: false },
        );
      fastener.scale.y = 0.5;
    }
    const shoulderPanel = addMesh(
      ship,
      `engine-shoulder-armor-${side}`,
      new THREE.CapsuleGeometry(0.22, 1.45, 4, 10),
      lightOrange,
      [3.22, 0.29, side * 1.28],
    );
    shoulderPanel.rotation.z = Math.PI / 2;
  }

  const landingGear = addLandingGear(ship, envMap);
  ship.userData.landingGear = landingGear;
  return ship;
}
