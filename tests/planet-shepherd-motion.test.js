/* Copyright (c) JOSIDIA. Parchar source attribution. */
const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  vm = require("node:vm"),
  { buildSync } = require("esbuild"),
  THREE = require("three");

const root = path.resolve(__dirname, "..");
const context = { module: { exports: {} }, require, console };
vm.runInNewContext(buildSync({
  entryPoints: [path.join(root, "src/planet/shepherd-motion.js")],
  bundle: true, platform: "node", format: "cjs", external: ["three"], write: false,
}).outputFiles[0].text, context);
const { createShepherdMotion } = context.module.exports;

function sourceRig() {
  const bytes = fs.readFileSync(path.join(root, "public/models/parchar-german-shepherd.glb")),
    gltf = JSON.parse(bytes.toString("utf8", 20, 20 + bytes.readUInt32LE(12)));
  const nodes = gltf.nodes.map(node => {
    const object = new THREE.Bone();
    object.name = THREE.PropertyBinding.sanitizeNodeName(node.name || "");
    if (node.matrix) {
      new THREE.Matrix4().fromArray(node.matrix).decompose(object.position, object.quaternion, object.scale);
    } else {
      if (node.translation) object.position.fromArray(node.translation);
      if (node.rotation) object.quaternion.fromArray(node.rotation);
      if (node.scale) object.scale.fromArray(node.scale);
    }
    return object;
  });
  gltf.nodes.forEach((node, index) => (node.children || []).forEach(child => nodes[index].add(nodes[child])));
  const rig = new THREE.Group();
  gltf.scenes[gltf.scene || 0].nodes.forEach(index => rig.add(nodes[index]));
  rig.updateMatrixWorld(true);
  return rig;
}

test("the approved shepherd has one mole on its anatomical left eyebrow", () => {
  const rig = sourceRig(), marker = rig.getObjectByName("GSD_Left_Eyebrow_Mole");
  assert.ok(marker);
  assert.equal(rig.getObjectByName("GSD_Right_Eyebrow_Mole"), undefined);
  const left = rig.getObjectByName("DEF-front_upperL").getWorldPosition(new THREE.Vector3());
  const position = marker.getWorldPosition(new THREE.Vector3());
  assert.ok(position.x * left.x > 0);
  assert.ok(position.y > 0.7 && position.z > 0.3);
});

test("the actual shepherd rig trots with alternating legs and returns to rest", () => {
  const rig = sourceRig(), update = createShepherdMotion(rig),
    names = ["front_upper.L", "front_upper.R", "hind_thigh.L", "hind_thigh.R", "tail.01", "head"],
    bones = names.map(name => rig.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(`DEF-${name}`))),
    rest = bones.map(bone => bone.quaternion.clone().normalize()),
    position = name => rig.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(`DEF-${name}`)).getWorldPosition(new THREE.Vector3()),
    toes = ["front_toes.L", "front_toes.R", "hind_paw.L", "hind_paw.R"],
    initial = toes.map(name => position(name).z);
  assert.ok(bones.every(Boolean));
  for (let i = 1; i <= 12; i++) update(i / 30, 2.8, 1 / 30);
  assert.ok(bones.slice(0, 4).every((bone, i) => bone.quaternion.angleTo(rest[i]) > 0.1));
  assert.ok(bones[4].quaternion.angleTo(rest[4]) > 0.01);
  rig.updateMatrixWorld(true);
  const stride = toes.map((name, i) => position(name).z - initial[i]);
  assert.ok(stride[0] * stride[1] < 0 && stride[2] * stride[3] < 0 && stride[0] * stride[3] > 0);
  assert.ok(position("front_toes.L").z > 0 && position("hind_paw.L").z < 0);
  for (let i = 13; i <= 45; i++) update(i / 30, 0, 1 / 30);
  assert.ok(bones.slice(0, 4).every((bone, i) => bone.quaternion.angleTo(rest[i]) < 0.001));
  for (let i = 0; i < 12; i++) update(2 + i / 30, 2.8, 1 / 30, true);
  assert.ok(bones.slice(0, 4).every((bone, i) => bone.quaternion.angleTo(rest[i]) > 0.05));
});

test("reduced motion keeps a gentler walking gait and settles at rest", () => {
  const rig = sourceRig(), update = createShepherdMotion(rig),
    leg = rig.getObjectByName("DEF-front_upperL"), rest = leg.quaternion.clone().normalize();
  let peak = 0;
  for (let i = 0; i < 45; i++) {
    update(i / 30, 2.8, 1 / 30, true);
    peak = Math.max(peak, leg.quaternion.angleTo(rest));
  }
  assert.ok(peak > 0.2 && peak < 0.4);
  for (let i = 0; i < 45; i++) update(i / 30, 0, 1 / 30, true);
  assert.ok(leg.quaternion.angleTo(rest) < 0.001);
});

test("idle movement affects the head and tail without moving the legs", () => {
  const rig = sourceRig(), update = createShepherdMotion(rig),
    leg = rig.getObjectByName("DEF-front_upperL"), tail = rig.getObjectByName("DEF-tail01"),
    head = rig.getObjectByName("DEF-head"), legRest = leg.quaternion.clone(),
    tailRest = tail.quaternion.clone(), headRest = head.quaternion.clone();
  update(0.6, 0, 1 / 30);
  assert.ok(leg.quaternion.angleTo(legRest) < 0.000001);
  assert.ok(tail.quaternion.angleTo(tailRest) > 0.01);
  assert.ok(head.quaternion.angleTo(headRest) > 0.01);
});
