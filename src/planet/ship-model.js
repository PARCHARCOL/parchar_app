import * as THREE from "three";

export const SHIP_SURFACE_OFFSET = 2.42;

function createHullTextures() {
  const width = 512,
    height = 256,
    colorData = new Uint8Array(width * height * 4),
    roughData = new Uint8Array(width * height * 4);
  let seed = 19790417;
  const noise = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = (y * width + x) * 4,
        edgeX = Math.min(x % 128, 128 - (x % 128)),
        edgeY = Math.min(y % 64, 64 - (y % 64)),
        seam = edgeX < 1 || edgeY < 1,
        grain = (noise() - 0.5) * 5,
        latitudeShade = 0.94 + 0.06 * Math.sin((y / height) * Math.PI),
        panelShade = 0.98 + ((Math.floor(x / 128) + Math.floor(y / 64)) % 3) * 0.012;
      const shade = seam ? 0.975 : latitudeShade * panelShade;
      colorData[index] = Math.max(0, Math.min(255, 237 * shade + grain));
      colorData[index + 1] = Math.max(0, Math.min(255, 111 * shade + grain));
      colorData[index + 2] = Math.max(0, Math.min(255, 31 * shade + grain));
      colorData[index + 3] = 255;
      const rough = seam ? 145 : 126 + noise() * 40;
      roughData[index] = roughData[index + 1] = roughData[index + 2] = rough;
      roughData[index + 3] = 255;
    }
  }
  const paint = new THREE.DataTexture(colorData, width, height, THREE.RGBAFormat),
    roughness = new THREE.DataTexture(roughData, width, height, THREE.RGBAFormat);
  paint.colorSpace = THREE.SRGBColorSpace;
  for (const texture of [paint, roughness]) {
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.generateMipmaps = true;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.anisotropy = 4;
    texture.needsUpdate = true;
  }
  return { paint, roughness };
}

