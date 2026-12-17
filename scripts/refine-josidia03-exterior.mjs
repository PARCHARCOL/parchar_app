/* Copyright (c) JOSIDIA. Parchar source attribution. */
// Add surface-conforming exterior detail without replacing the approved hull.
import fs from "node:fs/promises";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const input = "public/models/josidia03-cola-v2.glb";
const output = process.argv[2] || "public/models/josidia03-exterior-v4.glb";
const bytes = await fs.readFile(input);
const jsonLength = bytes.readUInt32LE(12);
const doc = JSON.parse(bytes.subarray(20, 20 + jsonLength).toString("utf8"));
const binHeader = 20 + jsonLength;
const bin = bytes.subarray(binHeader + 8, binHeader + 8 + bytes.readUInt32LE(binHeader));
const asset = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), "");
asset.scene.updateMatrixWorld(true);
const hull = asset.scene.getObjectByName("Casco_JOSIDIA03_8");
if (!hull) throw new Error("Approved hull not found");

// Index projected triangles so panel sampling does not raycast the whole hull.
function projectionIndex(mesh, axes, cell = .35) {
  const geometry = mesh.geometry, position = geometry.attributes.position, index = geometry.index;
  const points = Array.from({ length: position.count }, (_, i) =>
    new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld));
  const grid = new Map(), triangles = [];
  for (let i = 0, count = index ? index.count : position.count; i < count; i += 3) {
    const p = [0, 1, 2].map(j => points[index ? index.getX(i + j) : i + j]);
    const uv = p.map(v => [v.getComponent(axes[0]), v.getComponent(axes[1])]);
    const [a,b,c] = uv, det = (b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1]);
    if (Math.abs(det) < 1e-9) continue;
    const t = { p, uv, det }, id = triangles.push(t)-1;
    const xs = uv.map(v => v[0]), ys = uv.map(v => v[1]);
    for (let x = Math.floor(Math.min(...xs)/cell); x <= Math.floor(Math.max(...xs)/cell); x++)
      for (let y = Math.floor(Math.min(...ys)/cell); y <= Math.floor(Math.max(...ys)/cell); y++) {
        const key = `${x},${y}`;
        if (!grid.has(key)) grid.set(key, []);
        grid.get(key).push(id);
      }
  }
  return (u, v, axis, sign = 1, accept = () => true) => {
    let best = null;
    for (const id of grid.get(`${Math.floor(u/cell)},${Math.floor(v/cell)}`) || []) {
      const {p,uv:[a,b,c],det} = triangles[id];
      const s = ((b[1]-c[1])*(u-c[0])+(c[0]-b[0])*(v-c[1]))/det;
      const t = ((c[1]-a[1])*(u-c[0])+(a[0]-c[0])*(v-c[1]))/det;
      if (s < -1e-6 || t < -1e-6 || s+t > 1.000001) continue;
      const hit = p[0].clone().multiplyScalar(s).addScaledVector(p[1],t).addScaledVector(p[2],1-s-t);
      if (accept(hit) && (!best || sign*hit.getComponent(axis) > sign*best.getComponent(axis))) best = hit;
    }
    return best;
  };
}
const topIndex = projectionIndex(hull, [0,2]), sideIndex = projectionIndex(hull, [2,1]);
const top = (x,z,h=0) => { const p=topIndex(x,z,1); if (p) p.y+=h; return p; };
const side = (s,z,y,h=0,min=0,max=4.1) => {
  const p=sideIndex(z,y,0,s,v => s*v.x >= min && s*v.x <= max);
  if (p) p.x+=s*h;
  return p;
};

