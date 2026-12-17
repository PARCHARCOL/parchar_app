/* Copyright (c) JOSIDIA. Parchar source attribution. */
import fs from 'node:fs';

const [input='public/models/josidia03-exterior-v4.glb',output='public/models/josidia03-cabin-v5.glb']=process.argv.slice(2);
const src=fs.readFileSync(input), jl=src.readUInt32LE(12), doc=JSON.parse(src.subarray(20,20+jl));
const bh=20+jl, original=src.subarray(bh+8,bh+8+src.readUInt32LE(bh));
const hullMaterial=doc.meshes[0].primitives[7].material;
let chunks=[original], offset=original.length;
function append(array,target) {
  const pad=(4-offset%4)%4;if(pad){chunks.push(Buffer.alloc(pad));offset+=pad;}
  const data=Buffer.from(array.buffer,array.byteOffset,array.byteLength);
  const id=doc.bufferViews.push({buffer:0,byteOffset:offset,byteLength:data.length,target})-1;
  chunks.push(data);offset+=data.length;return id;
}
function read(id) {
  const a=doc.accessors[id],v=doc.bufferViews[a.bufferView], start=(v.byteOffset||0)+(a.byteOffset||0);
  const size={5123:2,5125:4,5126:4}[a.componentType], n={SCALAR:1,VEC3:3}[a.type];
  if(!size||!n)throw new Error('Unsupported accessor');
  return Array.from({length:a.count},(_,i)=>Array.from({length:n},(_,j)=>{
    const p=start+i*(v.byteStride||size*n)+j*size;
    return a.componentType===5126?original.readFloatLE(p):size===2?original.readUInt16LE(p):original.readUInt32LE(p);
  }));
}
function addGeometry(positions,normals,indices,material) {
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
  positions.forEach((x,i)=>{min[i%3]=Math.min(min[i%3],x);max[i%3]=Math.max(max[i%3],x);});
  const p=doc.accessors.push({bufferView:append(new Float32Array(positions),34962),componentType:5126,count:positions.length/3,type:'VEC3',min,max})-1;
  const n=doc.accessors.push({bufferView:append(new Float32Array(normals),34962),componentType:5126,count:normals.length/3,type:'VEC3'})-1;
  const ix=doc.accessors.push({bufferView:append(new Uint32Array(indices),34963),componentType:5125,count:indices.length,type:'SCALAR'})-1;
  return {attributes:{POSITION:p,NORMAL:n},indices:ix,material};
}
function split(poly,dist) {
  const inside=[],outside=[];
  for(let i=0;i<poly.length;i++){
    const a=poly[i],b=poly[(i+1)%poly.length], da=dist(a),db=dist(b);
    (da>=0?inside:outside).push(a);
    if((da>=0)!==(db>=0)){
      const t=da/(da-db),p=Array.from({length:6},(_,j)=>a[j]+(b[j]-a[j])*t);p.push(-1);
      inside.push(p);outside.push(p);
    }
  }
  return [inside,outside];
}
// Remove the old central nose, keeping the nacelles and landing gear intact.
for(let mi=0;mi<doc.meshes.length;mi++) {
  if(mi===1)continue;
  for(const prim of doc.meshes[mi].primitives){
    const p=read(prim.attributes.POSITION),n=read(prim.attributes.NORMAL),ix=read(prim.indices).flat();
    const verts=p.map((v,i)=>[...v,...n[i],i]);
    const positions=[],normals=[],indices=[],map=new Map();
    function vertex(v){
      if(v[6]>=0 && map.has(v[6]))return map.get(v[6]);
      const id=positions.length/3, l=Math.hypot(v[3],v[4],v[5])||1;
      positions.push(...v.slice(0,3));normals.push(v[3]/l,v[4]/l,v[5]/l);
      if(v[6]>=0)map.set(v[6],id);return id;
    }
    function emit(poly){for(let j=1;j+1<poly.length;j++)indices.push(vertex(poly[0]),vertex(poly[j]),vertex(poly[j+1]));}
    const planes=[v=>v[2]-4.92,v=>v[0]+1.95,v=>1.95-v[0]];
    for(let i=0;i<ix.length;i+=3){
      let poly=[verts[ix[i]],verts[ix[i+1]],verts[ix[i+2]]];
      if(poly.every(v=>v[2]<4.92)||poly.every(v=>v[0]<-1.95)||poly.every(v=>v[0]>1.95)){emit(poly);continue;}
      for(const plane of planes){if(poly.length<3)break;const [inside,outside]=split(poly,plane);emit(outside);poly=inside;}
    }
    if(!indices.length){prim._removed=true;continue;}
    Object.assign(prim,addGeometry(positions,normals,indices,prim.material));
  }
}

