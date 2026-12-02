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
  return {
    grain,
    halo,
    dispose() {
      grain.dispose();
      halo.dispose();
    },
  };
}

export function createGalaxyHorizon(
  scene,
  { seed = 818, map = false, mapTexture = null } = {},
) {
  const group = new THREE.Group(),
    rng = random(seed),
    materials = [];
  const configs = map
    ? [
        [-650, -480, -400, 135],
        [580, -600, -620, 165],
        [900, -550, 600, 150],
      ]
    : [
        [-0.9, 0.5, -1, 22],
        [0.9, 0.4, -0.8, 26],
        [0.5, -0.2, 1, 25],
        [-1, -0.4, 0.2, 20],
      ];
  for (let index = 0; index < configs.length; index++) {
    const [x, y, z, scale] = configs[index],
      positions = [],
      colors = [],
      cold = new THREE.Color(index % 2 ? "#9cbff4" : "#d9a0dc"),
      warm = new THREE.Color("#ffe3b2");
    for (let i = 0; i < 600; i++) {
      const r = Math.pow(rng(), 0.7),
        angle = ((i % 3) * Math.PI * 2) / 3 + r * 6 + (rng() - 0.5) * 0.45;
      positions.push(
        Math.cos(angle) * r,
        Math.sin(angle) * r * 0.66,
        (rng() - 0.5) * 0.055 * (1 - r),
      );
      const c = warm.clone().lerp(cold, r);
      colors.push(c.r, c.g, c.b);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(positions, 3),
    );
    geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    const mat = new THREE.PointsMaterial({
      map: mapTexture,
      size: map ? 2.8 : 0.7,
      sizeAttenuation: true,
      vertexColors: true,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const galaxy = new THREE.Points(geo, mat);
    galaxy.scale.setScalar(scale);
    if (map) {
      galaxy.position.set(x, y, z);
      galaxy.rotation.x = -Math.PI / 2 + 0.18;
      galaxy.rotation.z = index * 0.8;
    } else {
      galaxy.position.set(x, y, z).normalize().multiplyScalar(270);
      galaxy.lookAt(0, 0, 0);
      galaxy.rotateZ(index * 0.8);
    }
    group.add(galaxy);
    materials.push(mat);
  }
  scene.add(group);
  return {
    group,
    setNight(night) {
      materials.forEach((m) => {
        m.opacity = map ? 0.65 : 0.08 + night * 0.62;
      });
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