const colors = [
  ["Naranja | placas", "#d89648", .32, .42],
  ["Juntas de blindaje", "#262320", .15, .60],
  ["Borde biselado de junta", "#6e4b23", .36, .47],
  ["Titanio claro | borde", "#8e9399", .78, .30],
  ["Grafito | garganta", "#24292c", .60, .42],
];
const batches = colors.map(() => ({ vertices: [], indices: [] }));
function add(batch, points, faces) {
  const b=batches[batch], start=b.vertices.length/3;
  for (const p of points) b.vertices.push(...p.toArray());
  for (const f of faces) for (let j=1;j<f.length-1;j++) b.indices.push(start+f[0],start+f[j],start+f[j+1]);
}
function addGeometry(batch, geometry, matrix) {
  const pos=geometry.attributes.position, idx=geometry.index;
  const points=Array.from({length:pos.count},(_,i)=>new THREE.Vector3().fromBufferAttribute(pos,i).applyMatrix4(matrix));
  const faces=[];
  for (let i=0;i<(idx ? idx.count : pos.count);i+=3) faces.push([0,1,2].map(j=>idx ? idx.getX(i+j) : i+j));
  add(batch,points,faces); geometry.dispose();
}
function rod(batch,a,b,r) {
  const d=b.clone().sub(a), length=d.length();
  if (length < .0001) return;
  const q=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),d.normalize());
  const m=new THREE.Matrix4().compose(a.clone().lerp(b,.5),q,new THREE.Vector3(1,1,1));
  addGeometry(batch,new THREE.CylinderGeometry(r,r,length,8),m);
}
function panel(poly, sample, label) {
  const pts=poly.map(p=>new THREE.Vector2(...p));
  const center=pts.reduce((a,p)=>a.add(p),new THREE.Vector2()).multiplyScalar(1/pts.length);
  const edge=[];
  for (let i=0;i<pts.length;i++) {
    const a=pts[i],b=pts[(i+1)%pts.length], count=Math.max(2,Math.ceil(a.distanceTo(b)/.12));
    for (let j=0;j<count;j++) edge.push(a.clone().lerp(b,j/count));
  }
  // Constant-width seams and a shallow bevel, sampled on the actual skin.
  const rings=[[],[],[],[]];
  for (const p of edge) {
    const inward=center.clone().sub(p).normalize();
    for (const [i,offset,height] of [[0,0,.014],[1,.012,.014],[2,.022,.022],[3,.032,.024]]) {
      const q=p.clone().addScaledVector(inward,offset), hit=sample(q.x,q.y,height);
      if (!hit) return false;
      rings[i].push(hit);
    }
  }
  const n=edge.length;
  const faces=Array.from({length:n},(_,i)=>[i,(i+1)%n,(i+1)%n+n,i+n]);
  for (let i=0;i<3;i++) add([1,2,0][i],[...rings[i],...rings[i+1]],faces);
  return true;
}

let panels=0;
const dorsal=[
  [[.10,4.05],[.58,4.05],[.80,3.65],[.77,2.10],[.18,1.92],[.10,2.12]],
  [[.12,1.67],[.76,1.83],[.87,.20],[.70,-1.48],[.14,-1.78]],
  [[.13,-2.02],[.70,-1.80],[.80,-3.65],[.64,-4.56],[.15,-4.70]],
  [[.16,-4.96],[.67,-4.82],[1.10,-6.15],[1.08,-7.92],[.18,-8.30]],
  [[1.15,-5.74],[1.92,-6.17],[2.56,-7.18],[2.52,-8.13],[1.24,-8.18]],
];
for (const s of [-1,1]) {
  for (const outline of dorsal) if (panel(outline.map(([x,z])=>[s*x,z]),top,"dorsal")) panels++;
  const flank=(z,y,h)=>side(s,z,y,h,0,2.30);
  for (const outline of [
    [[4.75,1.60],[4.75,2.53],[4.30,2.95],[2.38,3.10],[1.84,2.64],[1.86,1.64]],
    [[1.60,1.72],[1.60,2.90],[.91,3.20],[-1.12,3.36],[-2.48,3.14],[-2.48,2.55],[-.30,1.89]],
    [[-4.75,2.99],[-4.75,3.29],[-5.45,3.51],[-8.32,3.31],[-8.40,3.15],[-6.10,3.06]],
  ]) if (panel(outline,flank,"flank")) panels++;
  const nacelle=(z,y,h)=>side(s,z,y,h,2.20,4.10);
  for (const outline of [
    [[2.47,.66],[2.47,1.40],[2.08,1.66],[.47,1.60],[.20,1.35],[.20,.66]],
    [[-.05,.64],[-.05,1.55],[-1.58,1.53],[-2.25,1.28],[-2.27,.72],[-1.81,.59]],
  ]) if (panel(outline,nacelle,"nacelle")) panels++;
}

