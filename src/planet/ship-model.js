/* Copyright (c) JOSIDIA. Parchar source attribution. */
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { SHIP_LENGTH_TO_WINGSPAN, SHIP_MODEL_LENGTH } from "./spec";

export const SHIP_SURFACE_OFFSET = 1.3;
export const SHIP_NOSE_PITCH = 0.09;
export const SHIP_VERTICAL_SCALE = 1;
export const SHIP_HULL_COLOR = "#f0c98d";
export { SHIP_MODEL_LENGTH };

const SHIP_MODEL_URL = "/models/parchar-spacecraft-trellis.glb";
// Align the reconstruction's X-length axis with +Z; its aft end maps to -Z.
const SHIP_SOURCE_ORIENTATION = new THREE.Matrix4().makeRotationY(Math.PI / 2);
const SHIP_LOCAL_PITCH = new THREE.Quaternion().setFromAxisAngle(
  new THREE.Vector3(1, 0, 0),
  -SHIP_NOSE_PITCH,
);

function createShipStudioEnvironment() {
  const width = 256,
    height = 128,
    pixels = new Uint8Array(width * height * 4),
    smooth = (value) => {
      const t = THREE.MathUtils.clamp(value, 0, 1);
      return t * t * (3 - 2 * t);
    };

  for (let y = 0; y < height; y++) {
    const v = y / height,
      horizon = Math.exp(-Math.pow((v - 0.55) / 0.28, 2));
    for (let x = 0; x < width; x++) {
      const u = x / width,
        du = (center) => Math.min(Math.abs(u - center), 1 - Math.abs(u - center)),
        box = (centerU, centerV, halfU, halfV) =>
          smooth(1 - du(centerU) / halfU) *
          smooth(1 - Math.abs(v - centerV) / halfV),
        sidePanel = Math.max(box(0.22, 0.48, 0.075, 0.38), box(0.77, 0.48, 0.06, 0.32)),
        centerPanel = box(0.5, 0.52, 0.045, 0.24),
        glow = Math.min(1, sidePanel * 0.9 + centerPanel * 0.82),
        offset = (y * width + x) * 4;
      pixels[offset] = Math.min(255, 48 + horizon * 44 + glow * 218);
      pixels[offset + 1] = Math.min(255, 44 + horizon * 40 + glow * 208);
      pixels[offset + 2] = Math.min(255, 38 + horizon * 34 + glow * 192);
      pixels[offset + 3] = 255;
    }
  }

  const environment = new THREE.DataTexture(pixels, width, height, THREE.RGBAFormat);
  environment.mapping = THREE.EquirectangularReflectionMapping;
  environment.colorSpace = THREE.SRGBColorSpace;
  environment.minFilter = THREE.LinearFilter;
  environment.magFilter = THREE.LinearFilter;
  environment.needsUpdate = true;
  return environment;
}

export function finishTravelShipAsset(asset) {
  const studioEnvironment = createShipStudioEnvironment();
  asset.scene.traverse((part) => {
    if (!part.isMesh) return;
    part.castShadow = false;
    part.receiveShadow = false;
    for (const material of [].concat(part.material || [])) {
      material.map = null;
      material.metalnessMap = null;
      material.roughnessMap = null;
      material.normalMap = null;
      material.emissiveMap = null;
      material.color.set(SHIP_HULL_COLOR);
      material.emissive?.set(SHIP_HULL_COLOR);
      material.emissiveIntensity = 0.18;
      material.metalness = 0.48;
      material.roughness = 0.42;
      material.envMap = studioEnvironment;
      material.envMapIntensity = 0.62;
      material.transparent = false;
      material.opacity = 1;
      material.depthWrite = true;
      material.userData.parcharMetalFinish = true;
      material.needsUpdate = true;
    }
  });
  return asset;
}

export function loadTravelShipAsset() {
  return new GLTFLoader().loadAsync(SHIP_MODEL_URL).then(finishTravelShipAsset);
}

