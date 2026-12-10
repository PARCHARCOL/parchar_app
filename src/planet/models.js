import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { RADIUS } from "./spec";
import { random, unit } from "./layout";
import { createHorizonCuller } from "./visibility";
const Y = new THREE.Vector3(0, 1, 0);
const material = (color, extra = {}) => {
  const { roughness = 0.86, metalness = 0, ...shared } = extra;
  return metalness > 0 || roughness < 0.4
    ? new THREE.MeshStandardMaterial({ color, roughness, metalness, ...shared })
    : new THREE.MeshLambertMaterial({ color, ...shared });
};
function add(parent, geometry, mat, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(geometry, mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}
const rounded = (x, y, z, r = 0.06) => new RoundedBoxGeometry(x, y, z, 2, r);
const UNIFORM_PATCH_TEXTURE_URL = "/assets/parchar-uniform-patch.webp";
let uniformPatchTexture = null;

function getUniformPatchTexture() {
  if (uniformPatchTexture || typeof document === "undefined")
    return uniformPatchTexture;
  uniformPatchTexture = new THREE.TextureLoader().load(UNIFORM_PATCH_TEXTURE_URL);
  uniformPatchTexture.colorSpace = THREE.SRGBColorSpace;
  return uniformPatchTexture;
}

export function anchor(group, normal, height = 0) {
  group.position.copy(normal).multiplyScalar(RADIUS + height);
  group.quaternion.setFromUnitVectors(Y, normal);
  return group;
}

export function makeStage(scene, textures, layout, palette, style = {}) {
  const groundMaterial = material(palette.ground, {
    map: textures.grass,
    roughness: 1,
  });
  const planet = add(
    scene,
    new THREE.SphereGeometry(RADIUS, 96, 48),
    groundMaterial,
  );
  planet.castShadow = false;
  planet.name = "planeta";
  const stone = material("#d1c6b3", { map: textures.stone }),
    wood = material("#e1b883", { map: textures.wood }),
    wall = material("#f4ead5"),
    roof = material(style.roof || "#c97650", { roughness: 0.64 }),
    glass = material("#78a8a8", {
      roughness: 0.19,
      metalness: 0.3,
      emissive: "#ffd58c",
      emissiveIntensity: 0,
    }),
    dark = material("#594e58"),
    leaf = material("#477737"),
    leafLight = material("#689748"),
    leafDark = material("#38603d");
  const props = new THREE.Group();
  scene.add(props);
  const home = anchor(new THREE.Group(), layout.landmarks[0].normal);
  home.name = "casa";
  props.add(home);
  add(home, rounded(5.8, 0.22, 4.6), stone, 0, 0.1, 0);
  add(home, rounded(5.2, 2.65, 4), wall, 0, 1.45, 0);
  add(home, rounded(1.18, 2.1, 0.12), wood, -0.65, 1.18, 2.05);
  add(home, rounded(0.68, 1.3, 0.05, 0.03), glass, -0.65, 1.48, 2.13);
  add(
    home,
    new THREE.SphereGeometry(0.05, 8, 6),
    material("#e5bd54", { metalness: 0.7 }),
    -0.22,
    1.2,
    2.15,
  );
  for (const x of [1.2, -1.92]) {
    add(home, rounded(1.05, 1.22, 0.17), wood, x, 1.67, 2.06);
    add(home, rounded(0.87, 1.04, 0.08, 0.03), glass, x, 1.67, 2.17);
    add(home, rounded(0.04, 1.03, 0.03, 0.01), wall, x, 1.67, 2.23);
    add(home, rounded(0.88, 0.04, 0.03, 0.01), wall, x, 1.67, 2.23);
  }
  for (const side of [-1, 1]) {
    const panel = add(
      home,
      rounded(3.24, 0.14, 4.6, 0.04),
      roof,
      side * 1.47,
      3.45,
      0,
    );
    panel.rotation.z = side * -0.415;
  }
  for (const z of [-2.01, 2.01]) {
    const gable = new THREE.BufferGeometry();
    gable.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(
        [-2.6, 2.77, z, 2.6, 2.77, z, 0, 3.98, z],
        3,
      ),
    );
    gable.computeVertexNormals();
    add(home, gable, material("#f4ead5", { side: THREE.DoubleSide }));
  }
  for (let z = -2.25; z <= 2.3; z += 0.48) {
    for (const side of [-1, 1]) {
      const beam = add(
        home,
        rounded(3.24, 0.055, 0.055, 0.02),
        roof,
        side * 1.47,
        3.54,
        z,
      );
      beam.rotation.z = side * -0.415;
    }
  }
  add(home, rounded(1.65, 0.13, 1.15), stone, -0.65, 0.2, 2.45);
  add(home, rounded(1.8, 0.12, 0.5), stone, -0.65, 0.06, 3.1);
  for (const x of [-2.35, 2.35]) {
    add(
      home,
      new THREE.CylinderGeometry(0.38, 0.25, 0.55, 12),
      material("#af7051"),
      x,
      0.5,
      2.55,
    );
    add(home, new THREE.SphereGeometry(0.46, 10, 8), leaf, x, 0.9, 2.55);
  }
  const pond = anchor(new THREE.Group(), layout.landmarks[1].normal, 0.05);
  pond.scale.setScalar(layout.pondScale);
  props.add(pond);
  const rim = add(
    pond,
    new THREE.TorusGeometry(1.35, 0.16, 8, 40),
    stone,
    0,
    0.12,
    0,
  );
  rim.rotation.x = Math.PI / 2;
  const water = add(
    pond,
    new THREE.CircleGeometry(1.24, 48),
    material(style.water || "#49b8c7", { roughness: 0.18, metalness: 0.26 }),
    0,
    0.12,
    0,
  );
  water.rotation.x = -Math.PI / 2;
  water.castShadow = false;
  const ripples = [];
  for (const r of [0.36, 0.7, 1.02]) {
    const ring = add(
      pond,
      new THREE.RingGeometry(r, r + 0.022, 40),
      new THREE.MeshBasicMaterial({
        color: "#d0fffc",
        transparent: true,
        opacity: 0.35,
        side: THREE.DoubleSide,
      }),
      0,
      0.13,
      0,
    );
    ring.rotation.x = -Math.PI / 2;
    ring.castShadow = false;
    ripples.push(ring);
  }
  const garden = anchor(new THREE.Group(), layout.landmarks[3].normal);
  props.add(garden);
  for (const x of [-1, 1]) {
    add(garden, rounded(0.15, 0.8, 0.15), dark, x, 0.4, 0);
    add(garden, rounded(0.15, 0.8, 0.15), dark, x, 0.4, 0.7);
  }
  for (let z = -0.1; z < 0.95; z += 0.22)
    add(garden, rounded(2.7, 0.1, 0.16), wood, 0, 0.85, z);
  for (const y of [1.13, 1.42])
    add(garden, rounded(2.7, 0.18, 0.09), wood, 0, y, -0.1);
  const gazebo = anchor(new THREE.Group(), layout.landmarks[2].normal);
  props.add(gazebo);
  add(
    gazebo,
    new THREE.CylinderGeometry(2.7, 2.8, 0.22, 24),
    stone,
    0,
    0.11,
    0,
  );
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    add(
      gazebo,
      new THREE.CylinderGeometry(0.07, 0.09, 2.7, 8),
      wood,
      Math.sin(a) * 2.15,
      1.5,
      Math.cos(a) * 2.15,
    );
  }
  const cap = add(
    gazebo,
    new THREE.ConeGeometry(2.9, 1.45, 6),
    material("#547980", { metalness: 0.18 }),
    0,
    3.3,
    0,
  );
  cap.rotation.y = Math.PI / 6;

  // A real ribbon follows the sphere; it is not a flat decal or a road through empty space.
  const positions = [],
    uvs = [],
    indices = [],
    segments = 256;
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    for (const side of [-1, 1]) {
      const n = unit(side * 0.042, Math.cos(a), Math.sin(a));
      positions.push(...n.multiplyScalar(RADIUS + 0.032).toArray());
      uvs.push(side === -1 ? 0 : 1, i / 8);
    }
    if (i < segments) {
      const v = i * 2;
      indices.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
    }
  }
  const road = new THREE.BufferGeometry();
  road.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  road.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  road.setIndex(indices);
  road.computeVertexNormals();
  const roadMesh = add(
    scene,
    road,
    material("#ddccb1", { map: textures.stone, side: THREE.DoubleSide }),
  );
  roadMesh.castShadow = false;
  roadMesh.rotation.y = layout.rotation;
  const trunkGeo = new THREE.CylinderGeometry(0.12, 0.25, 2.8, 9),
    crownGeo = new THREE.SphereGeometry(1, 12, 8),
    v = crownGeo.attributes.position;
  for (let i = 0; i < v.count; i++) {
    const a = v.getX(i),
      b = v.getY(i),
      c = v.getZ(i),
      s = 1 + 0.07 * Math.sin(a * 13 + b * 9 + c * 11);
    v.setXYZ(i, a * s, b * s, c * s);
  }
  crownGeo.computeVertexNormals();
  const trunks = new THREE.InstancedMesh(trunkGeo, wood, layout.trees.length),
    crowns = new THREE.InstancedMesh(
      crownGeo,
      material("#ffffff"),
      layout.trees.length * 4,
    ),
    buds = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.27, 8, 6),
      leafLight,
      layout.trees.length * 5,
    );
  trunks.castShadow = crowns.castShadow = true;
  trunks.receiveShadow = crowns.receiveShadow = true;
  scene.add(trunks, crowns, buds);
  const temp = new THREE.Object3D(),
    root = new THREE.Object3D(),
    matrix = new THREE.Matrix4();
  layout.trees.forEach((t, i) => {
    anchor(root, t.normal);
    root.scale.setScalar(t.scale);
    root.updateMatrix();
    temp.position.set(0, 1.38, 0);
    temp.scale.set(1, 1, 1);
    temp.quaternion.identity();
    temp.updateMatrix();
    trunks.setMatrixAt(i, matrix.multiplyMatrices(root.matrix, temp.matrix));
    for (let j = 0; j < 4; j++) {
      const a = j * 2.4;
      temp.position.set(
        Math.sin(a) * 0.66,
        2.8 + (j % 2) * 0.5,
        Math.cos(a) * 0.66,
      );
      temp.scale.set(1.07, 0.95, 1.07);
      temp.updateMatrix();
      crowns.setMatrixAt(
        i * 4 + j,
        matrix.multiplyMatrices(root.matrix, temp.matrix),
      );
      crowns.setColorAt(
        i * 4 + j,
        new THREE.Color(
          (style.leaves || ["#619449", "#4f803d", "#729e4f", "#477449"])[
            (i + j) % 4
          ],
        ),
      );
    }
    for (let j = 0; j < 5; j++) {
      temp.position.set(
        Math.sin(j * 2.4) * 1.05,
        3.1 + Math.cos(j * 1.5) * 0.6,
        Math.cos(j * 2.4) * 1.05,
      );
      temp.scale.set(1, 1, 1);
      temp.updateMatrix();
      buds.setMatrixAt(
        i * 5 + j,
        matrix.multiplyMatrices(root.matrix, temp.matrix),
      );
    }
  });
  const rnd = random(layout.seed === 73 ? 55 : layout.seed ^ 55),
    tuftGeo = new THREE.BufferGeometry(),
    blade = [];
  for (let j = 0; j < 5; j++) {
    const a = j * 2.4,
      x = Math.cos(a) * 0.045,
      z = Math.sin(a) * 0.045;
    blade.push(
      x - 0.015,
      0,
      z,
      x + 0.015,
      0,
      z,
      x + 0.03,
      0.16 + j * 0.013,
      z - 0.035,
    );
  }
  tuftGeo.setAttribute("position", new THREE.Float32BufferAttribute(blade, 3));
  tuftGeo.computeVertexNormals();
  const grass = new THREE.InstancedMesh(
    tuftGeo,
    material("#76a354", { side: THREE.DoubleSide }),
    1300,
  );
  scene.add(grass);
  grass.receiveShadow = true;
  for (let i = 0; i < 1300; i++) {
    const n = unit(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5);
    anchor(temp, n, 0.015);
    temp.scale.setScalar(0.65 + rnd() * 0.7);
    temp.updateMatrix();
    grass.setMatrixAt(i, temp.matrix);
  }
  const stones = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(0.43, 1),
    material("#a4aaa0", { map: textures.stone }),
    style.rocks || 22,
  );
  scene.add(stones);
  for (let i = 0; i < (style.rocks || 22); i++) {
    const n = unit(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5);
    anchor(temp, n, -0.1);
    temp.scale.set(0.7 + rnd(), 0.5 + rnd() * 0.4, 0.6 + rnd());
    temp.updateMatrix();
    stones.setMatrixAt(i, temp.matrix);
  }
  stones.castShadow = true;
  const flowers = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.09, 6, 4),
      material("#efb7d8"),
      320,
    ),
    stems = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.012, 0.016, 0.32, 4),
      leafDark,
      64,
    );
  scene.add(flowers, stems);
  for (let i = 0; i < 64; i++) {
    const n = layout.landmarks[3].normal
      .clone()
      .add(
        new THREE.Vector3(
          (rnd() - 0.5) * 0.16,
          (rnd() - 0.5) * 0.05,
          (rnd() - 0.5) * 0.16,
        ),
      )
      .normalize();
    anchor(root, n, 0.015);
    root.scale.setScalar(0.7 + rnd() * 0.5);
    root.updateMatrix();
    temp.scale.set(1, 1, 1);
    temp.quaternion.identity();
    temp.position.set(0, 0.16, 0);
    temp.updateMatrix();
    stems.setMatrixAt(i, matrix.multiplyMatrices(root.matrix, temp.matrix));
    for (let j = 0; j < 5; j++) {
      temp.position.set(
        Math.sin(j * 1.256) * 0.07,
        0.33,
        Math.cos(j * 1.256) * 0.07,
      );
      temp.scale.set(0.65, 0.4, 1);
      temp.updateMatrix();
      flowers.setMatrixAt(
        i * 5 + j,
        matrix.multiplyMatrices(root.matrix, temp.matrix),
      );
      flowers.setColorAt(
        i * 5 + j,
        new THREE.Color(["#ffca72", "#efb6d4", "#d6b7ff"][i % 3]),
      );
    }
  }
  let dryness = 0;
  const dryColor = new THREE.Color("#a08b61"),
    baseGround = new THREE.Color(palette.ground);
  const plantedTrunks = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.05, 0.09, 0.7, 6),
      wood,
      24,
    ),
    plantedLeaves = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.3, 8, 6),
      leafLight,
      24,
    );
  scene.add(plantedTrunks, plantedLeaves);
  for (let i = 0; i < 24; i++) {
    const n = layout.landmarks[3].normal
      .clone()
      .add(
        new THREE.Vector3(
          Math.sin(i * 2.4) * 0.08,
          0,
          Math.cos(i * 2.4) * 0.08,
        ),
      )
      .normalize();
    anchor(root, n);
    root.updateMatrix();
    temp.quaternion.identity();
    temp.scale.setScalar(1);
    temp.position.set(0, 0.35, 0);
    temp.updateMatrix();
    plantedTrunks.setMatrixAt(
      i,
      matrix.multiplyMatrices(root.matrix, temp.matrix),
    );
    temp.position.set(0, 0.85, 0);
    temp.updateMatrix();
    plantedLeaves.setMatrixAt(
      i,
      matrix.multiplyMatrices(root.matrix, temp.matrix),
    );
  }
  plantedTrunks.count = plantedLeaves.count = 0;
  const cull = createHorizonCuller(
    [trunks, crowns, buds, grass, stones, flowers, stems],
    props,
    (value, out) => out.copy(value).lerp(dryColor, dryness * 0.85),
  );
  return {
    groundMaterial,
    windowMaterial: glass,
    planet,
    home,
    water,
    ripples,
    layout,
    cull,
    setEcology(health, trees = 0, ground) {
      if (ground) baseGround.set(ground);
      dryness = 1 - Math.max(0, Math.min(100, Number(health) || 0)) / 100;
      groundMaterial.color
        .copy(baseGround)
        .lerp(new THREE.Color("#9b7759"), dryness * 0.9);
      grass.material.color.set("#76a354").lerp(dryColor, dryness);
      leafLight.color.set("#689748").lerp(dryColor, dryness);
      leafDark.color.set("#38603d").lerp(dryColor, dryness);
      plantedTrunks.count = plantedLeaves.count = Math.min(
        24,
        Math.max(0, Math.floor(trees) || 0),
      );
      cull.invalidate();
    },
  };
}