// Longitudinal stations: z, half-width, keel height, roof height.
const stations=[
  [4.76,1.84,-.19,3.18],[5.35,1.81,-.19,3.12],[6.10,1.71,-.19,2.96],
  [6.85,1.55,-.18,2.72],[7.50,1.35,-.16,2.36],[8.05,1.14,-.13,1.95],
  [8.55,.96,-.10,1.49],[8.89,.78,-.03,1.10],[9.04,.55,.06,.91],[9.10,.43,.16,.78],
];
function station(z,k){
  let i=0;while(i<stations.length-2 && z>stations[i+1][0])i++;
  const a=stations[i],b=stations[i+1],h=b[0]-a[0],t=Math.max(0,Math.min(1,(z-a[0])/h));
  const slope=j=>{
    if(j===0)return (stations[1][k]-stations[0][k])/(stations[1][0]-stations[0][0]);
    if(j===stations.length-1)return (stations[j][k]-stations[j-1][k])/(stations[j][0]-stations[j-1][0]);
    const l=(stations[j][k]-stations[j-1][k])/(stations[j][0]-stations[j-1][0]);
    const r=(stations[j+1][k]-stations[j][k])/(stations[j+1][0]-stations[j][0]);
    return l*r<=0?0:2*l*r/(l+r);
  };
  return (2*t**3-3*t*t+1)*a[k]+(t**3-2*t*t+t)*h*slope(i)+(-2*t**3+3*t*t)*b[k]+(t**3-t*t)*h*slope(i+1);
}
const half=[[0,1],[.43,.995],[.66,.91],[.84,.74],[.97,.49],[1,.29],[.94,.10],[.62,.01],[0,0]];
const ring=[...half,...half.slice(1,-1).reverse().map(([x,y])=>[-x,y])];
function section(u){
  const m=ring.length, v=((u%m)+m)%m,i=Math.floor(v),t=v-i;
  return [0,1].map(k=>{
    const a=ring[(i+m-1)%m][k],b=ring[i][k],c=ring[(i+1)%m][k],d=ring[(i+2)%m][k];
    return .5*((2*b)+(-a+c)*t+(2*a-5*b+4*c-d)*t*t+(-a+3*b-3*c+d)*t*t*t);
  });
}
function point(z,u){const [x,y]=section(u),w=station(z,1),lo=station(z,2),hi=station(z,3);return [x*w,lo+y*(hi-lo),z];}
function normal(z,u){
  const a=point(Math.max(4.76,z-.0001),u),b=point(Math.min(9.10,z+.0001),u);
  const c=point(z,u-.0001),d=point(z,u+.0001),v=b.map((x,i)=>x-a[i]),w=d.map((x,i)=>x-c[i]);
  const n=[v[1]*w[2]-v[2]*w[1],v[2]*w[0]-v[0]*w[2],v[0]*w[1]-v[1]*w[0]],l=Math.hypot(...n)||1;
  return n.map(x=>x/l);
}
function patch(z0,z1,limits,nz,nu,lift,mat){
  const p=[],n=[],ix=[];
  for(let i=0;i<=nz;i++)for(let j=0;j<=nu;j++){
    const t=i/nz,z=z0+(z1-z0)*t,[a,b]=limits(t),u=a+(b-a)*j/nu;
    const v=point(z,u),nor=normal(z,u);p.push(...v.map((x,k)=>x+nor[k]*lift));n.push(...nor);
    if(i<nz&&j<nu){const k=i*(nu+1)+j,s=nu+1;ix.push(k,k+s,k+1,k+s,k+s+1,k+1);}
  }
  return addGeometry(p,n,ix,mat);
}
for(const m of doc.meshes)m.primitives=m.primitives.filter(p=>!p._removed);
const hull=hullMaterial;
const glass=doc.materials.findIndex(m=>/vidrio blindado oliva/i.test(m.name));
if(glass<0)throw new Error('Glass material not found');
const frame=doc.materials.push({name:'Cabina | marco grafito',doubleSided:true,pbrMetallicRoughness:{baseColorFactor:[.035,.038,.042,1],metallicFactor:.65,roughnessFactor:.32}})-1;
const primitives=[patch(4.76,9.10,()=>[0,16],100,128,0,hull)];
function face(points,normal,material){
  const p=points.flat(), n=points.flatMap(()=>normal), ix=[];
  for(let i=1;i+1<points.length;i++)ix.push(0,i,i+1);
  return addGeometry(p,n,ix,material);
}
const cap=Array.from({length:128},(_,i)=>point(9.10,(127-i)*16/128));
primitives.push(face(cap,[0,0,1],hull));
const sensor=(w,h,z)=>[[-w*.75,.47+h,z],[-w,.47+h*.6,z],[-w,.47-h*.6,z],[-w*.75,.47-h,z],
  [w*.75,.47-h,z],[w,.47-h*.6,z],[w,.47+h*.6,z],[w*.75,.47+h,z]];