function makeCometPlume(length, radius, phase, paletteColors) {
  const rings = 28,
    sides = 24,
    positions = [],
    vertexColors = [],
    indices = [],
    palette = paletteColors.map((color) => new THREE.Color(color));

  for (let ring = 0; ring <= rings; ring++) {
    const t = ring / rings,
      taper = Math.pow(1 - t, 0.72) * (0.94 + Math.sin(t * 22 + phase) * 0.09),
      colorAt = t * (palette.length - 1),
      colorIndex = Math.min(palette.length - 2, Math.floor(colorAt)),
      color = palette[colorIndex]
        .clone()
        .lerp(palette[colorIndex + 1], colorAt - colorIndex),
      centerX = Math.sin(t * 9 + phase) * t * t * radius * 0.18,
      centerY = Math.cos(t * 12 + phase) * t * t * radius * 0.14;

    for (let side = 0; side <= sides; side++) {
      const angle = (side / sides) * Math.PI * 2,
        edge =
          1 +
          0.13 * Math.sin(angle * 3 + t * 18 + phase) +
          0.07 * Math.sin(angle * 5 - t * 27 + phase),
        r = radius * taper * edge;
      positions.push(
        centerX + Math.cos(angle) * r,
        centerY + Math.sin(angle) * r,
        -length * t,
      );
      vertexColors.push(color.r, color.g, color.b);
      if (ring < rings && side < sides) {
        const a = ring * (sides + 1) + side,
          b = a + sides + 1;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(vertexColors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function addPlumePart(parent, name, geometry, opacity) {
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false,
    }),
  );
  mesh.name = name;
  mesh.frustumCulled = false;
  parent.add(mesh);
  return mesh;
}

function shipMaterial(source, color, { metalness = 0.72, roughness = 0.3 } = {}) {
  const material = source?.clone?.() || new THREE.MeshStandardMaterial();
  const envMap = source?.envMap || null;
  material.map = null;
  material.normalMap = null;
  material.metalnessMap = null;
  material.roughnessMap = null;
  material.emissiveMap = null;
  material.vertexColors = false;
  material.color.set(color);
  material.emissive?.set(color);
  material.emissiveIntensity = 0.16;
  material.metalness = metalness;
  material.roughness = roughness;
  material.envMap = envMap;
  material.envMapIntensity = Math.max(material.envMapIntensity || 0, 1.15);
  material.side = THREE.DoubleSide;
  material.transparent = false;
  material.opacity = 1;
  material.depthWrite = true;
  material.needsUpdate = true;
  return material;
}

function addFrontPart(parent, name, geometry, material) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.frustumCulled = false;
  parent.add(mesh);
  return mesh;
}

function polygonPath(points) {
  const path = new THREE.Path();
  path.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++)
    path.lineTo(points[i][0], points[i][1]);
  path.closePath();
  return path;
}

function polygonShape(points) {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++)
    shape.lineTo(points[i][0], points[i][1]);
  shape.closePath();
  return shape;
}

