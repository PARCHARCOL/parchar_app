/* Copyright (c) JOSIDIA. Parchar source attribution. */
import * as THREE from "three";
import { random } from "./layout";

export function createStellarTextures() {
  const surface = document.createElement("canvas");
  surface.width = 256;
  surface.height = 128;
  const ctx = surface.getContext("2d"),
    pixels = ctx.createImageData(256, 128),
    rng = random(492);
  for (let i = 0; i < pixels.data.length; i += 4) {
    const v = 180 + rng() * 75;
    pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = v;
    pixels.data[i + 3] = 255;
  }
  ctx.putImageData(pixels, 0, 0);
  const grain = new THREE.CanvasTexture(surface);
  grain.colorSpace = THREE.SRGBColorSpace;
  const glow = document.createElement("canvas");
  glow.width = glow.height = 128;
  const gc = glow.getContext("2d"),
    gradient = gc.createRadialGradient(64, 64, 2, 64, 64, 64);
  gradient.addColorStop(0, "#ffffffff");
  gradient.addColorStop(0.25, "#ffffffbb");
  gradient.addColorStop(0.55, "#ffffff35");
  gradient.addColorStop(1, "#ffffff00");
  gc.fillStyle = gradient;
  gc.fillRect(0, 0, 128, 128);
  const halo = new THREE.CanvasTexture(glow);
  halo.colorSpace = THREE.SRGBColorSpace;
  const coronaCanvas = document.createElement("canvas");
  coronaCanvas.width = coronaCanvas.height = 128;
  const cc = coronaCanvas.getContext("2d"),
    coronaGradient = cc.createRadialGradient(64, 64, 0, 64, 64, 64);
  coronaGradient.addColorStop(0, "#ffffff00");
  coronaGradient.addColorStop(0.3, "#ffffff00");
  coronaGradient.addColorStop(0.4, "#ffffff33");
  coronaGradient.addColorStop(0.65, "#ffffff12");
  coronaGradient.addColorStop(1, "#ffffff00");
  cc.fillStyle = coronaGradient;
  cc.fillRect(0, 0, 128, 128);
  const corona = new THREE.CanvasTexture(coronaCanvas);
  corona.colorSpace = THREE.SRGBColorSpace;
  return {
    grain,
    halo,
    corona,
    dispose() {
      grain.dispose();
      halo.dispose();
      corona.dispose();
    },
  };
}

export function createPlanetPreviewMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { night: { value: 0 } },
    vertexShader: `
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
      }`,
    fragmentShader: `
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
      }`,
  });
}