export function makeExplorer({ suitColor = "#37d8f2" } = {}) {
  const group = new THREE.Group(),
    armor = new THREE.MeshPhysicalMaterial({
      color: "#e6ecef",
      metalness: 0.64,
      roughness: 0.3,
      clearcoat: 0.7,
      clearcoatRoughness: 0.22,
    }),
    armorLight = material("#f8fafb", { roughness: 0.26, metalness: 0.7 }),
    titanium = material("#89979e", { roughness: 0.27, metalness: 0.82 }),
    jointMaterial = material("#17242c", { roughness: 0.37, metalness: 0.72 }),
    flexible = material("#28363d", { roughness: 0.64, metalness: 0.38 }),
    accent = new THREE.MeshBasicMaterial({
      color: suitColor,
      toneMapped: false,
    }),
    face = new THREE.MeshPhysicalMaterial({
      color: "#17232a",
      roughness: 0.16,
      metalness: 0.48,
      clearcoat: 1,
    }),
    darkScreen = material("#07151b", { roughness: 0.2, metalness: 0.55 });
  group.name = "parchar-humanoid-robot";

  const pelvis = add(group, rounded(0.43, 0.3, 0.3, 0.08), titanium, 0, 0.91, 0);
  pelvis.name = "robot-pelvis";
  const torso = new THREE.Group();
  torso.name = "robot-torso";
  torso.position.set(0, 1.22, 0);
  group.add(torso);
  add(torso, rounded(0.53, 0.59, 0.32, 0.095), armor, 0, 0.06, 0);
  const chestPlate = add(
    torso,
    rounded(0.42, 0.32, 0.055, 0.06),
    armorLight,
    0,
    0.12,
    -0.17,
  );
  chestPlate.name = "robot-chest-plate";
  add(torso, rounded(0.23, 0.12, 0.025, 0.018), darkScreen, 0, 0.15, -0.208);
  const patchBacking = add(
    torso,
    new THREE.CircleGeometry(0.084, 48),
    material("#13213a", { roughness: 0.92 }),
    -0.18,
    0.25,
    -0.203,
  );
  patchBacking.name = "parchar-uniform-patch-backing";
  patchBacking.rotation.y = Math.PI;
  const patch = add(
    torso,
    new THREE.CircleGeometry(0.079, 64),
    new THREE.MeshStandardMaterial({
      color: "#ffffff",
      map: getUniformPatchTexture(),
      transparent: true,
      roughness: 0.9,
      metalness: 0.02,
      side: THREE.DoubleSide,
    }),
    -0.18,
    0.25,
    -0.207,
  );
  patch.name = "parchar-uniform-patch";
  patch.rotation.y = Math.PI;
  patch.userData.textureUrl = UNIFORM_PATCH_TEXTURE_URL;
  patch.renderOrder = 1;
  for (const x of [-0.065, 0.065])
    add(torso, rounded(0.045, 0.018, 0.012, 0.005), accent, x, 0.15, -0.225);
  for (const side of [-1, 1]) {
    add(torso, rounded(0.035, 0.24, 0.04, 0.012), titanium, side * 0.245, 0.02, -0.03);
    add(torso, new THREE.SphereGeometry(0.12, 16, 12), accent, side * 0.27, 0.13, 0.02).scale.set(0.36, 1, 0.42);
  }
  add(group, rounded(0.32, 0.26, 0.23, 0.055), flexible, 0, 0.99, 0);

  const neck = add(group, new THREE.CylinderGeometry(0.075, 0.095, 0.2, 16), titanium, 0, 1.62, 0);
  neck.name = "robot-neck-actuator";
  const head = new THREE.Group();
  head.name = "robot-head";
  head.position.set(0, 1.82, 0);
  group.add(head);
  const skull = add(head, new THREE.SphereGeometry(0.255, 28, 20), armor, 0, 0, 0);
  skull.scale.set(0.88, 1.08, 0.82);
  const facePanel = add(head, new THREE.SphereGeometry(0.19, 24, 16), face, 0, -0.005, -0.15);
  facePanel.scale.set(0.93, 0.74, 0.28);
  for (const side of [-1, 1]) {
    const eye = add(head, new THREE.SphereGeometry(0.035, 14, 10), accent, side * 0.07, 0.025, -0.205);
    eye.scale.set(0.7, 1.08, 0.42);
    const ear = add(head, new THREE.CylinderGeometry(0.072, 0.072, 0.045, 20), titanium, side * 0.226, 0, 0);
    ear.rotation.z = Math.PI / 2;
    add(head, new THREE.CylinderGeometry(0.038, 0.038, 0.05, 16), accent, side * 0.25, 0, 0).rotation.z = Math.PI / 2;
  }
  const headBrow = add(head, rounded(0.28, 0.035, 0.04, 0.014), armorLight, 0, 0.165, -0.085);
  headBrow.name = "robot-brow-armor";

  const arms = [],
    hands = [],
    legs = [];
  for (const side of [-1, 1]) {
    const shoulderX = side * 0.33,
      shoulder = new THREE.Group();
    shoulder.name = side < 0 ? "robot-arm-left" : "robot-arm-right";
    shoulder.position.set(shoulderX, 1.44, 0);
    group.add(shoulder);
    const shoulderJoint = add(shoulder, new THREE.SphereGeometry(0.12, 18, 14), jointMaterial, 0, 0, 0);
    shoulderJoint.scale.set(1.1, 1, 0.9);
    add(shoulder, new THREE.SphereGeometry(0.14, 20, 16), armor, 0, -0.05, -0.005).scale.set(0.85, 1, 0.88);
    add(shoulder, new THREE.CapsuleGeometry(0.088, 0.22, 5, 12), armorLight, 0, -0.22, 0);
    const elbow = new THREE.Group();
    elbow.name = side < 0 ? "robot-elbow-left" : "robot-elbow-right";
    elbow.position.y = -0.4;
    shoulder.add(elbow);
    shoulder.userData.elbow = elbow;
    add(elbow, new THREE.SphereGeometry(0.075, 16, 12), titanium);
    const forearm = add(elbow, new THREE.CapsuleGeometry(0.078, 0.22, 5, 12), armor, 0, -0.18, 0);
    forearm.rotation.z = side * -0.04;
    add(elbow, rounded(0.13, 0.14, 0.16, 0.035), jointMaterial, 0, -0.37, -0.005);
    add(elbow, rounded(0.045, 0.08, 0.026, 0.01), accent, side * 0.01, -0.2, -0.075);
    const hand = new THREE.Group();
    hand.name = side < 0 ? "robot-hand-left" : "robot-hand-right";
    hand.position.set(0, -0.45, -0.01);
    elbow.add(hand);
    add(hand, rounded(0.13, 0.13, 0.075, 0.035), titanium, 0, -0.015, 0);
    for (const finger of [-1, 0, 1])
      add(hand, new THREE.CapsuleGeometry(0.018, 0.058, 3, 7), armorLight, finger * 0.036, -0.095, -0.005);
    arms.push(shoulder);
    hands.push(hand);

    const leg = new THREE.Group();
    leg.name = side < 0 ? "robot-leg-left" : "robot-leg-right";
    leg.position.set(side * 0.145, 0.82, 0);
    group.add(leg);
    add(leg, new THREE.SphereGeometry(0.09, 16, 12), jointMaterial);
    add(leg, new THREE.CapsuleGeometry(0.095, 0.24, 5, 12), armor, 0, -0.2, 0);
    const knee = new THREE.Group();
    knee.name = side < 0 ? "robot-knee-left" : "robot-knee-right";
    knee.position.y = -0.36;
    leg.add(knee);
    add(knee, new THREE.SphereGeometry(0.09, 18, 14), titanium);
    add(knee, rounded(0.15, 0.14, 0.055, 0.025), armorLight, 0, 0, -0.04);
    add(knee, new THREE.CapsuleGeometry(0.075, 0.24, 5, 12), armorLight, 0, -0.18, 0.005);
    const ankle = new THREE.Group();
    ankle.name = side < 0 ? "robot-ankle-left" : "robot-ankle-right";
    ankle.position.y = -0.38;
    knee.add(ankle);
    add(ankle, new THREE.CylinderGeometry(0.05, 0.07, 0.12, 14), jointMaterial, 0, 0, 0);
    add(ankle, rounded(0.22, 0.13, 0.32, 0.045), armor, 0, -0.045, -0.065);
    add(ankle, rounded(0.17, 0.025, 0.035, 0.009), accent, 0, -0.11, -0.195);
    leg.userData.knee = knee;
    leg.userData.ankle = ankle;
    legs.push(leg);
  }
  return {
    group,
    arms,
    legs,
    toolAnchor: hands[1],
    fallbackChildren: group.children.slice(),
    animate: (time, speed) => {
      const stride = THREE.MathUtils.clamp((Number(speed) || 0) / 3.2, 0, 1),
        cadence = time * (2.4 + stride * 1.25) + Math.sin(time * 0.7) * 0.06,
        sway = Math.sin(cadence) * stride,
        weight = Math.cos(cadence * 2 - 0.3) * stride;
      torso.rotation.x = 0.022 * stride + sway * 0.012;
      torso.rotation.z = sway * 0.018;
      torso.position.x = weight * 0.012;
      torso.position.y = 1.22 + Math.max(0, Math.cos(cadence * 2)) * 0.012 * stride;
      head.rotation.y = -Math.sin(cadence * 0.5 + 0.25) * 0.025 * stride;
      head.rotation.z = -sway * 0.018;
      legs.forEach((leg, index) => {
        const step = cadence + index * Math.PI,
          lift = Math.max(0, Math.sin(step)),
          plant = Math.max(0, -Math.sin(step));
        leg.rotation.x = Math.sin(step) * 0.24 * stride;
        leg.userData.knee.rotation.x = -Math.pow(lift, 1.2) * 0.38 * stride;
        leg.userData.ankle.rotation.x = (plant * 0.08 - lift * 0.1) * stride;
      });
      arms.forEach((arm, index) => {
        const swing = Math.sin(cadence + index * Math.PI - 0.2);
        arm.rotation.x = -swing * 0.12 * stride;
        arm.rotation.z = (index === 0 ? -1 : 1) * 0.018 * stride;
        arm.userData.elbow.rotation.x = 0.06 + Math.max(0, swing) * 0.13 * stride;
      });
    },
  };
}

