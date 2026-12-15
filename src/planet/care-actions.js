/* Copyright (c) JOSIDIA. Parchar source attribution. */
import * as THREE from "three";

export const CARE_TASKS = {
  water: { label: "Regar", water: 1, seeds: 0 },
  plant: { label: "Sembrar", water: 1, seeds: 1 },
  cultivate: { label: "Cultivar", water: 0, seeds: 1 },
  clean: { label: "Limpiar", water: 0, seeds: 0 },
  build: { label: "Construir", water: 0, seeds: 0 },
  restore: { label: "Recuperar suelo", water: 2, seeds: 0 },
};

export function createCareActions(avatar, scene) {
  const root = new THREE.Group(),
    tools = {};
  root.name = "care-action-effects";
  root.userData.keepOnModelSwap = true;
  root.position.y = 0.08;
  avatar.group.add(root);
  root.visible = false;
  const mats = Object.fromEntries(
    Object.entries({
      metal: "#a7c6c7",
      wood: "#b88650",
      blue: "#42c6ee",
      green: "#78c94f",
      earth: "#6f4935",
      gold: "#e4c169",
      paper: "#e9e2c9",
    }).map(([k, color]) => [
      k,
      new THREE.MeshStandardMaterial({ color, roughness: 0.7 }),
    ]),
  );
  function mesh(parent, geo, mat, x = 0, y = 0, z = 0) {
    const item = new THREE.Mesh(geo, mat);
    item.position.set(x, y, z);
    parent.add(item);
    return item;
  }
  for (const kind of Object.keys(CARE_TASKS)) {
    const tool = new THREE.Group();
    tool.name = `care-tool-${kind}`;
    tool.visible = false;
    avatar.arms[1].add(tool);
    tool.position.set(0, -0.34, -0.05);
    tools[kind] = tool;
    if (kind === "water") {
      mesh(
        tool,
        new THREE.CylinderGeometry(0.14, 0.12, 0.23, 12),
        mats.blue,
        0,
        -0.06,
        0,
      );
      const spout = mesh(
        tool,
        new THREE.CylinderGeometry(0.035, 0.055, 0.32, 8),
        mats.metal,
        0,
        -0.05,
        -0.22,
      );
      spout.rotation.x = Math.PI / 2.5;
      mesh(
        tool,
        new THREE.TorusGeometry(0.14, 0.022, 6, 14),
        mats.metal,
        0,
        0.08,
        0.04,
      );
    } else if (kind === "build") {
      mesh(
        tool,
        new THREE.CylinderGeometry(0.03, 0.03, 0.4, 6),
        mats.wood,
        0,
        -0.15,
        0,
      );
      mesh(
        tool,
        new THREE.BoxGeometry(0.28, 0.12, 0.12),
        mats.metal,
        0,
        -0.38,
        0,
      );
    } else {
      mesh(
        tool,
        new THREE.CylinderGeometry(0.025, 0.025, 0.75, 6),
        mats.wood,
        0,
        -0.2,
        0,
      );
      mesh(
        tool,
        new THREE.BoxGeometry(
          kind === "plant" ? 0.18 : 0.38,
          kind === "plant" ? 0.25 : 0.09,
          0.08,
        ),
        kind === "clean" ? mats.gold : mats.metal,
        0,
        -0.61,
        0,
      );
    }
  }
  const soil = mesh(
    root,
    new THREE.CircleGeometry(0.48, 20),
    mats.earth,
    0.1,
    0.02,
    -1.0,
  );
  soil.rotation.x = -Math.PI / 2;
  const structure = new THREE.Group();
  structure.position.set(0, 0.02, -1.6);
  root.add(structure);
  for (const x of [-0.45, 0.45])
    mesh(structure, new THREE.BoxGeometry(0.1, 0.6, 0.5), mats.wood, x, 0.3, 0);
  mesh(
    structure,
    new THREE.BoxGeometry(1.2, 0.12, 0.55),
    mats.wood,
    0,
    0.65,
    0,
  );
  const sprout = new THREE.Group();
  sprout.position.set(0.1, 0.03, -1);
  root.add(sprout);
  mesh(
    sprout,
    new THREE.CylinderGeometry(0.025, 0.04, 0.6, 6),
    mats.green,
    0,
    0.3,
    0,
  );
  for (const sign of [-1, 1]) {
    const leaf = mesh(
      sprout,
      new THREE.SphereGeometry(0.17, 8, 6),
      mats.green,
      sign * 0.13,
      0.38,
      0,
    );
    leaf.scale.set(1, 0.28, 0.6);
    leaf.rotation.z = sign * 0.5;
  }
  const particles = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(0.032, 0),
    mats.blue,
    24,
  );
  particles.frustumCulled = false;
  root.add(particles);
  const litter = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.13, 0.035, 0.09),
    mats.paper,
    6,
  );
  litter.frustumCulled = false;
  root.add(litter);
  const dummy = new THREE.Object3D();
  const sites = new THREE.Group();
  scene.add(sites);
  const stems = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.025, 0.04, 0.6, 6),
      mats.green,
      24,
    ),
    leaves = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.16, 8, 6),
      mats.green,
      48,
    );
  stems.count = leaves.count = 0;
  stems.frustumCulled = leaves.frustumCulled = false;
  sites.add(stems, leaves);
  const up = new THREE.Vector3(0, 1, 0),
    orientation = new THREE.Quaternion();
  let action = null;
  function cancel() {
    if (action) action.resolve(null);
    action = null;
    root.visible = false;
    Object.values(tools).forEach((tool) => {
      tool.visible = false;
    });
    avatar.arms.forEach((arm) => arm.rotation.set(0, 0, 0));
  }
  return {
    get active() {
      return !!action;
    },
    get kind() {
      return action?.kind || "";
    },
    rebindAvatar() {
      if (!avatar.toolAnchor) return;
      Object.values(tools).forEach((tool) => {
        avatar.toolAnchor.add(tool);
        tool.position.set(0, -0.04, 0.02);
      });
    },
    setSites(values) {
      const valid = values
        .filter(
          (value) =>
            Array.isArray(value.normal) &&
            value.normal.length === 3 &&
            value.normal.every(Number.isFinite),
        )
        .slice(0, 24);
      valid.forEach((value, i) => {
        const normal = new THREE.Vector3(...value.normal).normalize();
        orientation.setFromUnitVectors(up, normal);
        dummy.position.copy(normal).multiplyScalar(18.3);
        dummy.quaternion.copy(orientation);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        stems.setMatrixAt(i, dummy.matrix);
        for (const sign of [-1, 1]) {
          dummy.position
            .set(sign * 0.13, 0.38, 0)
            .applyQuaternion(orientation)
            .addScaledVector(normal, 18.03);
          dummy.quaternion.copy(orientation);
          dummy.scale.set(1, 0.28, 0.6);
          dummy.updateMatrix();
          leaves.setMatrixAt(i * 2 + (sign + 1) / 2, dummy.matrix);
        }
      });
      stems.count = valid.length;
      leaves.count = valid.length * 2;
      stems.instanceMatrix.needsUpdate =
        leaves.instanceMatrix.needsUpdate = true;
    },
    start(kind, progress = () => {}) {
      if (!Object.prototype.hasOwnProperty.call(CARE_TASKS, kind) || action)
        return Promise.resolve(null);
      return new Promise((resolve) => {
        action = { kind, time: 0, resolve, progress, bucket: -1 };
        root.visible = true;
      });
    },
    update(dt, reduced = false) {
      if (!action) return;
      action.time += Math.min(0.1, Math.max(0, dt));
      const { kind, time } = action,
        p = Math.min(1, time / 4.5),
        working = p > 0.18;
      const bucket = Math.floor(p * 20);
      if (bucket !== action.bucket) {
        action.bucket = bucket;
        action.progress(p);
      }
      const reach = Math.sin(Math.min(1, p / 0.18) * Math.PI);
      avatar.arms[1].rotation.x = working
        ? 0.8 + Math.sin(time * 5) * (reduced ? 0.06 : 0.25)
        : -reach * 1.8;
      avatar.arms[1].rotation.z =
        working && kind === "clean" ? Math.sin(time * 6) * 0.5 : -reach * 0.6;
      avatar.arms[0].rotation.x = working ? 0.45 : -reach * 0.6;
      Object.entries(tools).forEach(([id, tool]) => {
        tool.visible = working && id === kind;
      });
      soil.visible = working && kind !== "clean";
      structure.visible = working && kind === "build";
      structure.scale.setScalar(Math.max(0.01, (p - 0.2) / 0.8));
      soil.scale.setScalar(kind === "water" ? 0.6 + 0.4 * p : 1);
      sprout.visible = working && !["clean", "build"].includes(kind);
      sprout.scale.setScalar(
        kind === "water" ? 1 : Math.max(0.01, (p - 0.45) / 0.55),
      );
      particles.visible =
        working &&
        ["water", "plant", "cultivate", "restore", "build"].includes(kind);
      particles.material = kind === "water" ? mats.blue : mats.gold;
      particles.count = reduced ? 8 : 24;
      for (let i = 0; i < particles.count; i++) {
        const f = (time * 1.6 + i / particles.count) % 1;
        dummy.position.set(
          0.32 + ((i % 3) - 1) * 0.045,
          0.85 * (1 - f * f),
          -0.48 - f * 0.6,
        );
        dummy.scale.setScalar(kind === "water" ? 1 : 0.7);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        particles.setMatrixAt(i, dummy.matrix);
      }
      particles.instanceMatrix.needsUpdate = true;
      litter.visible = working && kind === "clean";
      for (let i = 0; i < 6; i++) {
        dummy.position.set(
          ((i % 3) - 1) * 0.24,
          0.04,
          -0.8 - Math.floor(i / 3) * 0.25,
        );
        dummy.scale.setScalar(
          Math.max(0, 1 - Math.max(0, (p - 0.2) * 1.4 + i * 0.04)),
        );
        dummy.rotation.set(0, i, 0);
        dummy.updateMatrix();
        litter.setMatrixAt(i, dummy.matrix);
      }
      litter.instanceMatrix.needsUpdate = true;
      if (p === 1) {
        const resolve = action.resolve;
        action = null;
        root.visible = false;
        Object.values(tools).forEach((tool) => {
          tool.visible = false;
        });
        avatar.arms.forEach((arm) => arm.rotation.set(0, 0, 0));
        resolve({ kind });
      }
    },
    cancel,
  };
}
