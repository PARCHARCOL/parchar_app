import{b as T,g as b}from"./chunk-6OAJPBB3.js";import{$a as h,Tb as x,a as y,b as R,fa as v,sb as C,va as m}from"./chunk-V6IGHWST.js";function P(a=new Date){let t=a.getHours()+a.getMinutes()/60+a.getSeconds()/3600;Number.isFinite(t)||(t=12);let o=S.findIndex(([e])=>e>t),[l,n]=S[o-1],[c,i]=S[o],r=(t-l)/(c-l),s=r*r*(3-2*r),f={hour:t,phase:t<5||t>=19?"night":t<8?"dawn":t<17?"day":"dusk"};for(let e of["sky","skyLight","groundLight","keyColor","fillColor"])f[e]=new m(n[e]).lerp(new m(i[e]),s);for(let e of["hemisphere","key","fill","exposure","night"])f[e]=n[e]+(i[e]-n[e])*s;return f}var u,M,k,H,S,L=y(()=>{x();u={sky:"#171b36",skyLight:"#b9caff",groundLight:"#63729b",keyColor:"#bed5ff",fillColor:"#c3b5ef",hemisphere:1.3,key:.85,fill:.8,exposure:1.15,night:1},M={sky:"#d2a1c6",skyLight:"#ffe5d5",groundLight:"#81788e",keyColor:"#ffd5a9",fillColor:"#c8c8ef",hemisphere:2,key:2.2,fill:1,exposure:1.25,night:.2},k={sky:"#be90c9",skyLight:"#fff7dd",groundLight:"#737c89",keyColor:"#fff0ce",fillColor:"#b8e1ed",hemisphere:2.3,key:3.2,fill:1.2,exposure:1.28,night:0},H={sky:"#956f9e",skyLight:"#ffdccc",groundLight:"#79729a",keyColor:"#ffc295",fillColor:"#c2b5ee",hemisphere:1.8,key:1.8,fill:.95,exposure:1.22,night:.25},S=[[0,u],[5,u],[7,M],[9,k],[16,k],[18,H],[20,u],[24,u]]});function B(){let a=document.createElement("canvas");a.width=256,a.height=128;let t=a.getContext("2d"),o=t.createImageData(256,128),l=T(492);for(let g=0;g<o.data.length;g+=4){let w=180+l()*75;o.data[g]=o.data[g+1]=o.data[g+2]=w,o.data[g+3]=255}t.putImageData(o,0,0);let n=new h(a);n.colorSpace=v;let c=document.createElement("canvas");c.width=c.height=128;let i=c.getContext("2d"),r=i.createRadialGradient(64,64,2,64,64,64);r.addColorStop(0,"#ffffffff"),r.addColorStop(.25,"#ffffffbb"),r.addColorStop(.55,"#ffffff35"),r.addColorStop(1,"#ffffff00"),i.fillStyle=r,i.fillRect(0,0,128,128);let s=new h(c);s.colorSpace=v;let f=document.createElement("canvas");f.width=f.height=128;let e=f.getContext("2d"),d=e.createRadialGradient(64,64,0,64,64,64);d.addColorStop(0,"#ffffff00"),d.addColorStop(.3,"#ffffff00"),d.addColorStop(.4,"#ffffff33"),d.addColorStop(.65,"#ffffff12"),d.addColorStop(1,"#ffffff00"),e.fillStyle=d,e.fillRect(0,0,128,128);let p=new h(f);return p.colorSpace=v,{grain:n,halo:s,corona:p,dispose(){n.dispose(),s.dispose(),p.dispose()}}}function O(){return new C({uniforms:{night:{value:0}},vertexShader:`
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
      }`})}var N=y(()=>{x();b()});var I=R((U,E)=>{function G({deviceRatio:a=1,width:t,height:o,small:l,software:n=!1,safe:c=!1,quality:i="auto",adaptive:r=1/0}){let s=c||n?1:i==="low"?1.25:i==="high"?l?2.25:2:l?2:1.75,e=Math.sqrt((l?24e5:4e6)/Math.max(1,t*o));return Math.max(.75,Math.min(a||1,s,r,e))}E.exports={pixelRatio:G}});export{P as a,L as b,B as c,O as d,N as e,I as f};