primitives.push(face(sensor(.27,.15,9.108),[0,0,1],frame));
primitives.push(face(sensor(.21,.105,9.112),[0,0,1],glass));

// A shallow ventral fairing joins the new keel to the existing landing strut.
function fairing(){
  const p=[],n=[],ix=[],rows=24,cols=48;
  for(let i=0;i<=rows;i++)for(let j=0;j<=cols;j++){
    const t=i/rows,z=7.35+1.48*t, a=j*2*Math.PI/cols;
    const taper=Math.pow(Math.sin(Math.PI*t),.45), x=.48*taper*Math.cos(a), y=-.32+.50*taper*Math.sin(a);
    p.push(x,y,z);const len=Math.hypot(Math.cos(a)/.48,Math.sin(a)/.50);
    n.push(Math.cos(a)/.48/len,Math.sin(a)/.50/len,0);
    if(i<rows&&j<cols){const k=i*(cols+1)+j,s=cols+1;ix.push(k,k+1,k+s,k+s,k+1,k+s+1);}
  }
  return addGeometry(p,n,ix,frame);
}
primitives.push(fairing());
function pane(z0,z1,a,b,taper=0){
  const edge=t=>{const v=Math.min(t,1-t)/.09;return v>=1?0:(1-v)*(1-v)*.20;};
  const lim=t=>{const e=edge(t);return [a+e+(a<0?taper*t:0),b-e-(b>0?taper*t:0)];};
  primitives.push(patch(z0,z1,lim,36,16,.012,frame));
  const inner=t=>{const e=edge(t)*.8;return [a+.12+e+(a<0?taper*t:0),b-.12-e-(b>0?taper*t:0)];};
  primitives.push(patch(z0+.065,z1-.065,inner,36,16,.023,glass));
}
pane(6.62,8.66,-1.10,1.10);
pane(5.33,6.53,-.95,.95);
for(const s of [-1,1]){
  const a=s>0?1.32:-3.55,b=s>0?3.55:-1.32;
  pane(5.24,6.53,a,b);pane(6.63,8.48,a,b,.30);
}
const mesh=doc.meshes.push({name:'Cabina reconstruida por secciones',primitives})-1;
const node=doc.nodes.push({name:'Cabina reconstruida por secciones',mesh})-1;doc.scenes[doc.scene||0].nodes.push(node);

// Compact unused source accessors and buffer views to keep the mobile asset bounded.
const used=new Set();for(const m of doc.meshes)for(const p of m.primitives){used.add(p.indices);for(const a of Object.values(p.attributes))used.add(a);}
const assembled=Buffer.concat(chunks);
const accessors=[],amap=new Map(),views=[],vmap=new Map(),packed=[];let pos=0;
function remap(id){
  if(amap.has(id))return amap.get(id);
  const a={...doc.accessors[id]}, old=a.bufferView;
  if(!vmap.has(old)){
    const v=doc.bufferViews[old], data=assembled.subarray(v.byteOffset||0,(v.byteOffset||0)+v.byteLength);
    const pad=(4-pos%4)%4;if(pad){packed.push(Buffer.alloc(pad));pos+=pad;}
    const vi=views.push({...v,buffer:0,byteOffset:pos})-1;vmap.set(old,vi);packed.push(data);pos+=data.length;
  }
  a.bufferView=vmap.get(old);const next=accessors.push(a)-1;amap.set(id,next);return next;
}
for(const m of doc.meshes)for(const p of m.primitives){p.indices=remap(p.indices);for(const k of Object.keys(p.attributes))p.attributes[k]=remap(p.attributes[k]);}
doc.accessors=accessors;doc.bufferViews=views;
const pad=(4-pos%4)%4;if(pad){packed.push(Buffer.alloc(pad));pos+=pad;}doc.buffers[0].byteLength=pos;
const json=Buffer.from(JSON.stringify(doc)),jp=(4-json.length%4)%4,j=Buffer.concat([json,Buffer.alloc(jp,32)]),bin=Buffer.concat(packed);
const h=Buffer.alloc(12),jh=Buffer.alloc(8),b=Buffer.alloc(8);
h.writeUInt32LE(0x46546c67);h.writeUInt32LE(2,4);h.writeUInt32LE(28+j.length+bin.length,8);
jh.writeUInt32LE(j.length);jh.writeUInt32LE(0x4e4f534a,4);b.writeUInt32LE(bin.length);b.writeUInt32LE(0x004e4942,4);
fs.writeFileSync(output,Buffer.concat([h,jh,j,b,bin]));console.log(`Rebuilt cabin: ${output} (${Math.round((28+j.length+bin.length)/1024)} KiB)`);
