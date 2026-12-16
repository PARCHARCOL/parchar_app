/* Copyright (c) JOSIDIA. Parchar source attribution. */
// Move only the separate eyebrow marker in the approved GLB. The rig's L
// side is +X in glTF coordinates; preserve the rest of the binary payload.
const fs = require("node:fs");
const THREE = require("three");

const file = process.argv[2];
if (!file) throw new Error("Indica el archivo GLB.");
const bytes = fs.readFileSync(file);
if (bytes.toString("ascii", 0, 4) !== "glTF" || bytes.readUInt32LE(4) !== 2) {
  throw new Error("Se requiere un GLB 2.0.");
}
const jsonLength = bytes.readUInt32LE(12);
const gltf = JSON.parse(bytes.toString("utf8", 20, 20 + jsonLength));
const index = gltf.nodes.findIndex(node => /GSD_(Right|Left)_Eyebrow_Mole/.test(node.name || ""));
if (index < 0) throw new Error("No se encontro el lunar separado.");
const objects = gltf.nodes.map(node => {
  const object = new THREE.Object3D();
  if (node.matrix) new THREE.Matrix4().fromArray(node.matrix).decompose(object.position, object.quaternion, object.scale);
  else {
    if (node.translation) object.position.fromArray(node.translation);
    if (node.rotation) object.quaternion.fromArray(node.rotation);
    if (node.scale) object.scale.fromArray(node.scale);
  }
  return object;
});
gltf.nodes.forEach((node, i) => (node.children || []).forEach(child => objects[i].add(objects[child])));
const root = new THREE.Group();
gltf.scenes[gltf.scene || 0].nodes.forEach(i => root.add(objects[i]));
root.updateMatrixWorld(true);
const marker = objects[index];
const position = marker.getWorldPosition(new THREE.Vector3());
if (position.x === 0) throw new Error("El lunar esta en el eje central.");
if (position.x > 0) {
  console.log("El lunar ya esta en la ceja izquierda.");
  process.exit(0);
}
const reflection = new THREE.Matrix4().makeScale(-1, 1, 1);
const mirrored = reflection.clone().multiply(marker.matrixWorld).multiply(reflection);
if (marker.parent) mirrored.premultiply(marker.parent.matrixWorld.clone().invert());
marker.matrix.copy(mirrored).decompose(marker.position, marker.quaternion, marker.scale);
const node = gltf.nodes[index];
delete node.matrix;
node.name = "GSD_Left_Eyebrow_Mole";
node.translation = marker.position.toArray();
node.rotation = marker.quaternion.toArray();
node.scale = marker.scale.toArray();
const json = Buffer.from(JSON.stringify(gltf));
const padded = Buffer.alloc((json.length + 3) & ~3, 0x20);
json.copy(padded);
const remainder = bytes.subarray(20 + jsonLength);
const result = Buffer.alloc(20 + padded.length + remainder.length);
bytes.copy(result, 0, 0, 20);
result.writeUInt32LE(result.length, 8);
result.writeUInt32LE(padded.length, 12);
padded.copy(result, 20);
remainder.copy(result, 20 + padded.length);
fs.writeFileSync(file, result);
console.log("Lunar trasladado a la ceja izquierda del perro.");
