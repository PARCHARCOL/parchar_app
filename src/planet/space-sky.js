/* Copyright (c) JOSIDIA. Parchar source attribution. */
import * as THREE from "three";
import { random } from "./layout";

export function createSpaceSky(
  scene,
  { radius = 13000, small = false, reduced = false, onReady = () => {} } = {},
) {
  const group = new THREE.Group();
  scene.add(group);
  let disposed = false;
  const texture = new THREE.TextureLoader().load(
    "/assets/planet-sky-milkyway.jpg",
    () => {
      if (disposed) {
        texture.dispose();
        return;
      }
      onReady();
    },
    undefined,
    () => {},
  );
  texture.colorSpace = THREE.SRGBColorSpace;
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(radius, 40, 24),
    new THREE.MeshBasicMaterial({
      map: texture,
      side: THREE.BackSide,
      depthWrite: false,
      transparent: true,
      opacity: 0.85,
      toneMapped: false,
    }),
  );
  dome.rotation.set(0.25, 0.8, -0.45);
  dome.renderOrder = -1000;
  dome.frustumCulled = false;
  group.add(dome);
  const count = small ? 850 : 1400,
    rng = random(871),
    positions = new Float32Array(count * 3),
    sizes = new Float32Array(count),
    phases = new Float32Array(count),
    colors = new Float32Array(count * 3),
    tint = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const y = 1 - rng() * 2,
      a = rng() * Math.PI * 2,
      r = Math.sqrt(1 - y * y);
    positions.set(
      [
        Math.cos(a) * r * radius * 0.98,
        y * radius * 0.98,
        Math.sin(a) * r * radius * 0.98,
      ],
      i * 3,
    );
    sizes[i] = i % 35 === 0 ? 4.5 : 0.8 + rng() * 1.3;
    phases[i] = rng() * Math.PI * 2;
    tint.set(["#e1eaff", "#fff3db", "#ceddff", "#f8e6d5"][i % 4]);
    colors.set([tint.r, tint.g, tint.b], i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("size", new THREE.BufferAttribute(sizes, 1));
  geo.setAttribute("phase", new THREE.BufferAttribute(phases, 1));
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexColors: true,
    uniforms: {
      time: { value: 0 },
      opacity: { value: 1 },
      pixelRatio: { value: Math.min(devicePixelRatio || 1, 1.5) },
    },
    vertexShader: `attribute float size;attribute float phase;uniform float time;uniform float pixelRatio;varying vec3 tint;varying float sparkle;void main(){tint=color;sparkle=.83+.17*sin(time*(.5+fract(phase))+phase);gl_PointSize=size*pixelRatio;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `uniform float opacity;varying vec3 tint;varying float sparkle;void main(){vec2 p=gl_PointCoord*2.-1.;float d=length(p);float alpha=pow(max(0.,1.-d),2.);float crossGlow=exp(-abs(p.x)*24.)*exp(-abs(p.y)*2.)+exp(-abs(p.y)*24.)*exp(-abs(p.x)*2.);gl_FragColor=vec4(tint,(alpha+crossGlow*.15)*opacity*sparkle);}`,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = -999;
  group.add(points);
  return {
    update(camera, time, night = 1) {
      group.position.copy(camera.position);
      group.visible = night > 0.01;
      dome.material.opacity = night * 0.85;
      mat.uniforms.opacity.value = night;
      mat.uniforms.time.value = reduced ? 0 : time / 1000;
    },
    dispose() {
      disposed = true;
      scene.remove(group);
      dome.geometry.dispose();
      dome.material.dispose();
      geo.dispose();
      mat.dispose();
      texture.dispose();
    },
  };
}
