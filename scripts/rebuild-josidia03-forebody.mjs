/* Copyright (c) JOSIDIA. Parchar source attribution. */
import fs from 'node:fs';

const [input='public/models/josidia03-exterior-v4.glb',output='public/models/josidia03-forebody-v6.glb']=process.argv.slice(2);
const src=fs.readFileSync(input), jsonLength=src.readUInt32LE(12);
const doc=JSON.parse(src.subarray(20,20+jsonLength));
const binHeader=20+jsonLength, original=src.subarray(binHeader+8,binHeader+8+src.readUInt32LE(binHeader));
const chunks=[original];let offset=original.length;
function append(array,target){
  const pad=(4-offset%4)%4;if(pad){chunks.push(Buffer.alloc(pad));offset+=pad;}
  const bytes=Buffer.from(array.buffer,array.byteOffset,array.byteLength);
  const id=doc.bufferViews.push({buffer:0,byteOffset:offset,byteLength:bytes.length,target})-1;
  chunks.push(bytes);offset+=bytes.length;return id;
}
function read(id){
  const a=doc.accessors[id],v=doc.bufferViews[a.bufferView],base=(v.byteOffset||0)+(a.byteOffset||0);
  const size={5123:2,5125:4,5126:4}[a.componentType],n={SCALAR:1,VEC3:3}[a.type];
  if(!size||!n)throw new Error('Unsupported accessor');
  return Array.from({length:a.count},(_,i)=>Array.from({length:n},(_,j)=>{
    const p=base+i*(v.byteStride||size*n)+j*size;
    return a.componentType===5126?original.readFloatLE(p):size===2?original.readUInt16LE(p):original.readUInt32LE(p);
  }));
}
function geometry(p,n,ix,material){
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
  p.forEach((v,i)=>{min[i%3]=Math.min(min[i%3],v);max[i%3]=Math.max(max[i%3],v);});
  const position=doc.accessors.push({bufferView:append(new Float32Array(p),34962),componentType:5126,count:p.length/3,type:'VEC3',min,max})-1;
  const normal=doc.accessors.push({bufferView:append(new Float32Array(n),34962),componentType:5126,count:n.length/3,type:'VEC3'})-1;
  const indices=doc.accessors.push({bufferView:append(new Uint32Array(ix),34963),componentType:5125,count:ix.length,type:'SCALAR'})-1;
  return {attributes:{POSITION:position,NORMAL:normal},indices,material};
}
function split(poly,dist){
  const inside=[],outside=[];
  for(let i=0;i<poly.length;i++){
    const a=poly[i],b=poly[(i+1)%poly.length],da=dist(a),db=dist(b);
    (da>=0?inside:outside).push(a);
    if((da>=0)!==(db>=0)){
      const t=da/(da-db),v=a.slice(0,6).map((x,k)=>x+(b[k]-x)*t);v.push(-1);
      inside.push(v);outside.push(v);
    }
  }
  return [inside,outside];
}
// Project a small number of broad plate joints onto the original dorsal skin.
const roofBins=new Map(),cell=.35;
const binKey=(x,z)=>Math.floor(x/cell)+','+Math.floor(z/cell);
for(const prim of doc.meshes[0].primitives.filter(p=>p.material===7)){
  const p=read(prim.attributes.POSITION),ix=read(prim.indices).flat();
  for(let i=0;i<ix.length;i+=3){
    const t=ix.slice(i,i+3).map(j=>p[j]);
    if(Math.max(...t.map(v=>v[1]))<2.4)continue;
    const minX=Math.min(...t.map(v=>v[0])),maxX=Math.max(...t.map(v=>v[0]));
    const minZ=Math.min(...t.map(v=>v[2])),maxZ=Math.max(...t.map(v=>v[2]));
    if(minX>1.3||maxX< -1.3||minZ>4.5||maxZ< -8)continue;
    for(let x=Math.floor(minX/cell);x<=Math.floor(maxX/cell);x++)
      for(let z=Math.floor(minZ/cell);z<=Math.floor(maxZ/cell);z++){
        const key=x+','+z;if(!roofBins.has(key))roofBins.set(key,[]);roofBins.get(key).push(t);
      }
  }
}
function roofHeight(x,z){
  let y=-Infinity;
  for(const [a,b,c] of roofBins.get(binKey(x,z))||[]){
    const bx=b[0]-a[0],bz=b[2]-a[2],cx=c[0]-a[0],cz=c[2]-a[2],det=bx*cz-bz*cx;
    if(Math.abs(det)<1e-9)continue;
    const u=((x-a[0])*cz-(z-a[2])*cx)/det,v=(bx*(z-a[2])-bz*(x-a[0]))/det;
    if(u>=0&&v>=0&&u+v<=1)y=Math.max(y,a[1]+u*(b[1]-a[1])+v*(c[1]-a[1]));
  }
  return y;
}
// Replace only the center forebody; retain the surrounding nacelles and the separate gear.
for(let mi=0;mi<doc.meshes.length;mi++){
  if(mi===1)continue;
  for(const prim of doc.meshes[mi].primitives){
    const p=read(prim.attributes.POSITION),n=read(prim.attributes.NORMAL),ix=read(prim.indices).flat();
    const verts=p.map((v,i)=>[...v,...n[i],i]),out=[],norm=[],idx=[],map=new Map();
    function vertex(v){
      if(v[6]>=0&&map.has(v[6]))return map.get(v[6]);
      const id=out.length/3,l=Math.hypot(v[3],v[4],v[5])||1;
      out.push(...v.slice(0,3));norm.push(v[3]/l,v[4]/l,v[5]/l);
      if(v[6]>=0)map.set(v[6],id);return id;
    }
    function raw(poly){for(let j=1;j+1<poly.length;j++)idx.push(vertex(poly[0]),vertex(poly[j]),vertex(poly[j+1]));}
    const oldJoint=[3,4,20,21].includes(prim.material);
    function emit(poly){
      if(!oldJoint){raw(poly);return;}
      const roof=[v=>v[1]-2.45,v=>v[2]+8,v=>4.5-v[2],v=>v[0]+1.3,v=>1.3-v[0]];
      for(const plane of roof){if(poly.length<3)break;const [inside,outside]=split(poly,plane);raw(outside);poly=inside;}
    }
    const planes=[v=>v[2]-4.72,v=>v[0]+1.88,v=>1.88-v[0]];
    for(let i=0;i<ix.length;i+=3){
      let poly=[verts[ix[i]],verts[ix[i+1]],verts[ix[i+2]]];
      if(poly.every(v=>v[2]<4.72)||poly.every(v=>v[0]<-1.88)||poly.every(v=>v[0]>1.88)){emit(poly);continue;}
      for(const plane of planes){if(poly.length<3)break;const [inside,outside]=split(poly,plane);emit(outside);poly=inside;}
    }
    if(!idx.length){prim._removed=true;continue;}
    Object.assign(prim,geometry(out,norm,idx,prim.material));
  }
}
for(const m of doc.meshes)m.primitives=m.primitives.filter(p=>!p._removed);
const hull=doc.meshes[0].primitives.find(p=>p.material===7)?.material ?? 7;
function material(name,color,metal,rough){
  return doc.materials.push({name,doubleSided:true,pbrMetallicRoughness:{baseColorFactor:[...color,1],metallicFactor:metal,roughnessFactor:rough}})-1;
}
const graphite=material('Cabina | grafito estructural',[.033,.038,.043],.62,.38);
const rim=material('Cabina | marco metalico',[.28,.30,.32],.75,.34);
const glass=material('Cabina | cristal ahumado',[.075,.085,.086],.48,.24);
const dark=material('Entradas | interior',[.013,.017,.019],.35,.49);
// z, half-width, crown, shoulder, keel. The shoulder drops steeply at the intake.
const stations=[
  [4.55,1.83,3.21,3.04,-.17],[5.35,1.82,3.19,3.12,-.17],
  [6.10,1.79,3.12,3.12,-.17],[6.38,1.77,3.06,3.10,-.17],
  [6.95,1.69,2.85,2.42,-.16],[7.30,1.20,2.60,1.57,-.15],
  [7.75,1.08,2.24,1.34,-.14],[8.20,.96,1.86,1.10,-.12],
  [8.60,.84,1.55,.93,-.08],[8.90,.71,1.25,.78,-.01],
  [9.08,.59,.96,.65,.10],[9.16,.48,.80,.56,.23]
];
function station(z,k){
  let i=0;while(i<stations.length-2&&z>stations[i+1][0])i++;
  const a=stations[i],b=stations[i+1],h=b[0]-a[0],t=Math.max(0,Math.min(1,(z-a[0])/h));
  function slope(j){
    if(j===0)return (stations[1][k]-stations[0][k])/(stations[1][0]-stations[0][0]);
    if(j===stations.length-1)return (stations[j][k]-stations[j-1][k])/(stations[j][0]-stations[j-1][0]);
    const l=(stations[j][k]-stations[j-1][k])/(stations[j][0]-stations[j-1][0]);
    const r=(stations[j+1][k]-stations[j][k])/(stations[j+1][0]-stations[j][0]);
    return l*r<=0?0:2*l*r/(l+r);
  }
  return (2*t**3-3*t*t+1)*a[k]+(t**3-2*t*t+t)*h*slope(i)+(-2*t**3+3*t*t)*b[k]+(t**3-t*t)*h*slope(i+1);
}
const halfCount=13,ringCount=halfCount*2;
function point(z,u){
  const w=station(z,1),h=station(z,2),sh=station(z,3),lo=station(z,4);
  const c=Math.min(.76,w*.74),f=Math.min(1,(h-lo)/1.8);
  const half=[[0,h],[c*.53,h-.008*f],[c*.88,h-.035*f],[c,h-.085*f],
    [c+.015*w,h-.35*f],[c+.035*w,sh+.08*f],[w*.91,sh-.018*f],
    [w*.98,sh-.13*f],[w,lo+(sh-lo)*.64],[w*.97,lo+(sh-lo)*.32],
    [w*.85,lo+(sh-lo)*.12],[w*.62,lo+.025*f],[w*.32,lo],[0,lo]];
  const ring=[...half,...half.slice(1,-1).reverse().map(([x,y])=>[-x,y])];
  const m=ring.length,v=((u%m)+m)%m,i=Math.floor(v),t=v-i;
  const xy=[0,1].map(k=>{
    const a=ring[(i+m-1)%m][k],b=ring[i][k],c=ring[(i+1)%m][k],d=ring[(i+2)%m][k];
    return .5*(2*b+(-a+c)*t+(2*a-5*b+4*c-d)*t*t+(-a+3*b-3*c+d)*t**3);
  });
  return [xy[0],xy[1],z];
}
function normal(z,u){
  const a=point(Math.max(4.55,z-.0001),u),b=point(Math.min(9.16,z+.0001),u);
  const c=point(z,u-.0001),d=point(z,u+.0001),v=b.map((x,k)=>x-a[k]),w=d.map((x,k)=>x-c[k]);
  const n=[v[1]*w[2]-v[2]*w[1],v[2]*w[0]-v[0]*w[2],v[0]*w[1]-v[1]*w[0]],l=Math.hypot(...n)||1;
  return n.map(x=>x/l);
}
function patch(z0,z1,limits,nz,nu,lift,mat){
  const p=[],n=[],ix=[];
  for(let i=0;i<=nz;i++)for(let j=0;j<=nu;j++){
    const t=i/nz,z=z0+(z1-z0)*t,[a,b]=limits(t),u=a+(b-a)*j/nu;
    const v=point(z,u),q=normal(z,u);p.push(...v.map((x,k)=>x+q[k]*lift));n.push(...q);
    if(i<nz&&j<nu){const k=i*(nu+1)+j,s=nu+1;ix.push(k,k+s,k+1,k+s,k+s+1,k+1);}
  }
  return geometry(p,n,ix,mat);
}
const primitives=[patch(4.55,9.16,()=>[0,ringCount],120,224,0,hull)];
const roofJoint=material('Fuselaje | union de placas',[.075,.047,.023],.3,.58);
function roofLine(path){
  const p=[],n=[],ix=[],width=.014;
  for(let k=0;k+1<path.length;k++){
    const [ax,az]=path[k],[bx,bz]=path[k+1],dx=bx-ax,dz=bz-az,len=Math.hypot(dx,dz);
    const steps=Math.ceil(len/.045),ox=-dz/len*width/2,oz=dx/len*width/2;
    for(let i=0;i<steps;i++){
      const corners=[];
      for(const t of [i/steps,(i+1)/steps])for(const s of [-1,1]){
        const x=ax+dx*t+s*ox,z=az+dz*t+s*oz,y=roofHeight(x,z);
        corners.push([x,y,z]);
      }
      if(corners.some(v=>!Number.isFinite(v[1])||v[1]<2.45))continue;
      const base=p.length/3;
      for(const [x,y,z] of corners){p.push(x,y+.012,z);n.push(0,1,0);}
      ix.push(base,base+1,base+2,base+1,base+3,base+2);
    }
  }
  if(ix.length)primitives.push(geometry(p,n,ix,roofJoint));
}
for(const s of [-1,1]){
  roofLine([[s*.52,4.4],[s*.52,1.6],[s*.38,.7],[s*.38,-3.6],[s*.68,-4.6],[s*.68,-7.7]]);
  for(const z of [3.1,1.0,-1.8,-4.7,-6.6])
    roofLine([[s*.57,z],[s*.91,z-.12],[s*1.24,z-.12]]);
}
const cap=Array.from({length:224},(_,i)=>point(9.16,(223-i)*ringCount/224));
const capIx=[];for(let i=1;i+1<cap.length;i++)capIx.push(0,i,i+1);
primitives.push(geometry(cap.flat(),cap.flatMap(()=>[0,0,1]),capIx,hull));
// A separate chin panel closes the windshield into the lower nose.
primitives.push(patch(8.99,9.16,()=>[-3.05,3.05],14,28,.015,graphite));
primitives.push(geometry(cap.flatMap(([x,y,z])=>[x,y,z+.008]),cap.flatMap(()=>[0,0,1]),capIx,graphite));
function noseInset(width,height,z,mat){
  const cy=.51,xy=[[-.75,1],[-1,.55],[-1,-.55],[-.75,-1],[.75,-1],[1,-.55],[1,.55],[.75,1]];
  const p=xy.flatMap(([x,y])=>[x*width,cy+y*height,z]),n=xy.flatMap(()=>[0,0,1]),ix=[];
  for(let i=1;i+1<xy.length;i++)ix.push(0,i,i+1);
  primitives.push(geometry(p,n,ix,mat));
}
noseInset(.27,.16,9.178,rim);
noseInset(.22,.115,9.182,dark);
function windowPanel(z0,z1,a,b){
  const inset=t=>Math.max(0,1-Math.min(t,1-t)/.10)**2*.12;
  primitives.push(patch(z0,z1,t=>[a+inset(t),b-inset(t)],32,16,.014,graphite));
  primitives.push(patch(z0+.055,z1-.055,t=>[a+.10+inset(t),b-.10-inset(t)],32,16,.026,glass));
}
windowPanel(6.72,7.54,-2.12,2.12);
windowPanel(7.62,8.92,-2.12,2.12);
windowPanel(5.36,6.57,-1.88,1.88);
for(const s of [-1,1]){
  const side=(a,b)=>s>0?[a,b]:[-b,-a];
  const limits=t=>{
    const tip=Math.max(0,(t-.70)/.30)**2;
    return side(3.20+.45*tip,5.02-.68*tip);
  };
  const inner=t=>{
    const [a,b]=limits(t);return [a+.10,b-.10];
  };
  primitives.push(patch(6.73,8.88,limits,40,20,.018,graphite));
  primitives.push(patch(6.80,8.81,inner,40,20,.032,glass));
  // Intake panels follow the steep shoulder face, with separate slats.
  const [v0,v1]=side(5.10,6.95);
  primitives.push(patch(6.40,6.94,()=>[v0,v1],24,16,.018,rim));
  primitives.push(patch(6.44,6.90,()=>[v0+.13,v1-.13],24,16,.030,dark));
  for(let i=0;i<9;i++){
    const u=v0+.22+(v1-v0-.44)*i/8;
    primitives.push(patch(6.47,6.87,()=>[u,u+.045],12,2,.038,graphite));
  }
}
primitives.push(patch(7.62,9.14,()=>[10.15,17.85],40,36,.012,graphite));
// Broad plate joints, not a wire grid.
for(const z of [5.30,6.06,7.27,8.18])for(const s of [-1,1]){
  const a=s>0?6.98:19.00,b=s>0?9.75:21.75;
  primitives.push(patch(z,z+.018,()=>[a,b],2,20,.012,graphite));
}
const mesh=doc.meshes.push({name:'Proa | superficie integrada',primitives})-1;
const node=doc.nodes.push({name:'Proa | superficie integrada',mesh})-1;
doc.scenes[doc.scene||0].nodes.push(node);
// Repack only referenced accessors and buffer views.
const assembled=Buffer.concat(chunks),accessors=[],amap=new Map(),views=[],vmap=new Map(),packed=[];let pos=0;
function remap(id){
  if(amap.has(id))return amap.get(id);
  const a={...doc.accessors[id]},old=a.bufferView;
  if(!vmap.has(old)){
    const v=doc.bufferViews[old],data=assembled.subarray(v.byteOffset||0,(v.byteOffset||0)+v.byteLength);
    const pad=(4-pos%4)%4;if(pad){packed.push(Buffer.alloc(pad));pos+=pad;}
    vmap.set(old,views.push({...v,buffer:0,byteOffset:pos})-1);packed.push(data);pos+=data.length;
  }
  a.bufferView=vmap.get(old);const next=accessors.push(a)-1;amap.set(id,next);return next;
}
for(const m of doc.meshes)for(const p of m.primitives){
  p.indices=remap(p.indices);for(const k of Object.keys(p.attributes))p.attributes[k]=remap(p.attributes[k]);
}
doc.accessors=accessors;doc.bufferViews=views;
const pad=(4-pos%4)%4;if(pad){packed.push(Buffer.alloc(pad));pos+=pad;}doc.buffers[0].byteLength=pos;
const json=Buffer.from(JSON.stringify(doc)),j=Buffer.concat([json,Buffer.alloc((4-json.length%4)%4,32)]),bin=Buffer.concat(packed);
const h=Buffer.alloc(12),jh=Buffer.alloc(8),bh=Buffer.alloc(8);
h.writeUInt32LE(0x46546c67);h.writeUInt32LE(2,4);h.writeUInt32LE(28+j.length+bin.length,8);
jh.writeUInt32LE(j.length);jh.writeUInt32LE(0x4e4f534a,4);bh.writeUInt32LE(bin.length);bh.writeUInt32LE(0x004e4942,4);
fs.writeFileSync(output,Buffer.concat([h,jh,j,bh,bin]));console.log(`Forebody: ${output} (${Math.round((28+j.length+bin.length)/1024)} KiB)`);
