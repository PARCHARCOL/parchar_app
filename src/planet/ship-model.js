import * as THREE from "three";

export const SHIP_SURFACE_OFFSET = 2.42;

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
  const rings = 20,
    sides = 24,
    positions = [],
    colors = [],
    indices = [],
    palette = [
      new THREE.Color("#fff2bd"),
      new THREE.Color("#ffad35"),
      new THREE.Color("#ff5419"),
      new THREE.Color("#a91a08"),
    ];
  for (let ring = 0; ring <= rings; ring++) {
    const t = ring / rings,
      taper = Math.pow(1 - t, 0.84) * (0.92 + Math.sin(t * 14 + phase) * 0.14),
      centerX = Math.sin(t * 10 + phase) * t * radius * 0.11,
      centerY = Math.cos(t * 13 + phase) * t * radius * 0.085,
      colorPosition = t * (palette.length - 1),
      colorIndex = Math.min(palette.length - 2, Math.floor(colorPosition)),
      color = palette[colorIndex].clone().lerp(
        palette[colorIndex + 1],
        colorPosition - colorIndex,
      );
    for (let side = 0; side <= sides; side++) {
      const angle = (side / sides) * Math.PI * 2,
        ripple = 1 + 0.105 * Math.sin(angle * 3 + t * 12 + phase),
        r = radius * taper * ripple;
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

function makeSeam(parent, longitude, material) {
  const radius = 1.86,
    verticalRadius = 1.72,
    points = [];
  for (let i = 0; i <= 18; i++) {
    const phi = 0.42 + (i / 18) * 2.3;
    points.push(
      new THREE.Vector3(
        radius * Math.sin(phi) * Math.sin(longitude),
        verticalRadius * Math.cos(phi),
        radius * Math.sin(phi) * Math.cos(longitude),
      ),
    );
  }
  addPart(
    parent,
    "hull-panel-seam",
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 28, 0.018, 5, false),
    material,
  );
}

export function createTravelShip() {
  const ship = new THREE.Group();
  ship.name = "parchar-rocket-ship";

  const hull = new THREE.MeshPhysicalMaterial({
      color: "#e87512",
      metalness: 0.58,
      roughness: 0.3,
      clearcoat: 0.9,
      clearcoatRoughness: 0.2,
    }),
    hullLight = new THREE.MeshPhysicalMaterial({
      color: "#ff9a1f",
      metalness: 0.52,
      roughness: 0.26,
      clearcoat: 0.95,
    }),
    darkMetal = new THREE.MeshStandardMaterial({
      color: "#15191d",
      metalness: 0.86,
      roughness: 0.28,
    }),
    titanium = new THREE.MeshStandardMaterial({
      color: "#78838a",
      metalness: 0.86,
      roughness: 0.24,
    }),
    seam = new THREE.MeshStandardMaterial({
      color: "#71320f",
      metalness: 0.7,
      roughness: 0.46,
    }),
    glass = new THREE.MeshPhysicalMaterial({
      color: "#07151e",
      metalness: 0.45,
      roughness: 0.12,
      clearcoat: 1,
      emissive: "#08283b",
      emissiveIntensity: 0.48,
    }),
    cyanLight = new THREE.MeshBasicMaterial({
      color: "#53dfff",
      toneMapped: false,
    }),
    amberLight = new THREE.MeshBasicMaterial({
      color: "#ff7925",
      toneMapped: false,
    });

  const shell = addPart(
    ship,
    "spacecraft-outer-shell",
    new THREE.SphereGeometry(1.78, 40, 28),
    hull,
  );
  shell.scale.set(1.04, 0.96, 1.04);

  const equator = addPart(
    ship,
    "spacecraft-equator-ring",
    new THREE.TorusGeometry(1.79, 0.045, 12, 64),
    darkMetal,
    [0, 0.12, 0],
  );
  equator.rotation.x = Math.PI / 2;
  const equatorTrim = addPart(
    ship,
    "spacecraft-ring-trim",
    new THREE.TorusGeometry(1.81, 0.016, 8, 64),
    titanium,
    [0, 0.24, 0],
  );
  equatorTrim.rotation.x = Math.PI / 2;

  for (const [name, y] of [
    ["hull-panel-seam-upper", 0.76],
    ["hull-panel-seam-lower", -0.76],
  ]) {
    const panelSeam = addPart(
      ship,
      name,
      new THREE.TorusGeometry(1.68, 0.026, 8, 64),
      seam,
      [0, y, 0],
    );
    panelSeam.rotation.x = Math.PI / 2;
  }
  for (const longitude of [-2.42, -1.05, 1.05, 2.42])
    makeSeam(ship, longitude, seam);

  const hatchOuter = addPart(
    ship,
    "spacecraft-hatch-frame",
    new THREE.TorusGeometry(0.94, 0.145, 16, 56),
    darkMetal,
    [0, 0.02, 1.49],
  );
  const hatchTrim = addPart(
    ship,
    "spacecraft-hatch-trim",
    new THREE.TorusGeometry(0.81, 0.035, 10, 56),
    amberLight,
    [0, 0.02, 1.69],
  );
  const hatch = addPart(
    ship,
    "spacecraft-hatch-glass",
    new THREE.SphereGeometry(1.866, 40, 24, 0, Math.PI * 2, 0, 0.445),
    glass,
    [0, 0.02, 0],
  );
  hatch.rotation.x = Math.PI / 2;

  addPart(
    ship,
    "hatch-status-strip",
    new THREE.BoxGeometry(0.34, 0.028, 0.018),
    cyanLight,
    [0, -0.55, 1.83],
  );
  for (const x of [-0.22, 0.22])
    addPart(
      ship,
      "hatch-status-light",
      new THREE.SphereGeometry(0.025, 8, 6),
      amberLight,
      [x, -0.55, 1.833],
    );
  const hatchBolts = new THREE.SphereGeometry(0.045, 10, 8);
  for (let i = 0; i < 10; i++) {
    const angle = (i / 10) * Math.PI * 2,
      bolt = addPart(
        ship,
        "hatch-fastener",
        hatchBolts,
        titanium,
        [Math.cos(angle) * 0.96, 0.02 + Math.sin(angle) * 0.96, 1.62],
      );
    bolt.scale.set(1, 1, 0.6);
  }

  const nozzle = addPart(
    ship,
    "spacecraft-rear-nozzle",
    new THREE.CylinderGeometry(0.48, 0.56, 0.46, 28),
    darkMetal,
    [0, 0, -1.86],
  );
  nozzle.rotation.x = Math.PI / 2;
  const nozzleInner = addPart(
    ship,
    "spacecraft-nozzle-inner",
    new THREE.CylinderGeometry(0.35, 0.44, 0.16, 24),
    titanium,
    [0, 0, -2.04],
  );
  nozzleInner.rotation.x = Math.PI / 2;
  const nozzleLip = addPart(
    ship,
    "spacecraft-nozzle-lip",
    new THREE.TorusGeometry(0.48, 0.065, 10, 32),
    titanium,
    [0, 0, -2.08],
  );

  const wingPivots = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.name = side < 0 ? "spacecraft-arm-left" : "spacecraft-arm-right";
    pivot.position.set(side * 1.48, 0.12, -0.32);
    ship.add(pivot);
    const arm = addPart(
      pivot,
      "spacecraft-arm-strut",
      new THREE.CylinderGeometry(0.095, 0.13, 0.88, 16),
      titanium,
      [side * 0.43, 0, 0],
    );
    arm.rotation.z = -side * Math.PI / 2;
    const pod = addPart(
      pivot,
      "spacecraft-side-pod",
      new THREE.SphereGeometry(0.4, 24, 16),
      darkMetal,
      [side * 0.94, 0, 0],
    );
    pod.scale.set(1.12, 0.95, 0.98);
    const podRing = addPart(
      pivot,
      "spacecraft-side-pod-ring",
      new THREE.TorusGeometry(0.31, 0.075, 10, 32),
      titanium,
      [side * 0.95, 0, 0],
    );
    podRing.rotation.y = Math.PI / 2;
    const podLight = addPart(
      pivot,
      "spacecraft-side-light",
      new THREE.CircleGeometry(0.23, 24),
      amberLight,
      [side * 1.39, 0, 0],
    );
    podLight.rotation.y = side * Math.PI / 2;
    wingPivots.push({ pivot, side });
  }

  const engineFlame = new THREE.Group();
  engineFlame.name = "spacecraft-engine-flame";
  engineFlame.position.z = -2.1;
  engineFlame.visible = false;
  const outerFlame = addPart(
      engineFlame,
      "comet-fire-tail",
      makeFlameGeometry(4.8, 0.72, 0.6),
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
      makeFlameGeometry(3.35, 0.39, 2.1),
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    );
  innerFlame.position.z = -0.06;
  ship.add(engineFlame);

  ship.scale.setScalar(1);
  ship.userData.setEnginePower = (value) => {
    const power = THREE.MathUtils.clamp(Number(value) || 0, 0, 1);
    ship.userData.enginePower = power;
    engineFlame.visible = power > 0.025;
    engineFlame.scale.set(
      0.9 + power * 0.1,
      0.9 + power * 0.1,
      0.45 + power * 0.75,
    );
    engineFlame.rotation.x = Math.sin(power * 5.7) * 0.035;
    engineFlame.rotation.y = Math.cos(power * 6.3) * 0.03;
    outerFlame.material.opacity = 0.68 + power * 0.24;
    innerFlame.material.opacity = 0.72 + power * 0.25;
    for (const { pivot, side } of wingPivots)
      pivot.rotation.y = side * (0.025 + power * 0.23);
  };
  ship.userData.setEnginePower(0);
  return ship;
}
