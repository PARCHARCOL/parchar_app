/* Copyright (c) JOSIDIA. Parchar source attribution. */
import * as THREE from "three";
import { createCosmicField } from "./cosmic-field";

export function createCosmicSky(
  scene,
  { small = false, reduced = false, pixelRatio = 1 } = {},
) {
  const group = new THREE.Group(),
    field = createCosmicField(small);
  scene.add(group);
  const materials = [];
  function points(data) {
    const geometry = new THREE.BufferGeometry();
    for (const [name, values, size] of [
      ["position", data.positions, 3],
      ["color", data.colors, 3],
      ["size", data.sizes, 1],
      ["phase", data.phases, 1],
      ["flare", data.flares, 1],
    ])
      geometry.setAttribute(name, new THREE.BufferAttribute(values, size));
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexColors: true,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      uniforms: {
        time: { value: 0 },
        pixelRatio: { value: pixelRatio },
        gain: { value: 1.05 },
      },
      vertexShader: `
      attribute float size;attribute float phase;attribute float flare;
      uniform float time;uniform float pixelRatio;
      varying vec3 tint;varying float sparkle;varying float rays;
      void main(){
        tint=color;rays=flare;sparkle=.92+.08*sin(time*(.4+fract(phase))+phase);
        gl_PointSize=max(1.25,size*pixelRatio);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
      fragmentShader: `
      uniform float gain;varying vec3 tint;varying float sparkle;varying float rays;
      void main(){
        vec2 p=gl_PointCoord*2.-1.;float d=length(p);
        float core=1.-smoothstep(.22,.96,d);
        if(rays>.5){
          core=1.-smoothstep(.08,.32,d);
          float width=max(.055,fwidth(p.x)*.65);
          float crossGlow=(1.-smoothstep(0.,width,abs(p.x)))*pow(max(0.,1.-abs(p.y)),2.)+(1.-smoothstep(0.,width,abs(p.y)))*pow(max(0.,1.-abs(p.x)),2.);
          core+=crossGlow*.7+max(0.,1.-d)*.08;
        }
        if(core<.012)discard;
        gl_FragColor=vec4(tint*gain,clamp(core*sparkle,0.,1.));
        #include <colorspace_fragment>
      }`,
    });
    materials.push(material);
    const mesh = new THREE.Points(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = -1000;
    group.add(mesh);
  }
  points(field.stars);
  return {
    starCount: field.starCount,
    update(camera, time) {
      group.position.copy(camera.position);
      for (const material of materials)
        material.uniforms.time.value = reduced ? 0 : time / 1000;
    },
    dispose() {
      scene.remove(group);
      group.traverse((o) => {
        o.geometry?.dispose();
        o.material?.dispose();
      });
    },
  };
}
