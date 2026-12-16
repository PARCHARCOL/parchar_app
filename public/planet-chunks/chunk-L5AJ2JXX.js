import{b as T,g as M}from"./chunk-NC25ITVR.js";import{$a as u,Tb as x,a as y,b,fa as h,sb as C,va as m}from"./chunk-V6IGHWST.js";function z(a=new Date){let e=a.getHours()+a.getMinutes()/60+a.getSeconds()/3600;Number.isFinite(e)||(e=12);let t=S.findIndex(([o])=>o>e),[f,n]=S[t-1],[c,l]=S[t],r=(e-f)/(c-f),s=r*r*(3-2*r),i={hour:e,phase:e<5||e>=19?"night":e<8?"dawn":e<17?"day":"dusk"};for(let o of["sky","skyLight","groundLight","keyColor","fillColor"])i[o]=new m(n[o]).lerp(new m(l[o]),s);for(let o of["hemisphere","key","fill","exposure","night"])i[o]=n[o]+(l[o]-n[o])*s;return i}var v,H,k,L,S,G=y(()=>{x();v={sky:"#171b36",skyLight:"#b9caff",groundLight:"#63729b",keyColor:"#bed5ff",fillColor:"#c3b5ef",hemisphere:1.3,key:.85,fill:.8,exposure:1.15,night:1},H={sky:"#d2a1c6",skyLight:"#ffe5d5",groundLight:"#81788e",keyColor:"#ffd5a9",fillColor:"#c8c8ef",hemisphere:2,key:2.2,fill:1,exposure:1.25,night:.2},k={sky:"#be90c9",skyLight:"#fff7dd",groundLight:"#737c89",keyColor:"#fff0ce",fillColor:"#b8e1ed",hemisphere:2.3,key:3.2,fill:1.2,exposure:1.28,night:0},L={sky:"#956f9e",skyLight:"#ffdccc",groundLight:"#79729a",keyColor:"#ffc295",fillColor:"#c2b5ee",hemisphere:1.8,key:1.8,fill:.95,exposure:1.22,night:.25},S=[[0,v],[5,v],[7,H],[9,k],[16,k],[18,L],[20,v],[24,v]]});function F(){let a=document.createElement("canvas");a.width=256,a.height=128;let e=a.getContext("2d"),t=e.createImageData(256,128),f=T(492);for(let g=0;g<t.data.length;g+=4){let R=180+f()*75;t.data[g]=t.data[g+1]=t.data[g+2]=R,t.data[g+3]=255}e.putImageData(t,0,0);let n=new u(a);n.colorSpace=h;let c=document.createElement("canvas");c.width=c.height=128;let l=c.getContext("2d"),r=l.createRadialGradient(64,64,2,64,64,64);r.addColorStop(0,"#ffffffff"),r.addColorStop(.25,"#ffffffbb"),r.addColorStop(.55,"#ffffff35"),r.addColorStop(1,"#ffffff00"),l.fillStyle=r,l.fillRect(0,0,128,128);let s=new u(c);s.colorSpace=h;let i=document.createElement("canvas");i.width=i.height=128;let o=i.getContext("2d"),d=o.createRadialGradient(64,64,0,64,64,64);d.addColorStop(0,"#ffffff00"),d.addColorStop(.3,"#ffffff00"),d.addColorStop(.4,"#ffffff33"),d.addColorStop(.65,"#ffffff12"),d.addColorStop(1,"#ffffff00"),o.fillStyle=d,o.fillRect(0,0,128,128);let p=new u(i);return p.colorSpace=h,{grain:n,halo:s,corona:p,dispose(){n.dispose(),s.dispose(),p.dispose()}}}function U(){return new C({uniforms:{night:{value:0}},vertexShader:`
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
      }`})}var N=y(()=>{x();M()});var D=b((K,w)=>{function E({width:a,coarsePointer:e=!1,anyCoarsePointer:t=!1,touchPoints:f=0}){return a<700||e||f>0&&t}function P(a){let e=t=>typeof matchMedia=="function"&&matchMedia(t).matches;return E({width:a,coarsePointer:e("(pointer: coarse)"),anyCoarsePointer:e("(any-pointer: coarse)"),touchPoints:typeof navigator>"u"?0:navigator.maxTouchPoints||0})}function I({deviceRatio:a=1,width:e,height:t,small:f,mobile:n=f,software:c=!1,safe:l=!1,quality:r="auto",adaptive:s=1/0}){let i=l||c?1:r==="low"?1.25:r==="high"?n?2.25:2:n?2:1.75,d=Math.sqrt((n?24e5:4e6)/Math.max(1,e*t));return Math.max(.75,Math.min(a||1,i,s,d))}w.exports={isMobileGraphics:E,detectMobileGraphics:P,pixelRatio:I}});export{z as a,G as b,F as c,U as d,N as e,D as f};
