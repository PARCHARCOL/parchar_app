/* Copyright (c) JOSIDIA. Parchar source attribution. */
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

export function makeExplorer({ suitColor = "#d99234" } = {}) {
  const group = new THREE.Group(),
    suit = new THREE.MeshPhysicalMaterial({
      color: "#b9782d",
      roughness: 0.56,
      metalness: 0.06,
      clearcoat: 0.3,
      clearcoatRoughness: 0.36,
    }),
    suitLight = new THREE.MeshPhysicalMaterial({
      color: "#dfa14b",
      roughness: 0.47,
      metalness: 0.05,
      clearcoat: 0.28,
    }),
    fabric = material("#49392d", { roughness: 0.82 }),
    rubber = material("#25282d", { roughness: 0.56, metalness: 0.14 }),
    accent = new THREE.MeshStandardMaterial({
      color: suitColor,
      roughness: 0.42,
      metalness: 0.16,
      emissive: suitColor,
      emissiveIntensity: 0.035,
    }),
    blueDark = material("#35363a", { roughness: 0.48, metalness: 0.24 }),
    gold = new THREE.MeshStandardMaterial({
      color: "#a9a39a",
      roughness: 0.3,
      metalness: 0.68,
    }),
    visor = new THREE.MeshPhysicalMaterial({
      color: "#3a2410",
      roughness: 0.1,
      metalness: 0.82,
      clearcoat: 1,
      clearcoatRoughness: 0.06,
      emissive: "#4b2605",
      emissiveIntensity: 0.16,
    });
  group.name = "parchar-astronaut";

  const torso = new THREE.Group();
  torso.name = "astronaut-torso";
  torso.position.set(0, 1.13, 0);
  group.add(torso);
  const torsoShell = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.14, -0.43),
      new THREE.Vector2(0.22, -0.37),
      new THREE.Vector2(0.25, -0.2),
      new THREE.Vector2(0.235, 0.02),
      new THREE.Vector2(0.29, 0.21),
      new THREE.Vector2(0.275, 0.36),
      new THREE.Vector2(0.2, 0.47),
      new THREE.Vector2(0, 0.49),
    ],
    36,
  );
  torsoShell.scale.z = 0.78;
  add(torso, torsoShell, suit, 0, 0.025, 0).name = "astronaut-suit-shell";
  add(torso, rounded(0.47, 0.25, 0.31, 0.11), suit, 0, -0.34, 0);
  const backpack = add(torso, rounded(0.5, 0.56, 0.2, 0.075), blueDark, 0, 0.05, 0.25);
  backpack.name = "astronaut-backpack-shell";
  add(torso, rounded(0.43, 0.47, 0.13, 0.06), suitLight, 0, 0.05, 0.34);
  add(torso, rounded(0.27, 0.17, 0.035, 0.018), fabric, 0, 0.19, 0.421).name = "astronaut-backpack-panel";
  for (let i = 0; i < 4; i++)
    add(torso, rounded(0.19, 0.018, 0.012, 0.005), gold, 0, 0.235 - i * 0.032, 0.444);
  for (const side of [-1, 1]) {
    add(torso, rounded(0.075, 0.25, 0.032, 0.014), fabric, side * 0.16, -0.03, 0.422);
    add(torso, new THREE.CylinderGeometry(0.052, 0.052, 0.22, 16), blueDark, side * 0.16, -0.24, 0.32);
  }
  for (const side of [-1, 1]) {
    const harness = add(torso, rounded(0.065, 0.52, 0.04, 0.02), fabric, side * 0.12, 0.055, -0.235);
    harness.rotation.z = -side * 0.38;
    const buckle = add(torso, rounded(0.09, 0.065, 0.028, 0.012), gold, side * 0.035, -0.015, -0.276);
    buckle.rotation.z = -side * 0.38;
  }
  add(torso, rounded(0.13, 0.12, 0.06, 0.025), fabric, -0.275, -0.19, -0.12);
  add(torso, rounded(0.13, 0.12, 0.06, 0.025), fabric, 0.275, -0.19, -0.12);
  for (const side of [-1, 1]) {
    add(torso, rounded(0.045, 0.18, 0.028, 0.012), blueDark, side * 0.22, -0.09, -0.16);
  }
  add(torso, rounded(0.26, 0.16, 0.025, 0.025), rubber, 0, 0.13, -0.282).name = "astronaut-chest-radio";
  add(torso, rounded(0.17, 0.075, 0.02, 0.018), accent, 0, 0.13, -0.301);
  for (const x of [-0.052, 0, 0.052])
    add(torso, new THREE.SphereGeometry(0.014, 10, 8), gold, x, 0.13, -0.316);
  add(torso, rounded(0.42, 0.065, 0.035, 0.025), blueDark, 0, -0.31, -0.16);
  add(torso, rounded(0.36, 0.024, 0.02, 0.008), gold, 0, -0.31, -0.184);
  for (const side of [-1, 1]) {
    add(torso, rounded(0.075, 0.36, 0.055, 0.026), suitLight, side * 0.205, 0.03, -0.195).rotation.z = -side * 0.12;
    add(torso, rounded(0.032, 0.31, 0.022, 0.01), blueDark, side * 0.218, 0.03, -0.228).rotation.z = -side * 0.12;
  }

  const patchBacking = add(
    torso,
    new THREE.CircleGeometry(0.081, 48),
    blueDark,
    0.13,
    0.235,
    -0.251,
  );
  patchBacking.name = "parchar-uniform-patch-backing";
  patchBacking.rotation.y = Math.PI;
  const patch = add(
    torso,
    new THREE.CircleGeometry(0.076, 64),
    new THREE.MeshStandardMaterial({
      color: "#ffffff",
      map: getUniformPatchTexture(),
      transparent: true,
      roughness: 0.9,
      metalness: 0.02,
      side: THREE.DoubleSide,
    }),
    0.13,
    0.235,
    -0.256,
  );
  patch.name = "parchar-uniform-patch";
  patch.rotation.y = Math.PI;
  patch.userData.textureUrl = UNIFORM_PATCH_TEXTURE_URL;
  patch.renderOrder = 1;

  const antennaBase = add(group, new THREE.CylinderGeometry(0.025, 0.035, 0.08, 12), blueDark, 0.22, 2.2, 0.08);
  antennaBase.name = "astronaut-antenna-base";
  const antenna = add(group, new THREE.CylinderGeometry(0.008, 0.012, 0.17, 8), gold, 0.22, 2.325, 0.08);
  antenna.name = "astronaut-antenna";
  add(group, new THREE.SphereGeometry(0.018, 10, 8), accent, 0.22, 2.414, 0.08);

  const hoseMaterial = material("#353a3d", { roughness: 0.58, metalness: 0.16 }),
    hoseRib = material("#8e795a", { roughness: 0.45, metalness: 0.38 });
  for (const side of [-1, 1]) {
    const hose = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.24, 1.57, 0.27),
      new THREE.Vector3(side * 0.34, 1.69, 0.31),
      new THREE.Vector3(side * 0.32, 1.8, 0.24),
      new THREE.Vector3(side * 0.26, 1.87, 0.2),
    ]);
    add(group, new THREE.TubeGeometry(hose, 18, 0.025, 8, false), hoseMaterial);
    for (const y of [1.62, 1.81]) {
      const fitting = add(group, new THREE.CylinderGeometry(0.034, 0.034, 0.045, 12), hoseRib, side * (y < 1.7 ? 0.31 : 0.29), y, 0.28);
      fitting.rotation.z = side * -0.3;
    }
  }

  const pelvis = add(group, new THREE.CapsuleGeometry(0.235, 0.14, 6, 20), suit, 0, 0.81, 0);
  pelvis.name = "astronaut-pelvis";
  add(group, rounded(0.46, 0.1, 0.34, 0.04), blueDark, 0, 0.86, 0);
  add(group, rounded(0.27, 0.105, 0.035, 0.02), gold, 0, 0.86, -0.185);

  const helmet = new THREE.Group();
  helmet.name = "astronaut-helmet";
  helmet.position.set(0, 1.84, 0);
  group.add(helmet);
  const shell = add(helmet, new THREE.SphereGeometry(0.32, 40, 28), suitLight, 0, 0.015, 0);
  shell.scale.set(1.03, 1.02, 0.94);
  const visorRim = add(helmet, new THREE.TorusGeometry(0.235, 0.043, 14, 48), blueDark, 0, -0.005, -0.22);
  visorRim.scale.set(1.04, 0.96, 1);
  const visorGlass = add(helmet, new THREE.SphereGeometry(1, 40, 28), visor, 0, -0.012, -0.24);
  visorGlass.name = "astronaut-visor";
  visorGlass.scale.set(0.235, 0.205, 0.078);
  add(helmet, new THREE.TorusGeometry(0.235, 0.014, 10, 48), gold, 0, -0.005, -0.23).scale.set(1.04, 0.96, 1);
  const visorGlint = add(helmet, rounded(0.04, 0.085, 0.01, 0.02), suitLight, -0.1, 0.07, -0.313);
  visorGlint.rotation.z = -0.38;
  visorGlint.material = new THREE.MeshBasicMaterial({ color: "#ffd794", transparent: true, opacity: 0.64 });
  const collar = add(helmet, new THREE.TorusGeometry(0.2, 0.045, 12, 36), rubber, 0, -0.255, 0);
  collar.rotation.x = Math.PI / 2;
  const collarTrim = add(helmet, new THREE.TorusGeometry(0.2, 0.014, 8, 36), gold, 0, -0.27, -0.004);
  collarTrim.rotation.x = Math.PI / 2;
  for (const side of [-1, 1]) {
    const ear = add(helmet, new THREE.CylinderGeometry(0.069, 0.069, 0.07, 24), blueDark, side * 0.304, -0.04, 0.015);
    ear.rotation.z = Math.PI / 2;
    const earCap = add(helmet, new THREE.CylinderGeometry(0.045, 0.045, 0.078, 24), gold, side * 0.336, -0.04, 0.015);
    earCap.rotation.z = Math.PI / 2;
    const comm = add(helmet, new THREE.SphereGeometry(0.028, 16, 12), accent, side * 0.365, -0.04, 0.015);
    comm.scale.set(0.42, 1, 1);
  }

  const arms = [], hands = [], legs = [];
  for (const side of [-1, 1]) {
    const shoulder = new THREE.Group();
    shoulder.name = side < 0 ? "astronaut-arm-left" : "astronaut-arm-right";
    shoulder.position.set(side * 0.31, 1.43, 0);
    group.add(shoulder);
    add(shoulder, new THREE.SphereGeometry(0.145, 24, 18), suit, 0, -0.035, 0);
    add(shoulder, new THREE.CapsuleGeometry(0.112, 0.27, 8, 18), suitLight, 0, -0.235, 0);
    const upperBand = add(shoulder, new THREE.TorusGeometry(0.112, 0.019, 8, 24), gold, 0, -0.39, 0);
    upperBand.rotation.x = Math.PI / 2;
    const elbow = new THREE.Group();
    elbow.name = side < 0 ? "astronaut-elbow-left" : "astronaut-elbow-right";
    elbow.position.y = -0.41;
    shoulder.add(elbow);
    shoulder.userData.elbow = elbow;
    add(elbow, new THREE.SphereGeometry(0.105, 20, 16), fabric, 0, 0, 0);
    add(elbow, new THREE.CapsuleGeometry(0.096, 0.29, 8, 18), suit, 0, -0.19, 0);
    const foreBand = add(elbow, new THREE.TorusGeometry(0.094, 0.018, 8, 24), accent, 0, -0.35, 0);
    foreBand.rotation.x = Math.PI / 2;
    const glove = new THREE.Group();
    glove.name = side < 0 ? "astronaut-hand-left" : "astronaut-hand-right";
    glove.position.set(0, -0.43, -0.01);
    elbow.add(glove);
    add(glove, new THREE.CapsuleGeometry(0.08, 0.11, 6, 16), rubber, 0, -0.015, 0);
    for (let finger = 0; finger < 4; finger++) {
      const x = (finger - 1.5) * 0.038;
      const digit = add(glove, new THREE.CapsuleGeometry(0.021, finger === 0 || finger === 3 ? 0.052 : 0.075, 5, 10), suitLight, x, -0.115, -0.018);
      digit.rotation.z = (finger - 1.5) * -0.06;
    }
    const thumb = add(glove, new THREE.CapsuleGeometry(0.024, 0.07, 5, 10), suitLight, side * -0.095, -0.04, -0.01);
    thumb.rotation.z = side * 0.8;
    arms.push(shoulder);
    hands.push(glove);

    const leg = new THREE.Group();
    leg.name = side < 0 ? "astronaut-leg-left" : "astronaut-leg-right";
    leg.position.set(side * 0.14, 0.9, 0);
    group.add(leg);
    add(leg, new THREE.CapsuleGeometry(0.13, 0.29, 8, 20), suit, 0, -0.18, 0);
    const thighSeam = add(leg, new THREE.TorusGeometry(0.137, 0.018, 8, 24), blueDark, 0, -0.365, 0);
    thighSeam.rotation.x = Math.PI / 2;
    const knee = new THREE.Group();
    knee.name = side < 0 ? "astronaut-knee-left" : "astronaut-knee-right";
    knee.position.y = -0.36;
    leg.add(knee);
    add(knee, new THREE.SphereGeometry(0.13, 20, 16), fabric, 0, 0, -0.008);
    add(knee, new THREE.SphereGeometry(0.118, 20, 16), suitLight, 0, 0, -0.07).scale.set(1, 0.82, 0.38);
    add(knee, new THREE.CapsuleGeometry(0.1, 0.28, 8, 18), suit, 0, -0.18, 0);
    const shinStripe = add(knee, rounded(0.12, 0.19, 0.026, 0.012), blueDark, 0, -0.19, -0.102);
    shinStripe.rotation.z = side * -0.12;
    const ankle = new THREE.Group();
    ankle.name = side < 0 ? "astronaut-ankle-left" : "astronaut-ankle-right";
    ankle.position.set(0, -0.32, -0.015);
    knee.add(ankle);
    add(ankle, new THREE.CylinderGeometry(0.102, 0.11, 0.11, 24), blueDark, 0, 0, 0);
    add(ankle, new THREE.CapsuleGeometry(0.105, 0.12, 6, 16), suitLight, 0, -0.05, -0.02);
    add(ankle, rounded(0.2, 0.13, 0.3, 0.05), rubber, 0, -0.105, -0.055);
    add(ankle, rounded(0.17, 0.025, 0.23, 0.025), gold, 0, -0.174, -0.06);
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
      const stride = THREE.MathUtils.clamp((Number(speed) || 0) / 2.5, 0, 1),
        cadence = time * (3.5 + stride * 1.7),
        breath = Math.sin(time * 1.25) * 0.006,
        sway = Math.sin(cadence) * stride;
      torso.rotation.x = 0.012 + Math.sin(time * 0.8) * 0.012 - stride * 0.035;
      torso.rotation.z = Math.sin(cadence * 0.5) * 0.018 * stride;
      torso.position.y = 1.13 + breath + Math.max(0, Math.cos(cadence * 2)) * 0.018 * stride;
      helmet.rotation.y = Math.sin(time * 0.47) * (0.035 + stride * 0.02);
      helmet.rotation.z = Math.sin(time * 0.73) * 0.012 - sway * 0.012;
      legs.forEach((leg, index) => {
        const step = cadence + index * Math.PI,
          swing = Math.sin(step),
          lift = Math.max(0, swing);
        leg.rotation.x = swing * 0.34 * stride;
        leg.rotation.z = (index === 0 ? -1 : 1) * 0.018 * stride;
        leg.userData.knee.rotation.x = -Math.pow(lift, 1.15) * 0.46 * stride;
        leg.userData.ankle.rotation.x = (Math.max(0, -swing) * 0.1 - lift * 0.13) * stride;
      });
      arms.forEach((arm, index) => {
        const swing = Math.sin(cadence + index * Math.PI);
        arm.rotation.x = -swing * 0.19 * stride;
        arm.rotation.z = (index === 0 ? -1 : 1) * (0.23 + Math.cos(cadence) * 0.045 * stride);
        arm.userData.elbow.rotation.x = 0.06 + Math.max(0, swing) * 0.16 * stride;
      });
    },
  };
}