// Trace the actual glazing boundaries, rather than placing a separate canopy pod.
for (const name of ["Casco_JOSIDIA03_13","Casco_JOSIDIA03_14"]) {
  const pane=asset.scene.getObjectByName(name), g=pane.geometry, pos=g.attributes.position, idx=g.index;
  const vertices=Array.from({length:pos.count},(_,i)=>new THREE.Vector3().fromBufferAttribute(pos,i).applyMatrix4(pane.matrixWorld));
  const keys=vertices.map(p=>p.toArray().map(n=>Math.round(n*10000)).join(",")), edges=new Map();
  for (let i=0;i<(idx?idx.count:pos.count);i+=3) {
    const f=[0,1,2].map(j=>idx?idx.getX(i+j):i+j);
    for (let j=0;j<3;j++) {
      const a=f[j],b=f[(j+1)%3],key=[keys[a],keys[b]].sort().join("|");
      if (keys[a]===keys[b]) continue;
      const e=edges.get(key); if (e) e.count++; else edges.set(key,{a,b,count:1});
    }
  }
  for (const {a,b,count} of edges.values()) if (count===1 && vertices[a].distanceTo(vertices[b])>.06)
    rod(1,vertices[a],vertices[b],.035);
}

// Recessed hexagonal intake faces, with chamfered lips and vertical vanes.
for (const s of [-1,1]) {
  const outline=[[2.02,.43],[2.02,1.49],[2.33,1.81],[3.59,1.68],[4.00,1.13],[3.56,.24]];
  const center=[2.97,1.03];
  const ring=(scale,z)=>outline.map(([x,y])=>new THREE.Vector3(s*(center[0]+(x-center[0])*scale),center[1]+(y-center[1])*scale,z));
  const rings=[ring(1,5.34),ring(1,6.03),ring(.94,6.10),ring(.83,6.10),ring(.79,6.02)];
  const faces=outline.map((_,i)=>[i,(i+1)%6,(i+1)%6+6,i+6]);
  for (let i=0;i<4;i++) add([0,3,3,4][i],[...rings[i],...rings[i+1]],faces);
  add(4,rings[4],[[0,1,2,3,4,5]]);
  const inner=outline.map(([x,y])=>[center[0]+(x-center[0])*.75,center[1]+(y-center[1])*.75]);
  for (let x=2.30;x<3.75;x+=.095) {
    const hits=[];
    for (let i=0;i<inner.length;i++) {
      const [a,b]=[inner[i],inner[(i+1)%inner.length]];
      if ((x>=Math.min(a[0],b[0])) && (x<Math.max(a[0],b[0]))) hits.push(a[1]+(b[1]-a[1])*(x-a[0])/(b[0]-a[0]));
    }
    if (hits.length===2) rod(1,new THREE.Vector3(s*x,Math.min(...hits),6.035),new THREE.Vector3(s*x,Math.max(...hits),6.035),.018);
  }
}

// Layered propulsion lips and internal ribs, located at the existing outlets.
const outlets=[[-.7,2.8,-9.13,.34,.31],[.7,2.8,-9.13,.34,.31],
  [-2.92,.9,-3.02,.36,.45],[2.92,.9,-3.02,.36,.45]];
for (const [x,y,z,rx,ry] of outlets) {
  const ring=(factor,depth)=>Array.from({length:48},(_,i)=>{
    const a=i*Math.PI*2/48; return new THREE.Vector3(x+rx*factor*Math.cos(a),y+ry*factor*Math.sin(a),z+depth);
  });
  const rings=[ring(1.16,.025),ring(1.12,-.045),ring(.94,-.065),ring(.83,.025),ring(.77,.22)];
  for (let r=0;r<4;r++) add(r<2?3:4,[...rings[r],...rings[r+1]],
    Array.from({length:48},(_,i)=>[i,(i+1)%48,(i+1)%48+48,i+48]));
  add(4,ring(.79,-.055),[Array.from({length:48},(_,i)=>i)]);
  for (let i=0;i<16;i++) {
    const a=i*Math.PI*2/16;
    const p=(r,angle,d)=>new THREE.Vector3(x+rx*r*Math.cos(angle),y+ry*r*Math.sin(angle),z+d);
    add(3,[p(.80,a,.04),p(.80,a+.045,.04),p(.66,a+.07,.19),p(.66,a+.03,.19)],[[0,1,2,3]]);
  }
}

