import{c as v,d as I,g as D}from"./chunk-L2J6YTWK.js";import{$a as C,Sb as A,a as k,fa as x,ma as M,sb as L,va as w}from"./chunk-R2UJGJRY.js";function y(e=73){return()=>(e=Math.imul(e,1664525)+1013904223>>>0,e/4294967296)}function F(e=73,{trees:a=30,pondScale:i=1}={}){let s=e===73?0:y(e)()*Math.PI*2,c=p(0,1,0),f=_.map(t=>({...t,normal:t.normal.clone().applyAxisAngle(c,s),radius:t.radius*(t.id==="fuente"?i:1)})),d=y(e),o=[];for(let t=0;t<180;t++){let r=1-2*(t+.5)/180,n=t*2.3999632297,l=p(Math.sqrt(1-r*r)*Math.cos(n),r,Math.sqrt(1-r*r)*Math.sin(n));l.applyAxisAngle(c,s),!(Math.abs(l.x*Math.cos(s)-l.z*Math.sin(s))<.11||f.some(m=>l.distanceTo(m.normal)*18<m.radius+1.2))&&o.push({normal:l,scale:.8+d()*.36,variant:o.length%3})}for(let t=o.length-1;t>0;t--){let r=Math.floor(d()*(t+1));[o[t],o[r]]=[o[r],o[t]]}return{trees:o.slice(0,a),landmarks:f,rotation:s,seed:e,pondScale:i}}function q(e){return[...e.trees.map(a=>({normal:a.normal.toArray(),height:.7,radius:.24*a.scale})),{normal:e.landmarks[0].normal.toArray(),height:1.4,half:[2.7,1.4,2.1]},{normal:e.landmarks[1].normal.toArray(),height:.18*e.pondScale,half:[1.3*e.pondScale,.18*e.pondScale,1.3*e.pondScale]}]}function B(e,a=1){return{normal:e.toArray(),height:1.35*a,radius:I*a}}function K(e){let i=p(0,1,0),s=new M(0,1,0),c=e.rotation||0,f=p(.1,.968,-.23).applyAxisAngle(s,c),d=null,o=-1/0;for(let t=0;t<1800;t++){let r=.42+.5780000000000001*(t+.5)/1800,n=t*2.399963229728653,l=Math.sqrt(1-r*r),m=p(l*Math.cos(n),r,l*Math.sin(n)).applyAxisAngle(s,c),h=m.distanceTo(i)*18;if(h<=v+1.45)continue;let g=h-v-1.45;for(let u of e.landmarks)g=Math.min(g,m.distanceTo(u.normal)*18-u.radius-v-1.75);for(let u of e.trees)g=Math.min(g,m.distanceTo(u.normal)*18-u.scale*.24-v-1.5);if(g<=0)continue;let b=g-m.distanceTo(f)*18*.08;b>o&&(d=m,o=b)}return(d||f).clone()}var p,_,N=k(()=>{A();D();p=(e,a,i)=>new M(e,a,i).normalize();_=[{id:"casa",name:"Casa del jard\xEDn",normal:p(.31,.94,-.12),radius:4.6},{id:"fuente",name:"Fuente azul",normal:p(-.22,.97,-.12),radius:2.4},{id:"mirador",name:"Mirador de las estrellas",normal:p(.3,-.82,.47),radius:4},{id:"jardin",name:"Jard\xEDn de flores",normal:p(-.36,.87,.32),radius:3}]});function W(e=new Date){let a=e.getHours()+e.getMinutes()/60+e.getSeconds()/3600;Number.isFinite(a)||(a=12);let i=E.findIndex(([n])=>n>a),[s,c]=E[i-1],[f,d]=E[i],o=(a-s)/(f-s),t=o*o*(3-2*o),r={hour:a,phase:a<5||a>=19?"night":a<8?"dawn":a<17?"day":"dusk"};for(let n of["sky","skyLight","groundLight","keyColor","fillColor"])r[n]=new w(c[n]).lerp(new w(d[n]),t);for(let n of["hemisphere","key","fill","exposure","night"])r[n]=c[n]+(d[n]-c[n])*t;return r}var T,G,H,P,E,z=k(()=>{A();T={sky:"#171b36",skyLight:"#b9caff",groundLight:"#63729b",keyColor:"#bed5ff",fillColor:"#c3b5ef",hemisphere:1.3,key:.85,fill:.8,exposure:1.15,night:1},G={sky:"#d2a1c6",skyLight:"#ffe5d5",groundLight:"#81788e",keyColor:"#ffd5a9",fillColor:"#c8c8ef",hemisphere:2,key:2.2,fill:1,exposure:1.25,night:.2},H={sky:"#be90c9",skyLight:"#fff7dd",groundLight:"#737c89",keyColor:"#fff0ce",fillColor:"#b8e1ed",hemisphere:2.3,key:3.2,fill:1.2,exposure:1.28,night:0},P={sky:"#956f9e",skyLight:"#ffdccc",groundLight:"#79729a",keyColor:"#ffc295",fillColor:"#c2b5ee",hemisphere:1.8,key:1.8,fill:.95,exposure:1.22,night:.25},E=[[0,T],[5,T],[7,G],[9,H],[16,H],[18,P],[20,T],[24,T]]});function Z(){let e=document.createElement("canvas");e.width=256,e.height=128;let a=e.getContext("2d"),i=a.createImageData(256,128),s=y(492);for(let h=0;h<i.data.length;h+=4){let R=180+s()*75;i.data[h]=i.data[h+1]=i.data[h+2]=R,i.data[h+3]=255}a.putImageData(i,0,0);let c=new C(e);c.colorSpace=x;let f=document.createElement("canvas");f.width=f.height=128;let d=f.getContext("2d"),o=d.createRadialGradient(64,64,2,64,64,64);o.addColorStop(0,"#ffffffff"),o.addColorStop(.25,"#ffffffbb"),o.addColorStop(.55,"#ffffff35"),o.addColorStop(1,"#ffffff00"),d.fillStyle=o,d.fillRect(0,0,128,128);let t=new C(f);t.colorSpace=x;let r=document.createElement("canvas");r.width=r.height=128;let n=r.getContext("2d"),l=n.createRadialGradient(64,64,0,64,64,64);l.addColorStop(0,"#ffffff00"),l.addColorStop(.3,"#ffffff00"),l.addColorStop(.4,"#ffffff33"),l.addColorStop(.65,"#ffffff12"),l.addColorStop(1,"#ffffff00"),n.fillStyle=l,n.fillRect(0,0,128,128);let m=new C(r);return m.colorSpace=x,{grain:c,halo:t,corona:m,dispose(){c.dispose(),t.dispose(),m.dispose()}}}function $(){return new L({uniforms:{night:{value:0}},vertexShader:`
      attribute vec3 stellarPosition;
      attribute vec3 stellarTint;
      varying vec3 vSurface;
      varying vec3 vNormal;
      varying vec3 vToStar;
      varying vec3 vTint;
      void main(){
        vec4 world=modelMatrix*instanceMatrix*vec4(position,1.0);
        #ifdef USE_INSTANCING_COLOR
          vSurface=instanceColor;
        #else
          vSurface=vec3(0.4,0.6,0.35);
        #endif
        vNormal=mat3(modelMatrix)*mat3(instanceMatrix)*normal;
        vToStar=stellarPosition-world.xyz;
        vTint=stellarTint;
        gl_Position=projectionMatrix*viewMatrix*world;
      }`,fragmentShader:`
      uniform float night;
      varying vec3 vSurface;
      varying vec3 vNormal;
      varying vec3 vToStar;
      varying vec3 vTint;
      void main(){
        float light=max(dot(normalize(vNormal),normalize(vToStar)),0.0);
        vec3 surface=vSurface*(vec3(0.32)+vTint*light*0.95)*(1.0-night*0.2);
        gl_FragColor=vec4(surface,1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`})}var O=k(()=>{A();N()});export{p as a,y as b,F as c,q as d,B as e,K as f,N as g,W as h,z as i,Z as j,$ as k,O as l};
