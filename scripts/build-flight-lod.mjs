/* Copyright (c) JOSIDIA. Parchar source attribution. */
import fs from "node:fs";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { MeshoptSimplifier } from "three/addons/libs/meshopt_simplifier.module.js";
import shipOutlets from "../lib/ship-outlets.cjs";
import proportions from "../lib/ship-proportions.cjs";
import palette from "../lib/ship-palette.cjs";

const bytes = fs.readFileSync("public/models/josidia03-exterior-v4.glb");
const asset = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), "");
await MeshoptSimplifier.ready;
asset.scene.updateMatrixWorld(true);
const bounds = new THREE.Box3().setFromObject(asset.scene, true);
const size = bounds.getSize(new THREE.Vector3());
const scale = 12.8 / size.z, yOffset = -1.3 - bounds.min.y * scale * proportions.height;
const positions = [], normals = [], colors = [], indices = [];
const round = (n) => Math.round(n * 10000) / 10000;

asset.scene.traverse((part) => {
  if (!part.isMesh || /^Pata/i.test(part.name) || /^Pata/i.test(part.parent?.name || "")) return;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", part.geometry.getAttribute("position").clone());
  if (part.geometry.index) geometry.setIndex(part.geometry.index.clone());
  geometry.applyMatrix4(part.matrixWorld);
  geometry.scale(scale * proportions.width, scale * proportions.height, scale);
  geometry.translate(0, yOffset, 0);
  const welded = mergeVertices(geometry, 0.0001);
  const index = welded.index.array;
  const position = welded.getAttribute("position");
  const target = Math.max(3, Math.floor(index.length * 0.025 / 3) * 3);
  const [reduced] = MeshoptSimplifier.simplify(index, position.array, 3, target, 0.025);
  welded.setIndex(new THREE.BufferAttribute(reduced, 1));
  welded.computeVertexNormals();
  const normal = welded.getAttribute("normal");
  const mappedColor = palette.surfaceColor(part.material?.name);
  const color = mappedColor ? new THREE.Color(mappedColor) : part.material?.color || new THREE.Color(palette.hull);
  const remap = new Map();
  for (const old of reduced) {
    if (!remap.has(old)) {
      remap.set(old, positions.length / 3);
      positions.push(round(position.getX(old)), round(position.getY(old)), round(position.getZ(old)));
      normals.push(round(normal.getX(old)), round(normal.getY(old)), round(normal.getZ(old)));
      colors.push(round(color.r), round(color.g), round(color.b));
    }
    indices.push(remap.get(old));
  }
  geometry.dispose();
  welded.dispose();
});

const outlets = shipOutlets.map(([x, y, z, rx, ry]) =>
  [round(x * scale * proportions.width), round(y * scale * proportions.height + yOffset), round(z * scale),
    round(rx * scale * proportions.width), round(ry * scale * proportions.height)]);
const output = { positions, normals, colors, indices, outlets };
fs.writeFileSync("public/models/josidia03-flight-lod-exterior-v5.json", JSON.stringify(output));
console.log(`Flight LOD: ${indices.length / 3} triangles, ${positions.length / 3} vertices`);