function createSurfaceSamplers(model) {
  model.updateMatrixWorld(true);
  const buildField = (
    vertices,
    triangles,
    axisX,
    axisY,
    axisValue,
    step = 0.2,
    preferHighest = true,
  ) => {
      const bins = new Map();
      for (let offset = 0; offset < triangles.length; offset += 3) {
        const ia = triangles[offset] * 3, ib = triangles[offset + 1] * 3, ic = triangles[offset + 2] * 3,
          ax = vertices[ia + axisX], ay = vertices[ia + axisY],
          bx = vertices[ib + axisX], by = vertices[ib + axisY],
          cx = vertices[ic + axisX], cy = vertices[ic + axisY],
          area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
        if (Math.abs(area) < 1e-9) continue;
        const minX = Math.floor(Math.min(ax, bx, cx) / step),
          maxX = Math.floor(Math.max(ax, bx, cx) / step),
          minY = Math.floor(Math.min(ay, by, cy) / step),
          maxY = Math.floor(Math.max(ay, by, cy) / step);
        if ((maxX - minX + 1) * (maxY - minY + 1) > 4096) continue;
        for (let x = minX; x <= maxX; x++) {
          for (let y = minY; y <= maxY; y++) {
            const key = x * 16384 + y;
            if (!bins.has(key)) bins.set(key, []);
            bins.get(key).push(offset);
          }
        }
      }

      return (x, y) => {
        const candidates = bins.get(Math.floor(x / step) * 16384 + Math.floor(y / step));
        if (!candidates) return null;
        let selected = preferHighest ? -Infinity : Infinity;
        for (const offset of candidates) {
          const ia = triangles[offset] * 3, ib = triangles[offset + 1] * 3,
            ic = triangles[offset + 2] * 3,
            ax = vertices[ia + axisX], ay = vertices[ia + axisY],
            bx = vertices[ib + axisX], by = vertices[ib + axisY],
            cx = vertices[ic + axisX], cy = vertices[ic + axisY],
            denominator = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
          if (Math.abs(denominator) < 1e-9) continue;
          const wa = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / denominator,
            wb = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / denominator,
            wc = 1 - wa - wb;
          if (wa < -0.001 || wb < -0.001 || wc < -0.001) continue;
          const value =
            wa * vertices[ia + axisValue] +
            wb * vertices[ib + axisValue] +
            wc * vertices[ic + axisValue];
          selected = preferHighest ? Math.max(selected, value) : Math.min(selected, value);
        }
        return selected === (preferHighest ? -Infinity : Infinity) ? null : selected;
      };
    },
    topFields = [],
    bottomFields = [],
    frontFields = [],
    vertex = new THREE.Vector3();
  model.traverse((part) => {
    const positions = part.isMesh && part.geometry?.getAttribute("position");
    if (!positions) return;
    const vertices = new Float32Array(positions.count * 3);
    for (let i = 0; i < positions.count; i++) {
      vertex.fromBufferAttribute(positions, i).applyMatrix4(part.matrixWorld);
      const offset = i * 3;
      vertices[offset] = vertex.x;
      vertices[offset + 1] = vertex.y;
      vertices[offset + 2] = vertex.z;
    }
    const index = part.geometry.getIndex(),
      triangles = index
        ? index.array
        : Uint32Array.from({ length: positions.count }, (_, i) => i);
    topFields.push(buildField(vertices, triangles, 0, 2, 1));
    bottomFields.push(buildField(vertices, triangles, 0, 2, 1, 0.2, false));
    frontFields.push(buildField(vertices, triangles, 0, 1, 2));
  });

  const topRaycaster = new THREE.Raycaster(),
    bottomRaycaster = new THREE.Raycaster(),
    frontRaycaster = new THREE.Raycaster(),
    topDirection = new THREE.Vector3(0, -1, 0),
    bottomDirection = new THREE.Vector3(0, 1, 0),
    frontDirection = new THREE.Vector3(0, 0, -1),
    topCache = new Map(),
    bottomCache = new Map(),
    frontCache = new Map(),
    exactSurface = (cache, fields, raycaster, x, y, origin, direction, coordinate) => {
      const key = `${x.toFixed(3)},${y.toFixed(3)}`;
      if (cache.has(key)) return cache.get(key);
      let value = null;
      for (const field of fields) value = Math.max(value ?? -Infinity, field(x, y) ?? -Infinity);
      if (value === -Infinity) {
        raycaster.set(origin, direction);
        const hit = raycaster.intersectObject(model, true)[0];
        value = hit ? hit.point[coordinate] : null;
      }
      cache.set(key, value);
      return value;
    };

  return {
    top: (x, z) =>
      exactSurface(topCache, topFields, topRaycaster, x, z, new THREE.Vector3(x, 12, z), topDirection, "y"),
    bottom: (x, z) =>
      exactSurface(bottomCache, bottomFields, bottomRaycaster, x, z, new THREE.Vector3(x, -12, z), bottomDirection, "y"),
    front: (x, y) =>
      exactSurface(frontCache, frontFields, frontRaycaster, x, y, new THREE.Vector3(x, y, 12), frontDirection, "z"),
  };
}

function fitTopPanelGeometry(geometry, surface, offset = 0) {
  const positions = geometry.getAttribute("position");
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i),
      z = positions.getY(i),
      y = surface.top(x, z);
    if (y === null) throw new Error("Unable to fit the sealed cockpit panel to the hull.");
    positions.setXYZ(i, x, y + offset, z);
  }
  positions.needsUpdate = true;
  geometry.computeVertexNormals();
  return geometry;
}

function addTopFasteners(parent, prefix, points, surface, material, offset = 0.19) {
  points.forEach(([x, z], index) => {
    const y = surface.top(x, z);
    if (y === null) throw new Error("Unable to fit cockpit fasteners to the hull.");
    const fastener = addFrontPart(
      parent,
      `${prefix}-${index + 1}`,
      new THREE.CylinderGeometry(0.035, 0.035, 0.018, 10),
      material,
    );
    fastener.position.set(x, y + offset, z);
  });
}

function fitForwardWindow(geometry, surface, centerY, offset) {
  const positions = geometry.getAttribute("position"),
    fallback = surface.front(0, centerY) ?? 5.2;
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i),
      y = positions.getY(i),
      depth = positions.getZ(i),
      z = surface.front(x, centerY + y) ?? fallback;
    positions.setXYZ(i, x, centerY + y, z + depth + offset);
  }
  positions.needsUpdate = true;
  geometry.computeVertexNormals();
  return geometry;
}