function titaniumMaterial() {
  return material("#a9b2b7", { roughness: 0.3, metalness: 0.72 });
}
export function makeCompanion() {
  const group = new THREE.Group(),
    fur = material("#c98558"),
    cream = material("#f4dcc0"),
    black = material("#282f38");
  const body = add(
    group,
    new THREE.SphereGeometry(0.29, 12, 10),
    fur,
    0,
    0.38,
    0,
  );
  body.scale.set(0.85, 1, 1.25);
  add(group, new THREE.SphereGeometry(0.23, 12, 10), fur, 0, 0.64, -0.22);
  const muzzle = add(
    group,
    new THREE.SphereGeometry(0.13, 10, 8),
    cream,
    0,
    0.57,
    -0.39,
  );
  muzzle.scale.set(1, 0.7, 0.8);
  add(group, new THREE.SphereGeometry(0.045, 8, 6), black, 0, 0.61, -0.48);
  for (const side of [-1, 1]) {
    const ear = add(
      group,
      new THREE.ConeGeometry(0.095, 0.23, 10),
      fur,
      side * 0.15,
      0.87,
      -0.22,
    );
    ear.rotation.z = -side * 0.2;
    add(
      group,
      new THREE.SphereGeometry(0.028, 8, 6),
      black,
      side * 0.1,
      0.69,
      -0.41,
    );
    for (const z of [-0.19, 0.2])
      add(
        group,
        new THREE.CapsuleGeometry(0.065, 0.14, 4, 8),
        cream,
        side * 0.14,
        0.16,
        z,
      );
  }
  const tail = add(
    group,
    new THREE.CapsuleGeometry(0.11, 0.36, 4, 10),
    fur,
    0,
    0.46,
    0.45,
  );
  tail.rotation.x = 0.7;
  const tip = add(
    tail,
    new THREE.SphereGeometry(0.12, 10, 8),
    cream,
    0,
    0.24,
    0,
  );
  const cat = new THREE.Group();
  cat.visible = false;
  group.add(cat);
  const catFur = material("#a7a6b4"),
    catPink = material("#e2acb7");
  const torso = add(
    cat,
    new THREE.SphereGeometry(0.25, 12, 10),
    catFur,
    0,
    0.36,
    0,
  );
  torso.scale.set(0.8, 0.9, 1.35);
  add(cat, new THREE.SphereGeometry(0.2, 12, 10), catFur, 0, 0.61, -0.24);
  for (const side of [-1, 1]) {
    add(
      cat,
      new THREE.ConeGeometry(0.09, 0.22, 8),
      catFur,
      side * 0.13,
      0.83,
      -0.24,
    );
    add(
      cat,
      new THREE.ConeGeometry(0.045, 0.13, 8),
      catPink,
      side * 0.13,
      0.84,
      -0.3,
    );
    add(
      cat,
      new THREE.SphereGeometry(0.035, 8, 6),
      material("#bed76b"),
      side * 0.08,
      0.64,
      -0.415,
    );
    for (const z of [-0.16, 0.19])
      add(
        cat,
        new THREE.CapsuleGeometry(0.05, 0.14, 4, 8),
        catFur,
        side * 0.13,
        0.15,
        z,
      );
    for (const y of [0.55, 0.59]) {
      const whisker = add(
        cat,
        new THREE.CylinderGeometry(0.006, 0.006, 0.22, 4),
        cream,
        side * 0.2,
        y,
        -0.41,
      );
      whisker.rotation.z = side * 1.4;
    }
  }
  add(cat, new THREE.SphereGeometry(0.025, 8, 6), catPink, 0, 0.57, -0.44);
  const catTail = add(
    cat,
    new THREE.TorusGeometry(0.2, 0.045, 6, 16, Math.PI * 1.4),
    catFur,
    0,
    0.56,
    0.36,
  );
  catTail.rotation.y = Math.PI / 2;
  const dogParts = group.children.filter((part) => part !== cat);
  let kind = "dog";
  return {
    group,
    setKind(value) {
      if (!["dog", "cat"].includes(value)) return;
      kind = value;
      cat.visible = value === "cat";
      dogParts.forEach((part) => {
        part.visible = value === "dog";
      });
      group.userData.pet = value;
    },
    animate: (t) => {
      if (kind === "cat") {
        catTail.rotation.z = Math.sin(t * 1.5) * 0.12;
        return;
      }
      tail.rotation.z = Math.sin(t * 2) * 0.25;
      tip.scale.setScalar(1 + Math.sin(t * 1.3) * 0.03);
    },
  };
}