export function createTravelShip() {
  const ship = new THREE.Group();
  ship.name = "parchar-rocket-ship";

  const hullTextures = createHullTextures(),
    orange = new THREE.MeshPhysicalMaterial({
      color: "#ffffff",
      map: hullTextures.paint,
      roughnessMap: hullTextures.roughness,
      bumpMap: hullTextures.roughness,
      bumpScale: 0.012,
      metalness: 0.32,
      roughness: 0.38,
      clearcoat: 0.58,
      clearcoatRoughness: 0.23,
    }),
    orangeLight = new THREE.MeshPhysicalMaterial({
      color: "#f07822",
      metalness: 0.48,
      roughness: 0.3,
      clearcoat: 0.72,
    }),
    carbon = new THREE.MeshStandardMaterial({
      color: "#11191e",
      metalness: 0.86,
      roughness: 0.25,
    }),
    titanium = new THREE.MeshStandardMaterial({
      color: "#a8b3b8",
      metalness: 0.9,
      roughness: 0.22,
    }),
    glass = new THREE.MeshPhysicalMaterial({
      color: "#020a10",
      metalness: 0.48,
      roughness: 0.2,
      clearcoat: 1,
      clearcoatRoughness: 0.04,
    }),
    panelSeam = new THREE.MeshStandardMaterial({
      color: "#98451b",
      metalness: 0.28,
      roughness: 0.58,
    }),
    amber = new THREE.MeshBasicMaterial({
      color: "#ff9a28",
      toneMapped: false,
    }),
    cyan = new THREE.MeshPhysicalMaterial({
      color: "#71dfff",
      metalness: 0.25,
      roughness: 0.12,
      emissive: "#138fbd",
      emissiveIntensity: 0.55,
    }),
    exhaust = new THREE.MeshBasicMaterial({
      color: "#ff9c35",
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    }),
    exhaustCore = new THREE.MeshBasicMaterial({
      color: "#ecfbff",
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });

  function add(parent, name, geometry, material, position, scale = [1, 1, 1]) {
    const part = new THREE.Mesh(geometry, material);
    part.name = name;
    part.position.set(...position);
    part.scale.set(...scale);
    part.castShadow = true;
    part.receiveShadow = true;
    parent.add(part);
    return part;
  }

  function ring(parent, name, radius, thickness, material, position, rotation = [0, 0, 0]) {
    const part = add(
      parent,
      name,
      new THREE.TorusGeometry(radius, thickness, 12, 64),
      material,
      position,
    );
    part.rotation.set(...rotation);
    return part;
  }

  function cylinder(parent, name, radiusTop, radiusBottom, depth, material, position) {
    const part = add(
      parent,
      name,
      new THREE.CylinderGeometry(radiusTop, radiusBottom, depth, 24),
      material,
      position,
    );
    part.rotation.x = Math.PI / 2;
    return part;
  }

  add(
    ship,
    "capsule-pressure-shell",
    new THREE.SphereGeometry(1, 64, 48),
    orange,
    [0, 0, 0],
    [1.68, 1.68, 1.55],
  );

  ring(ship, "equatorial-carbon-seal", 1.66, 0.075, carbon, [0, 0, 0]);
  ring(ship, "equatorial-titanium-trim", 1.72, 0.025, titanium, [0, 0, 0]);
  ring(ship, "upper-hull-panel-seam", 1.39, 0.01, panelSeam, [0, 0, 0], [0.85, 0, 0]);
  ring(ship, "lower-hull-panel-seam", 1.39, 0.01, panelSeam, [0, 0, 0], [-0.85, 0, 0]);

  const cockpitX = 0,
    cockpitY = 0.12;
  add(
    ship,
    "cockpit-black-glass",
    new THREE.SphereGeometry(1, 48, 32),
    glass,
    [cockpitX, cockpitY, 1.42],
    [0.96, 0.96, 0.3],
  );
  ring(ship, "cockpit-outer-carbon-armor", 1.15, 0.13, carbon, [cockpitX, cockpitY, 1.43]);
  ring(ship, "cockpit-titanium-seal", 1.04, 0.045, titanium, [cockpitX, cockpitY, 1.5]);
  ring(ship, "cockpit-rim", 0.96, 0.04, carbon, [cockpitX, cockpitY, 1.53]);
  ring(ship, "cockpit-amber-light", 1.09, 0.018, amber, [cockpitX, cockpitY, 1.49]);
  add(
    ship,
    "cockpit-inner-console",
    new THREE.BoxGeometry(0.24, 0.018, 0.018),
    carbon,
    [cockpitX, cockpitY - 0.42, 1.66],
  );
  add(
    ship,
    "cockpit-console-status",
    new THREE.BoxGeometry(0.09, 0.008, 0.01),
    cyan,
    [cockpitX + 0.02, cockpitY - 0.42, 1.68],
  ).castShadow = false;
  for (let i = 0; i < 16; i++) {
    const angle = (i / 16) * Math.PI * 2,
      fastener = add(
        ship,
        `cockpit-fastener-${i + 1}`,
        new THREE.CylinderGeometry(0.022, 0.022, 0.018, 12),
        titanium,
        [cockpitX + Math.cos(angle) * 1.14, cockpitY + Math.sin(angle) * 1.14, 1.48],
      );
    fastener.rotation.x = Math.PI / 2;
  }

  for (const side of [-1, 1]) {
    add(
      ship,
      side < 0 ? "left-cockpit-cyan-lamp" : "right-cockpit-cyan-lamp",
      new THREE.SphereGeometry(0.055, 16, 12),
      cyan,
      [side * 0.32, cockpitY - 0.03, 1.67],
      [1.5, 0.55, 0.35],
    ).castShadow = false;
  }

  const sideArms = [];
  for (const side of [-1, 1]) {
    const arm = new THREE.Group(),
      normal = new THREE.Vector3(side * 0.97, side < 0 ? 0.32 : -0.2, 0.12).normalize();
    arm.name = side < 0 ? "left-deployable-arm" : "right-deployable-arm";
    arm.position.copy(normal.clone().multiplyScalar(1.55));
    arm.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    ship.add(arm);

    add(
      arm,
      side < 0 ? "left-arm-ceramic-shield" : "right-arm-ceramic-shield",
      new THREE.SphereGeometry(1, 28, 18),
      orangeLight,
      [side * 0.2, 0.15, -0.08],
      [0.38, 0.27, 0.18],
    );
    add(
      arm,
      side < 0 ? "left-side-pod-housing" : "right-side-pod-housing",
      new THREE.SphereGeometry(1, 32, 24),
      orangeLight,
      [side * 0.09, 0, 0.17],
      [0.34, 0.33, 0.29],
    );
    ring(
      arm,
      side < 0 ? "left-side-pod-rim" : "right-side-pod-rim",
      0.27,
      0.026,
      titanium,
      [side * 0.09, 0, 0.36],
    );
    add(
      arm,
      side < 0 ? "left-pod-service-inset" : "right-pod-service-inset",
      new THREE.BoxGeometry(0.09, 0.12, 0.018),
      carbon,
      [side * 0.27, -0.08, 0.12],
    );
    ring(
      arm,
      side < 0 ? "left-arm-hinge" : "right-arm-hinge",
      0.16,
      0.035,
      titanium,
      [side * -0.28, -0.08, 0.02],
      [Math.PI / 2, 0, 0],
    );
    const wingShape = new THREE.Shape();
    wingShape.moveTo(0, -0.18);
    wingShape.lineTo(side * 0.17, -0.37);
    wingShape.lineTo(side * 0.92, -0.24);
    wingShape.lineTo(side * 1.22, 0.02);
    wingShape.lineTo(side * 0.98, 0.29);
    wingShape.lineTo(side * 0.22, 0.39);
    wingShape.lineTo(0, 0.16);
    wingShape.closePath();
    const wing = add(
      arm,
      side < 0 ? "left-deployable-wing" : "right-deployable-wing",
      new THREE.ExtrudeGeometry(wingShape, {
        depth: 0.09,
        bevelEnabled: true,
        bevelSegments: 2,
        steps: 1,
        bevelSize: 0.035,
        bevelThickness: 0.025,
      }),
      orangeLight,
      [side * 0.24, -0.02, -0.17],
    );
    wing.rotation.y = side * -0.12;
    add(
      arm,
      side < 0 ? "left-wing-carbon-inlay" : "right-wing-carbon-inlay",
      new THREE.BoxGeometry(0.62, 0.035, 0.018),
      carbon,
      [side * 0.68, -0.01, -0.04],
    ).rotation.z = side * -0.14;
    sideArms.push({ group: arm, side, baseOrientation: arm.quaternion.clone() });
  }

  const pointOnHull = (longitude, latitude, lift = 1.008) =>
    new THREE.Vector3(
      1.68 * Math.cos(latitude) * Math.sin(longitude),
      1.68 * Math.sin(latitude),
      1.55 * Math.cos(latitude) * Math.cos(longitude),
    ).multiplyScalar(lift);
  for (const longitude of [-2.2, -1.45, 1.45, 2.2]) {
    const points = [];
    for (let i = 0; i <= 48; i++)
      points.push(pointOnHull(longitude, -1.2 + (i / 48) * 2.4));
    const seam = add(
      ship,
      "ceramic-shell-meridian",
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 48, 0.004, 4, false),
      panelSeam,
      [0, 0, 0],
    );
    seam.castShadow = false;
  }
  const rearEntry = cylinder(
    ship,
    "rear-entry-hatch",
    0.49,
    0.49,
    0.16,
    carbon,
    [0, 0, -1.48],
  );
  rearEntry.rotation.x = -Math.PI / 2;
  ring(ship, "rear-entry-frame", 0.52, 0.065, titanium, [0, 0, -1.58]);
  ring(ship, "rear-entry-amber-lock", 0.13, 0.028, amber, [0, 0, -1.625]);
  add(
    ship,
    "rear-entry-inner-door",
    new THREE.SphereGeometry(1, 24, 16),
    glass,
    [0, 0, -1.59],
    [0.38, 0.38, 0.055],
  );

  const engines = [];
  for (const [index, x] of [-0.42, 0, 0.42].entries()) {
    const center = index === 1,
      nozzle = cylinder(
        ship,
        center ? "main-engine-nozzle" : `side-engine-nozzle-${index}`,
        center ? 0.17 : 0.12,
        center ? 0.23 : 0.17,
        0.28,
        titanium,
        [x, 0, -1.55],
      ),
      flame = add(
        ship,
        center ? "main-engine-flame" : `side-engine-flame-${index}`,
        new THREE.ConeGeometry(center ? 0.21 : 0.14, 1, 16),
        exhaust.clone(),
        [x, 0, -1.9],
      ),
      core = add(
        ship,
        center ? "main-engine-core" : `side-engine-core-${index}`,
        new THREE.ConeGeometry(center ? 0.11 : 0.075, 1, 12),
        exhaustCore.clone(),
        [x, 0, -1.85],
      );
    nozzle.rotation.x = Math.PI / 2;
    flame.rotation.x = core.rotation.x = -Math.PI / 2;
    flame.visible = core.visible = false;
    engines.push({ nozzle, flame, core, center });
  }

  ship.userData.setEnginePower = (value) => {
    const power = THREE.MathUtils.clamp(Number(value) || 0, 0, 1),
      t = THREE.MathUtils.clamp((power - 0.12) / 0.55, 0, 1),
      deploy = t * t * (3 - 2 * t);
    sideArms.forEach(({ group, side, baseOrientation }) => {
      const deployRotation = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(0, side * deploy * 0.92, -side * deploy * 0.38),
      );
      group.quaternion.copy(baseOrientation).multiply(deployRotation);
      group.userData.deployment = deploy;
    });
    engines.forEach(({ nozzle, flame, core, center }) => {
      const length = (center ? 0.9 : 0.62) + power * (center ? 2 : 1.25);
      flame.visible = core.visible = power > 0.03;
      flame.scale.set(1, length, 1);
      core.scale.set(1, length * 0.68, 1);
      flame.position.set(nozzle.position.x, 0, nozzle.position.z - length * 0.48);
      core.position.set(nozzle.position.x, 0, nozzle.position.z - length * 0.38);
      flame.material.opacity = 0.35 + power * 0.58;
      core.material.opacity = 0.45 + power * 0.52;
    });
    ship.userData.enginePower = power;
    ship.userData.armDeployment = deploy;
  };
  ship.userData.setEnginePower(0);
  return ship;
}