function titaniumMaterial() {
  return material("#a9b2b7", { roughness: 0.3, metalness: 0.72 });
}
export function makeCompanion() {
  const group = new THREE.Group(),
    fur = material("#a96b3d"),
    cream = material("#ead4b1"),
    white = material("#f8f4e9"),
    black = material("#242321"),
    blackFur = material("#171717"),
    amber = material("#c68a43");
  const dog = new THREE.Group();
  dog.name = "companion-german-shepherd";
  group.add(dog);
  const body = add(
    dog,
    new THREE.SphereGeometry(0.29, 12, 10),
    fur,
    0,
    0.38,
    0,
  );
  body.scale.set(0.88, 0.95, 1.38);
  const saddle = add(
    dog,
    new THREE.SphereGeometry(0.235, 14, 10),
    blackFur,
    0,
    0.51,
    0.015,
  );
  saddle.name = "german-shepherd-black-saddle";
  saddle.scale.set(0.92, 0.54, 0.82);
  add(dog, new THREE.SphereGeometry(0.23, 14, 12), fur, 0, 0.67, -0.22);
  add(dog, new THREE.SphereGeometry(0.18, 12, 10), blackFur, 0, 0.746, -0.238)
    .scale.set(1.03, 0.62, 0.8);
  add(dog, new THREE.SphereGeometry(0.13, 12, 10), cream, 0, 0.57, -0.285)
    .scale.set(1.2, 0.82, 0.75);
  const muzzle = add(
    dog,
    new THREE.SphereGeometry(0.13, 10, 8),
    blackFur,
    0,
    0.595,
    -0.405,
  );
  muzzle.scale.set(1.08, 0.67, 0.82);
  add(dog, new THREE.SphereGeometry(0.045, 10, 8), black, 0, 0.63, -0.505);
  for (const side of [-1, 1]) {
    const ear = add(
      dog,
      new THREE.ConeGeometry(0.082, 0.28, 10),
      blackFur,
      side * 0.155,
      0.93,
      -0.21,
    );
    ear.rotation.z = -side * 0.2;
    add(
      dog,
      new THREE.SphereGeometry(0.035, 10, 8),
      amber,
      side * 0.105,
      0.698,
      -0.403,
    );
    add(
      dog,
      new THREE.SphereGeometry(0.022, 10, 8),
      black,
      side * 0.105,
      0.704,
      -0.432,
    );
    for (const z of [-0.24, 0.24]) {
      const leg = add(
        dog,
        new THREE.CapsuleGeometry(0.073, 0.18, 5, 10),
        fur,
        side * 0.15,
        0.17,
        z,
      );
      leg.rotation.x = z < 0 ? -0.08 : 0.08;
      add(
        dog,
        new THREE.SphereGeometry(0.073, 10, 8),
        black,
        side * 0.14,
        0.065,
        z,
      );
    }
  }
  const browMark = add(
    dog,
    new THREE.SphereGeometry(0.027, 12, 8),
    white,
    0.105,
    0.763,
    -0.405,
  );
  browMark.name = "dog-right-brow-white-mark";
  browMark.scale.set(1.05, 0.72, 0.48);
  add(dog, new THREE.SphereGeometry(0.12, 12, 10), cream, 0, 0.37, -0.105)
    .scale.set(0.76, 1.45, 0.8);
  const tail = add(
    dog,
    new THREE.CapsuleGeometry(0.11, 0.36, 4, 10),
    blackFur,
    0,
    0.46,
    0.45,
  );
  tail.rotation.x = 0.7;
  const tip = add(
    tail,
    new THREE.SphereGeometry(0.12, 10, 8),
    blackFur,
    0,
    0.24,
    0,
  );
  const cat = new THREE.Group();
  cat.name = "companion-orange-cat";
  cat.visible = false;
  group.add(cat);
  const catFur = material("#dc7b28"),
    catStripe = material("#8f401f"),
    catCream = material("#f3d9b8"),
    catPink = material("#dc8c80");
  const torso = add(
    cat,
    new THREE.SphereGeometry(0.25, 12, 10),
    catFur,
    0,
    0.36,
    0,
  );
  torso.scale.set(0.8, 0.9, 1.35);
  add(cat, new THREE.SphereGeometry(0.2, 14, 10), catFur, 0, 0.61, -0.24);
  add(cat, new THREE.SphereGeometry(0.13, 12, 10), catCream, 0, 0.43, -0.367)
    .scale.set(0.92, 0.92, 0.42);
  for (const side of [-1, 1]) {
    for (const z of [-0.2, -0.08, 0.06, 0.2]) {
      const stripe = add(
        cat,
        new THREE.SphereGeometry(0.035, 10, 8),
        catStripe,
        side * 0.125,
        0.55,
        z,
      );
      stripe.name = "orange-tabby-side-stripe";
      stripe.scale.set(0.38, 0.56, 1.3);
    }
  }
  for (const x of [-0.065, 0, 0.065]) {
    const stripe = add(
      cat,
      new THREE.SphereGeometry(0.028, 10, 8),
      catStripe,
      x,
      0.755,
      -0.328,
    );
    stripe.scale.set(0.52, 0.9, 0.55);
  }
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
  let kind = "dog",
    detailedDog = null,
    animateDog = null;
  return {
    group,
    setDogModel(model, motion) {
      if (!model?.isObject3D || detailedDog) return false;
      detailedDog = model;
      animateDog = motion;
      detailedDog.visible = kind === "dog";
      group.add(detailedDog);
      dogParts.forEach((part) => {
        part.visible = false;
      });
      group.userData.dogModel = "german-shepherd";
      return true;
    },
    setKind(value) {
      if (!["dog", "cat"].includes(value)) return;
      kind = value;
      cat.visible = value === "cat";
      dogParts.forEach((part) => {
        part.visible = value === "dog" && !detailedDog;
      });
      if (detailedDog) detailedDog.visible = value === "dog";
      group.userData.pet = value;
    },
    animate: (t, speed = 0, dt = 1 / 30, reduced = false) => {
      if (kind === "cat") {
        catTail.rotation.z = Math.sin(t * 1.5) * 0.12;
        return;
      }
      if (detailedDog) {
        animateDog?.(t, speed, dt, reduced);
        return;
      }
      tail.rotation.z = Math.sin(t * 2) * 0.25;
      tip.scale.setScalar(1 + Math.sin(t * 1.3) * 0.03);
    },
  };
}
