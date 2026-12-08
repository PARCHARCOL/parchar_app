import * as THREE from "three";

export function createTravelShip() {
  const group = new THREE.Group();
  group.name = "parchar-capsule-ship";
  const shell = new THREE.MeshStandardMaterial({
      color: "#dff7f7",
      metalness: 0.58,
      roughness: 0.27,
    }),
    wing = new THREE.MeshStandardMaterial({
      color: "#682fa0",
      metalness: 0.42,
      roughness: 0.3,
    }),
    trim = new THREE.MeshStandardMaterial({
      color: "#ffcf68",
      metalness: 0.7,
      roughness: 0.22,
    }),
    glass = new THREE.MeshPhysicalMaterial({
      color: "#43d8dc",
      metalness: 0.32,
      roughness: 0.12,
      transparent: true,
      opacity: 0.78,
      clearcoat: 0.85,
      clearcoatRoughness: 0.12,
    }),
    engine = new THREE.MeshBasicMaterial({
      color: "#8ffcff",
      transparent: true,
      opacity: 0.88,
    }),
    engineLights = [];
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
  function beam(name, from, to, radius, material) {
    const a = new THREE.Vector3(...from),
      b = new THREE.Vector3(...to),
      direction = b.clone().sub(a),
      mesh = new THREE.Mesh(
        new THREE.CylinderGeometry(radius * 0.72, radius, direction.length(), 8),
        material,
      );
    mesh.name = name;
    mesh.position.copy(a).add(b).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      direction.normalize(),
    );
    group.add(mesh);
    return mesh;
  }

  const fuselage = add(
    "fuselage",
    new THREE.CapsuleGeometry(0.47, 1.05, 4, 12),
    shell,
    [0, 0.82, 0],
  );
  fuselage.rotation.x = Math.PI / 2;
  const nose = add(
    "nose",
    new THREE.ConeGeometry(0.45, 0.72, 12),
    shell,
    [0, 0.82, 1.18],
  );
  nose.rotation.x = Math.PI / 2;
  add(
    "canopy-rim",
    new THREE.SphereGeometry(1, 16, 10),
    trim,
    [0, 1.08, 0.22],
    [0.4, 0.24, 0.55],
  );
  add(
    "panoramic-canopy",
    new THREE.SphereGeometry(1, 18, 12),
    glass,
    [0, 1.1, 0.24],
    [0.34, 0.22, 0.5],
  );
  add(
    "hull-stripe",
    new THREE.BoxGeometry(0.09, 0.06, 1.58),
    trim,
    [0, 0.83, -0.03],
  );
  for (const side of [-1, 1]) {
    const panel = add(
      side < 0 ? "left-wing" : "right-wing",
      new THREE.BoxGeometry(1.18, 0.12, 0.98),
      wing,
      [side * 0.98, 0.56, -0.16],
    );
    panel.rotation.y = side * -0.16;
    add(
      side < 0 ? "left-wing-tip" : "right-wing-tip",
      new THREE.BoxGeometry(0.12, 0.4, 0.42),
      trim,
      [side * 1.5, 0.76, -0.18],
    ).rotation.z = side * 0.14;
    beam(
      side < 0 ? "left-landing-strut" : "right-landing-strut",
      [side * 0.37, 0.42, -0.14],
      [side * 0.54, 0.08, 0.05],
      0.055,
      trim,
    );
    add(
      side < 0 ? "left-landing-pad" : "right-landing-pad",
      new THREE.SphereGeometry(0.13, 8, 6),
      wing,
      [side * 0.54, 0.055, 0.05],
      [1.35, 0.28, 1.8],
    );
    const nozzle = add(
      side < 0 ? "left-engine-nozzle" : "right-engine-nozzle",
      new THREE.CylinderGeometry(0.22, 0.29, 0.42, 10),
      wing,
      [side * 0.29, 0.45, -1.08],
    );
    nozzle.rotation.x = Math.PI / 2;
    engineLights.push(
      add(
        side < 0 ? "left-engine-light" : "right-engine-light",
        new THREE.SphereGeometry(0.17, 10, 8),
        engine,
        [side * 0.29, 0.45, -1.35],
        [1, 1, 1.35],
      ),
    );
  }
  beam("nose-landing-strut", [0, 0.43, 0.82], [0, 0.08, 0.93], 0.05, trim);
  add(
    "nose-landing-pad",
    new THREE.SphereGeometry(0.12, 8, 6),
    wing,
    [0, 0.055, 0.93],
    [1.6, 0.28, 1.8],
  );
  add(
    "navigation-light",
    new THREE.SphereGeometry(0.09, 8, 6),
    engine,
    [0, 0.84, 1.54],
  );
  group.userData.setEnginePower = (value) => {
    const power = THREE.MathUtils.clamp(Number(value) || 0, 0, 1);
    engineLights.forEach((light) => {
      light.scale.set(1, 1, 1.35 + power * 1.6);
      light.material.opacity = 0.55 + power * 0.4;
    });
  };
  return group;
}
