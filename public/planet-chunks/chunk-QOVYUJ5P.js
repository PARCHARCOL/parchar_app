import{b as T,g as w}from"./chunk-6OAJPBB3.js";import{$a as h,Tb as x,a as y,fa as v,sb as C,va as m}from"./chunk-V6IGHWST.js";function M(a=new Date){let o=a.getHours()+a.getMinutes()/60+a.getSeconds()/3600;Number.isFinite(o)||(o=12);let t=S.findIndex(([e])=>e>o),[g,i]=S[t-1],[f,l]=S[t],r=(o-g)/(f-g),c=r*r*(3-2*r),n={hour:o,phase:o<5||o>=19?"night":o<8?"dawn":o<17?"day":"dusk"};for(let e of["sky","skyLight","groundLight","keyColor","fillColor"])n[e]=new m(i[e]).lerp(new m(l[e]),c);for(let e of["hemisphere","key","fill","exposure","night"])n[e]=i[e]+(l[e]-i[e])*c;return n}var u,R,k,b,S,H=y(()=>{x();u={sky:"#171b36",skyLight:"#b9caff",groundLight:"#63729b",keyColor:"#bed5ff",fillColor:"#c3b5ef",hemisphere:1.3,key:.85,fill:.8,exposure:1.15,night:1},R={sky:"#d2a1c6",skyLight:"#ffe5d5",groundLight:"#81788e",keyColor:"#ffd5a9",fillColor:"#c8c8ef",hemisphere:2,key:2.2,fill:1,exposure:1.25,night:.2},k={sky:"#be90c9",skyLight:"#fff7dd",groundLight:"#737c89",keyColor:"#fff0ce",fillColor:"#b8e1ed",hemisphere:2.3,key:3.2,fill:1.2,exposure:1.28,night:0},b={sky:"#956f9e",skyLight:"#ffdccc",groundLight:"#79729a",keyColor:"#ffc295",fillColor:"#c2b5ee",hemisphere:1.8,key:1.8,fill:.95,exposure:1.22,night:.25},S=[[0,u],[5,u],[7,R],[9,k],[16,k],[18,b],[20,u],[24,u]]});function P(){let a=document.createElement("canvas");a.width=256,a.height=128;let o=a.getContext("2d"),t=o.createImageData(256,128),g=T(492);for(let d=0;d<t.data.length;d+=4){let E=180+g()*75;t.data[d]=t.data[d+1]=t.data[d+2]=E,t.data[d+3]=255}o.putImageData(t,0,0);let i=new h(a);i.colorSpace=v;let f=document.createElement("canvas");f.width=f.height=128;let l=f.getContext("2d"),r=l.createRadialGradient(64,64,2,64,64,64);r.addColorStop(0,"#ffffffff"),r.addColorStop(.25,"#ffffffbb"),r.addColorStop(.55,"#ffffff35"),r.addColorStop(1,"#ffffff00"),l.fillStyle=r,l.fillRect(0,0,128,128);let c=new h(f);c.colorSpace=v;let n=document.createElement("canvas");n.width=n.height=128;let e=n.getContext("2d"),s=e.createRadialGradient(64,64,0,64,64,64);s.addColorStop(0,"#ffffff00"),s.addColorStop(.3,"#ffffff00"),s.addColorStop(.4,"#ffffff33"),s.addColorStop(.65,"#ffffff12"),s.addColorStop(1,"#ffffff00"),e.fillStyle=s,e.fillRect(0,0,128,128);let p=new h(n);return p.colorSpace=v,{grain:i,halo:c,corona:p,dispose(){i.dispose(),c.dispose(),p.dispose()}}}function _(){return new C({uniforms:{night:{value:0}},vertexShader:`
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
      }`})}var L=y(()=>{x();w()});export{M as a,H as b,P as c,_ as d,L as e};