function createNoseDeckGeometry(surface) {
  const profile = [
      [2.55, 1.62],
      [3.5, 1.48],
      [4.4, 1.18],
      [5.2, 0.82],
      [6.18, 0.12],
    ],
    sections = profile.slice(0, -1).flatMap(([fromZ, fromWidth], i) => {
      const [toZ, toWidth] = profile[i + 1];
      return Array.from({ length: 4 }, (_, step) => {
        const t = step / 4;
        return [THREE.MathUtils.lerp(fromZ, toZ, t), THREE.MathUtils.lerp(fromWidth, toWidth, t)];
      });
    }).concat([profile[profile.length - 1]]),
    across = [-1, -0.8, -0.6, -0.4, -0.2, 0, 0.2, 0.4, 0.6, 0.8, 1],
    positions = [],
    indices = [];

  for (const [z, halfWidth] of sections) {
    for (const ratio of across) {
      const x = halfWidth * ratio, y = surface.top(x, z);
      if (y === null) throw new Error("Unable to fit the spacecraft nose panel to the hull.");
      positions.push(x, y + 0.035, z);
    }
  }
  for (let row = 0; row < sections.length - 1; row++) {
    for (let column = 0; column < across.length - 1; column++) {
      const a = row * across.length + column,
        b = a + across.length;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function createPanelGeometry(outlinePoints, openingPoints = null) {
  const shape = polygonShape(outlinePoints);
  if (openingPoints) shape.holes.push(polygonPath(openingPoints));
  return new THREE.ShapeGeometry(shape, 8);
}

function createSurfaceLineGeometry(paths, surface, width, offset, face = "top") {
  const positions = [],
    indices = [],
    sampleSurface = face === "bottom" ? surface.bottom : surface.top;
  for (const path of paths) {
    const sampled = [];
    for (let segment = 0; segment < path.length - 1; segment++) {
      const [startX, startZ] = path[segment],
        [endX, endZ] = path[segment + 1],
        length = Math.hypot(endX - startX, endZ - startZ),
        steps = Math.max(1, Math.ceil(length / 0.18));
      for (let step = 0; step < steps; step++) {
        const t = step / steps;
        sampled.push([
          THREE.MathUtils.lerp(startX, endX, t),
          THREE.MathUtils.lerp(startZ, endZ, t),
        ]);
      }
    }
    sampled.push(path[path.length - 1]);

    for (let segment = 0; segment < sampled.length - 1; segment++) {
      const [ax, az] = sampled[segment],
        [bx, bz] = sampled[segment + 1],
        dx = bx - ax,
        dz = bz - az,
        length = Math.hypot(dx, dz) || 1,
        nx = (-dz / length) * (width / 2),
        nz = (dx / length) * (width / 2),
        centerAY = sampleSurface(ax, az),
        centerBY = sampleSurface(bx, bz);
      if (centerAY === null || centerBY === null) continue;
      const firstIndex = positions.length / 3,
        addVertex = (x, z, fallbackY) => {
          const y = sampleSurface(x, z);
          positions.push(x, (y ?? fallbackY) + offset, z);
        };
      addVertex(ax + nx, az + nz, centerAY);
      addVertex(ax - nx, az - nz, centerAY);
      addVertex(bx + nx, bz + nz, centerBY);
      addVertex(bx - nx, bz - nz, centerBY);
      indices.push(
        firstIndex,
        firstIndex + 2,
        firstIndex + 1,
        firstIndex + 1,
        firstIndex + 2,
        firstIndex + 3,
      );
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function createForwardPanelLineGeometry(paths, surface, width, offset) {
  const positions = [],
    indices = [];
  for (const path of paths) {
    const sampled = [];
    for (let segment = 0; segment < path.length - 1; segment++) {
      const [startX, startY] = path[segment],
        [endX, endY] = path[segment + 1],
        length = Math.hypot(endX - startX, endY - startY),
        steps = Math.max(1, Math.ceil(length / 0.18));
      for (let step = 0; step < steps; step++) {
        const t = step / steps;
        sampled.push([
          THREE.MathUtils.lerp(startX, endX, t),
          THREE.MathUtils.lerp(startY, endY, t),
        ]);
      }
    }
    sampled.push(path[path.length - 1]);

    for (let segment = 0; segment < sampled.length - 1; segment++) {
      const [ax, ay] = sampled[segment],
        [bx, by] = sampled[segment + 1],
        dx = bx - ax,
        dy = by - ay,
        length = Math.hypot(dx, dy) || 1,
        nx = (-dy / length) * (width / 2),
        ny = (dx / length) * (width / 2),
        centerAZ = surface.front(ax, ay),
        centerBZ = surface.front(bx, by);
      if (centerAZ === null || centerBZ === null) continue;
      const firstIndex = positions.length / 3,
        addVertex = (x, y, fallbackZ) => {
          const z = surface.front(x, y);
          positions.push(x, y, (z ?? fallbackZ) + offset);
        };
      addVertex(ax + nx, ay + ny, centerAZ);
      addVertex(ax - nx, ay - ny, centerAZ);
      addVertex(bx + nx, by + ny, centerBZ);
      addVertex(bx - nx, by - ny, centerBZ);
      indices.push(
        firstIndex,
        firstIndex + 2,
        firstIndex + 1,
        firstIndex + 1,
        firstIndex + 2,
        firstIndex + 3,
      );
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function addHullPanelLines(ship, surface) {
  const paths = [
      [[-1.46, 2.78], [-1.66, 3.36], [-1.8, 3.98], [-1.72, 4.58], [-1.38, 5.2], [-0.72, 5.86]],
      [[1.46, 2.78], [1.66, 3.36], [1.8, 3.98], [1.72, 4.58], [1.38, 5.2], [0.72, 5.86]],
      [[-2.55, 2.14], [-1.82, 2.0], [-0.92, 1.9], [0, 1.86], [0.92, 1.9], [1.82, 2.0], [2.55, 2.14]],
      [[-4.18, 1.43], [-3.48, 1.4], [-2.72, 1.22], [-2.06, 1.0]],
      [[4.18, 1.43], [3.48, 1.4], [2.72, 1.22], [2.06, 1.0]],
      [[-3.62, 0.24], [-2.98, 0.32], [-2.42, 0.5], [-1.92, 0.66]],
      [[3.62, 0.24], [2.98, 0.32], [2.42, 0.5], [1.92, 0.66]],
      [[-3.76, 0.54], [-3.02, 0.5], [-2.86, 0.94], [-3.57, 1.05], [-3.76, 0.54]],
      [[3.76, 0.54], [3.02, 0.5], [2.86, 0.94], [3.57, 1.05], [3.76, 0.54]],
      [[-1.12, -1.48], [-1.06, -2.08], [-0.92, -2.7], [-0.72, -3.32], [-0.62, -4.08]],
      [[1.12, -1.48], [1.06, -2.08], [0.92, -2.7], [0.72, -3.32], [0.62, -4.08]],
      [[-0.68, -4.0], [0, -4.22], [0.68, -4.0]],
    ],
    edge = new THREE.MeshStandardMaterial({
      color: "#edc48a",
      emissive: "#8c6032",
      emissiveIntensity: 0.1,
      metalness: 0.42,
      roughness: 0.48,
      side: THREE.DoubleSide,
    }),
    seam = new THREE.MeshStandardMaterial({
      color: "#624321",
      emissive: "#40280f",
      emissiveIntensity: 0.08,
      metalness: 0.24,
      roughness: 0.72,
      side: THREE.DoubleSide,
    });

  addFrontPart(ship, "pg0847-hull-panel-edge-highlights", createSurfaceLineGeometry(paths, surface, 0.07, 0.032), edge);
  addFrontPart(ship, "pg0847-hull-panel-seams", createSurfaceLineGeometry(paths, surface, 0.03, 0.05), seam);

  const forwardPaths = [
    [[-1.02, 1.1], [-1.1, 1.43], [-1.04, 1.9], [-0.72, 2.06], [0.72, 2.06], [1.04, 1.9], [1.1, 1.43], [1.02, 1.1]],
    [[-1.65, 0.45], [-1.38, 0.69], [-1.18, 0.92], [-1.02, 1.1]],
    [[1.65, 0.45], [1.38, 0.69], [1.18, 0.92], [1.02, 1.1]],
    [[-2.72, 0.54], [-2.35, 0.67], [-1.98, 0.8], [-1.65, 0.91]],
    [[2.72, 0.54], [2.35, 0.67], [1.98, 0.8], [1.65, 0.91]],
  ];
  addFrontPart(ship, "pg0847-hull-forward-panel-edges", createForwardPanelLineGeometry(forwardPaths, surface, 0.07, 0.032), edge);
  addFrontPart(ship, "pg0847-hull-forward-panel-seams", createForwardPanelLineGeometry(forwardPaths, surface, 0.03, 0.05), seam);

  const undersidePaths = [
    [[0, 5.2], [-0.48, 4.15], [-0.72, 3.0], [-0.75, 1.7], [-0.58, 0.35], [-0.46, -1.2], [0, -2.8]],
    [[0, 5.2], [0.48, 4.15], [0.72, 3.0], [0.75, 1.7], [0.58, 0.35], [0.46, -1.2], [0, -2.8]],
    [[-4.1, 1.5], [-3.35, 1.35], [-2.7, 1.12], [-2.1, 0.95]],
    [[4.1, 1.5], [3.35, 1.35], [2.7, 1.12], [2.1, 0.95]],
    [[-3.65, 0.28], [-2.95, 0.32], [-2.4, 0.48], [-1.85, 0.62]],
    [[3.65, 0.28], [2.95, 0.32], [2.4, 0.48], [1.85, 0.62]],
  ];
  addFrontPart(ship, "pg0847-hull-underside-panel-edges", createSurfaceLineGeometry(undersidePaths, surface, 0.07, -0.032, "bottom"), edge);
  addFrontPart(ship, "pg0847-hull-underside-panel-seams", createSurfaceLineGeometry(undersidePaths, surface, 0.03, -0.05, "bottom"), seam);
}

function addFrontAssembly(ship, model, sourceMaterial) {
  const surface = createSurfaceSamplers(model),
    orangeMetal = shipMaterial(sourceMaterial, SHIP_HULL_COLOR, {
      metalness: 0.72,
      roughness: 0.3,
    }),
    brightTitanium = shipMaterial(sourceMaterial, "#edc48a", {
      metalness: 0.76,
      roughness: 0.28,
    }),
    cockpitArmor = shipMaterial(sourceMaterial, "#e2b272", {
      metalness: 0.68,
      roughness: 0.32,
    }),
    cockpitTrim = shipMaterial(sourceMaterial, "#8a4a18", {
      metalness: 0.7,
      roughness: 0.31,
    }),
    cockpitGlass = new THREE.MeshPhysicalMaterial({
      color: "#102832",
      emissive: "#102631",
      emissiveIntensity: 0.16,
      metalness: 0.28,
      roughness: 0.14,
      clearcoat: 1,
      clearcoatRoughness: 0.055,
      envMap: sourceMaterial?.envMap || null,
      envMapIntensity: 1.05,
      transparent: false,
      opacity: 1,
      depthWrite: true,
      side: THREE.DoubleSide,
    }),
    cockpitGlassGasket = shipMaterial(sourceMaterial, "#11191e", {
      metalness: 0.48,
      roughness: 0.42,
    });

  addFrontPart(ship, "pg0847-armored-nose-deck", createNoseDeckGeometry(surface), orangeMetal);
  addHullPanelLines(ship, surface);

  const cockpitOutline = [
      [-1.38, 3.62], [1.38, 3.62], [1.7, 4.02], [1.45, 5.08],
      [0.74, 5.54], [-0.74, 5.54], [-1.45, 5.08], [-1.7, 4.02],
    ],
    cockpitInner = [
      [-1.12, 3.82], [1.12, 3.82], [1.32, 4.08], [1.18, 4.97],
      [0.61, 5.35], [-0.61, 5.35], [-1.18, 4.97], [-1.32, 4.08],
    ],
    cockpitCenterPlate = [
      [-0.56, 3.97], [0.56, 3.97], [0.64, 4.2], [0.57, 4.96],
      [0.36, 5.2], [-0.36, 5.2], [-0.57, 4.96], [-0.64, 4.2],
    ];
  addFrontPart(
    ship,
    "pg0847-sealed-cockpit-orange-shell",
    fitTopPanelGeometry(createPanelGeometry(cockpitOutline), surface, 0.075),
    orangeMetal,
  );
  addFrontPart(
    ship,
    "pg0847-sealed-cockpit-reinforced-frame",
    fitTopPanelGeometry(createPanelGeometry(cockpitOutline, cockpitInner), surface, 0.105),
    cockpitTrim,
  );
  addFrontPart(
    ship,
    "pg0847-sealed-cockpit-armored-roof",
    fitTopPanelGeometry(createPanelGeometry(cockpitInner), surface, 0.115),
    brightTitanium,
  );
  addFrontPart(
    ship,
    "pg0847-sealed-cockpit-center-armor",
    fitTopPanelGeometry(createPanelGeometry(cockpitCenterPlate), surface, 0.135),
    cockpitArmor,
  );

  for (const side of [-1, 1]) {
    const sideWindowFrame = [
        [side * 1.4, 4.17], [side * 1.1, 4.08], [side * 0.72, 4.3],
        [side * 0.78, 4.9], [side * 1.06, 5.03], [side * 1.32, 4.65],
      ],
      sideWindowGasket = [
        [side * 1.31, 4.23], [side * 1.1, 4.17], [side * 0.81, 4.35],
        [side * 0.87, 4.83], [side * 1.05, 4.93], [side * 1.23, 4.65],
      ],
      sideWindow = [
        [side * 1.25, 4.27], [side * 1.12, 4.23], [side * 0.9, 4.39],
        [side * 0.95, 4.78], [side * 1.05, 4.86], [side * 1.17, 4.63],
      ];
    addFrontPart(
      ship,
      `pg0847-sealed-cockpit-window-rim-${side < 0 ? "left" : "right"}`,
      fitTopPanelGeometry(
        createPanelGeometry(sideWindowFrame, sideWindowGasket),
        surface,
        0.16,
      ),
      brightTitanium,
    );
    addFrontPart(
      ship,
      `pg0847-sealed-cockpit-window-gasket-${side < 0 ? "left" : "right"}`,
      fitTopPanelGeometry(
        createPanelGeometry(sideWindowGasket, sideWindow),
        surface,
        0.175,
      ),
      cockpitGlassGasket,
    );
    addFrontPart(
      ship,
      `pg0847-sealed-cockpit-side-window-${side < 0 ? "left" : "right"}`,
      fitTopPanelGeometry(createPanelGeometry(sideWindow), surface, 0.19),
      cockpitGlass,
    );
  }

  addTopFasteners(
    ship,
    "pg0847-cockpit-edge-fastener",
    [
      [-1.34, 3.9], [1.34, 3.9], [-1.45, 4.82], [1.45, 4.82],
      [-0.66, 5.4], [0.66, 5.4],
    ],
    surface,
    brightTitanium,
  );

  const centerSensor = [
    [-0.17, 5.23], [0.17, 5.23], [0.14, 5.31], [-0.14, 5.31],
  ];
  addFrontPart(
    ship,
    "pg0847-sealed-cockpit-roof-sensor",
    fitTopPanelGeometry(createPanelGeometry(centerSensor), surface, 0.155),
    cockpitTrim,
  );

  // Keep the armored front glazing fitted to the nose instead of floating above it.
  const cockpitFrontY = 1.55,
    frontOutline = [
      [-0.86, -0.32], [0.86, -0.32], [0.82, 0.12], [0.42, 0.4],
      [-0.42, 0.4], [-0.82, 0.12],
    ],
    frontInner = [
      [-0.72, -0.23], [0.72, -0.23], [0.69, 0.09], [0.34, 0.29],
      [-0.34, 0.29], [-0.69, 0.09],
    ],
    frontPanel = [
      [-0.34, -0.16], [0.34, -0.16], [0.31, 0.1], [0.17, 0.2],
      [-0.17, 0.2], [-0.31, 0.1],
    ];
  addFrontPart(
    ship,
    "pg0847-sealed-cockpit-front-frame",
    fitForwardWindow(
      createPanelGeometry(frontOutline, frontInner),
      surface,
      cockpitFrontY,
      0.035,
    ),
    cockpitTrim,
  );
  addFrontPart(
    ship,
    "pg0847-sealed-cockpit-front-armor",
    fitForwardWindow(
      createPanelGeometry(frontInner),
      surface,
      cockpitFrontY,
      0.055,
    ),
    cockpitArmor,
  );
  addFrontPart(
    ship,
    "pg0847-sealed-cockpit-front-service-panel",
    fitForwardWindow(
      createPanelGeometry(frontPanel),
      surface,
      cockpitFrontY,
      0.075,
    ),
    brightTitanium,
  );
  for (const side of [-1, 1]) {
    const frontViewport = [
      [side * 0.68, -0.14], [side * 0.49, -0.16],
      [side * 0.46, 0.06], [side * 0.61, 0.17],
    ];
    addFrontPart(
      ship,
      `pg0847-sealed-cockpit-front-viewport-${side < 0 ? "left" : "right"}`,
      fitForwardWindow(
        createPanelGeometry(frontViewport),
        surface,
        cockpitFrontY,
        0.085,
      ),
      cockpitGlass,
    );
  }

}

export function createTravelShip(asset) {
  if (!asset?.scene) throw new Error("The Parchar spacecraft model is unavailable.");

  const ship = new THREE.Group();
  ship.name = "parchar-user-spacecraft";

  const model = asset.scene.clone(true);
  model.quaternion.copy(SHIP_LOCAL_PITCH).multiply(
    new THREE.Quaternion().setFromRotationMatrix(SHIP_SOURCE_ORIENTATION),
  );
  model.updateMatrixWorld(true);
  const sourceBounds = new THREE.Box3().setFromObject(model),
    sourceSize = sourceBounds.getSize(new THREE.Vector3()),
    modelScale = SHIP_MODEL_LENGTH / sourceSize.z,
    targetWingSpan = SHIP_MODEL_LENGTH / SHIP_LENGTH_TO_WINGSPAN,
    widthScale = targetWingSpan / (sourceSize.x * modelScale);
  model.name = "parchar-spacecraft-glb";
  model.scale.set(modelScale, modelScale, modelScale * widthScale);
  model.updateMatrixWorld(true);
  const verticalScale = new THREE.Group();
  verticalScale.name = "parchar-spacecraft-vertical-scale";
  verticalScale.scale.y = SHIP_VERTICAL_SCALE;
  verticalScale.add(model);
  verticalScale.updateMatrixWorld(true);
  const scaledBounds = new THREE.Box3().setFromObject(model);
  verticalScale.position.y = -SHIP_SURFACE_OFFSET - scaledBounds.min.y;
  verticalScale.updateMatrixWorld(true);
  model.traverse((part) => {
    if (part.isMesh) {
      part.castShadow = false;
      part.receiveShadow = false;
      part.frustumCulled = false;
    }
  });
  ship.add(verticalScale);
  ship.updateMatrixWorld(true);

  let frontMaterial = null;
  model.traverse((part) => {
    if (!frontMaterial && part.isMesh)
      frontMaterial = Array.isArray(part.material) ? part.material[0] : part.material;
  });
  addFrontAssembly(ship, model, frontMaterial);

  const landingGear = [];
  model.traverse((part) => {
    const name = part.name.toLowerCase();
    if (name.includes("pata") || /^pie(?:\s|$)/.test(name)) landingGear.push(part);
  });

  const plume = new THREE.Group();
  plume.name = "spacecraft-comet-exhaust";
  plume.rotation.x = -SHIP_NOSE_PITCH;
  const exhaustPoints = [];
  model.traverse((part) => {
    if (/^tobera trasera\b/i.test(part.name))
      exhaustPoints.push(ship.worldToLocal(part.getWorldPosition(new THREE.Vector3())));
  });
  const exhaustZ = exhaustPoints.length
    ? exhaustPoints.reduce((sum, point) => sum + point.z, 0) / exhaustPoints.length
    : sourceBounds.min.z * modelScale;
  const exhaustY = exhaustPoints.length
    ? exhaustPoints.reduce((sum, point) => sum + point.y, 0) / exhaustPoints.length
    : 0;
  plume.position.set(0, exhaustY, exhaustZ - 0.24);
  plume.visible = false;
  const outer = addPlumePart(
      plume,
      "comet-fire-tail",
      makeCometPlume(8.4, 0.88, 0.7, [
        "#ffc95e",
        "#ff9d3b",
        "#ff6d2b",
        "#e74720",
        "#a82c19",
      ]),
      0.72,
    ),
    core = addPlumePart(
      plume,
      "comet-fire-core",
      makeCometPlume(5.8, 0.34, 2.3, [
        "#fff9e7",
        "#ffe9bb",
        "#ffb256",
        "#ff6a29",
        "#d83a19",
      ]),
      0.92,
    );
  core.position.z = -0.035;
  const cometGlow = new THREE.Mesh(
    new THREE.SphereGeometry(0.58, 20, 14),
    new THREE.MeshBasicMaterial({
      color: "#ff8a38",
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  cometGlow.name = "comet-fire-glow";
  plume.add(cometGlow);
  const cometHead = new THREE.Mesh(
    new THREE.SphereGeometry(0.34, 20, 14),
    new THREE.MeshBasicMaterial({
      color: "#fff2d5",
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  cometHead.name = "comet-fire-head";
  plume.add(cometHead);
  ship.add(plume);

  ship.userData.setEnginePower = (value) => {
    const power = THREE.MathUtils.clamp(Number(value) || 0, 0, 1);
    ship.userData.enginePower = power;
    plume.visible = power > 0.025;
    plume.scale.set(0.82 + power * 0.18, 0.82 + power * 0.18, 0.2 + power * 0.95);
    outer.material.opacity = 0.58 + power * 0.28;
    core.material.opacity = 0.7 + power * 0.24;
    cometHead.scale.setScalar(0.82 + power * 0.28);
    cometGlow.material.opacity = 0.1 + power * 0.2;
    cometGlow.scale.setScalar(0.75 + power * 0.35);
    landingGear.forEach((part) => {
      part.visible = power < 0.98;
    });
  };
  ship.userData.modelScale = modelScale;
  ship.userData.verticalScale = SHIP_VERTICAL_SCALE;
  ship.userData.nosePitch = SHIP_NOSE_PITCH;
  ship.userData.setEnginePower(0);
  return ship;
}