// Solid, rounded telemetry probes below the nose; no hollow barrel geometry.
for (const s of [-1,1]) {
  const x=s*.46, base=new THREE.Vector3(x,-.72,8.38), tip=new THREE.Vector3(x,-.72,10.12);
  rod(3,base,new THREE.Vector3(x,-.72,8.82),.105);
  rod(4,new THREE.Vector3(x,-.72,8.72),new THREE.Vector3(x,-.72,8.96),.073);
  rod(3,new THREE.Vector3(x,-.72,8.91),tip,.034);
  addGeometry(3,new THREE.SphereGeometry(.043,12,8),new THREE.Matrix4().makeTranslation(...tip.toArray()));
}

// Preserve the original GLB and append standard glTF primitives and buffers.
const parts=[bin]; let offset=bin.length;
function view(array, target) {
  const data=Buffer.from(array.buffer,array.byteOffset,array.byteLength);
  const pad=(4-offset%4)%4; if (pad) { parts.push(Buffer.alloc(pad)); offset+=pad; }
  const id=doc.bufferViews.push({buffer:0,byteOffset:offset,byteLength:data.length,target})-1;
  parts.push(data); offset+=data.length; return id;
}
for (let i=0;i<batches.length;i++) {
  const batch=batches[i]; if (!batch.indices.length) continue;
  const g=new THREE.BufferGeometry();
  g.setAttribute("position",new THREE.Float32BufferAttribute(batch.vertices,3));
  g.setIndex(batch.indices); g.computeVertexNormals(); g.computeBoundingBox();
  const position=view(g.attributes.position.array,34962), normal=view(g.attributes.normal.array,34962);
  const indices=view(new Uint32Array(batch.indices),34963);
  const p=doc.accessors.push({bufferView:position,componentType:5126,count:g.attributes.position.count,type:"VEC3",
    min:g.boundingBox.min.toArray(),max:g.boundingBox.max.toArray()})-1;
  const n=doc.accessors.push({bufferView:normal,componentType:5126,count:g.attributes.normal.count,type:"VEC3"})-1;
  const ix=doc.accessors.push({bufferView:indices,componentType:5125,count:batch.indices.length,type:"SCALAR"})-1;
  const [name,hex,metalness,roughness]=colors[i], c=new THREE.Color(hex);
  const material=doc.materials.push({name:`Exterior v4 | ${name}`,doubleSided:true,
    pbrMetallicRoughness:{baseColorFactor:[c.r,c.g,c.b,1],metallicFactor:metalness,roughnessFactor:roughness}})-1;
  const mesh=doc.meshes.push({name:`Exterior v4 | ${name}`,primitives:[{attributes:{POSITION:p,NORMAL:n},indices:ix,material}]})-1;
  const node=doc.nodes.push({name:`Exterior v4 | ${name}`,mesh})-1;
  doc.scenes[doc.scene || 0].nodes.push(node); g.dispose();
}
const padding=(4-offset%4)%4; if (padding) {parts.push(Buffer.alloc(padding)); offset+=padding;}
doc.buffers[0].byteLength=offset;
const json=Buffer.from(JSON.stringify(doc)), jsonPad=(4-json.length%4)%4;
const jsonChunk=Buffer.concat([json,Buffer.alloc(jsonPad,0x20)]), binary=Buffer.concat(parts);
const header=Buffer.alloc(12), jh=Buffer.alloc(8), bh=Buffer.alloc(8);
header.writeUInt32LE(0x46546c67,0); header.writeUInt32LE(2,4);
header.writeUInt32LE(12+8+jsonChunk.length+8+binary.length,8);
jh.writeUInt32LE(jsonChunk.length,0); jh.writeUInt32LE(0x4e4f534a,4);
bh.writeUInt32LE(binary.length,0); bh.writeUInt32LE(0x004e4942,4);
await fs.writeFile(output,Buffer.concat([header,jh,jsonChunk,bh,binary]));
console.log(`Exterior saved: ${output}; ${panels} conforming panels`);
