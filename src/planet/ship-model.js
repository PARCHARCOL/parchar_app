/* Copyright (c) JOSIDIA. Parchar source attribution. */
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { SHIP_LENGTH_TO_WINGSPAN, SHIP_MODEL_LENGTH } from "./spec";

export const SHIP_SURFACE_OFFSET = 1.3;
export const SHIP_NOSE_PITCH = 0.09;
export const SHIP_VERTICAL_SCALE = 3;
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
        coolPanel = Math.max(box(0.22, 0.48, 0.075, 0.38), box(0.77, 0.48, 0.06, 0.32)),
        warmPanel = box(0.5, 0.52, 0.045, 0.24),
        glow = Math.min(1, coolPanel * 0.9 + warmPanel * 0.82),
        offset = (y * width + x) * 4;
      pixels[offset] = Math.min(255, 40 + horizon * 42 + glow * (warmPanel ? 238 : 215));
      pixels[offset + 1] = Math.min(255, 48 + horizon * 48 + glow * (warmPanel ? 190 : 222));
      pixels[offset + 2] = Math.min(255, 60 + horizon * 54 + glow * (warmPanel ? 130 : 235));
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

export function loadTravelShipAsset(renderer) {
  return new GLTFLoader().loadAsync(SHIP_MODEL_URL).then((asset) => {
    const anisotropy = Math.min(
      16,
      renderer?.capabilities?.getMaxAnisotropy?.() || 1,
    ),
      studioEnvironment = createShipStudioEnvironment();
    asset.scene.traverse((part) => {
      if (!part.isMesh) return;
      for (const material of [].concat(part.material || [])) {
        if (!material.userData.parcharMetalFinish) {
          material.color.multiplyScalar(1.25);
          material.userData.parcharMetalFinish = true;
        }
        material.metalness = 0.52;
        material.roughness = 0.4;
        material.envMap = studioEnvironment;
        material.envMapIntensity = 1.25;
        material.needsUpdate = true;
        for (const texture of new Set([
          material.map,
          material.metalnessMap,
          material.roughnessMap,
          material.normalMap,
        ])) {
          if (!texture) continue;
          texture.anisotropy = anisotropy;
          texture.minFilter = THREE.LinearMipmapLinearFilter;
          texture.magFilter = THREE.LinearFilter;
          texture.needsUpdate = true;
        }
      }
    });
    return asset;
  });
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
  mesh.castShadow = true;
  mesh.receiveShadow = true;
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
  const buildField = (vertices, triangles, axisX, axisY, axisValue, step = 0.2) => {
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
        let highest = -Infinity;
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
          highest = Math.max(highest, value);
        }
        return highest === -Infinity ? null : highest;
      };
    },
    topFields = [], frontFields = [], vertex = new THREE.Vector3();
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
    frontFields.push(buildField(vertices, triangles, 0, 1, 2));
  });

  const topRaycaster = new THREE.Raycaster(),
    frontRaycaster = new THREE.Raycaster(),
    topDirection = new THREE.Vector3(0, -1, 0),
    frontDirection = new THREE.Vector3(0, 0, -1),
    topCache = new Map(),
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

function placeFrontGeometry(geometry, centerX, centerY, centerZ, side = 1) {
  const positions = geometry.getAttribute("position");
  for (let i = 0; i < positions.count; i++) {
    positions.setXYZ(
      i,
      centerX + side * positions.getX(i),
      centerY + positions.getY(i),
      centerZ + positions.getZ(i),
    );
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

function createFrontIntakeGeometry() {
  const outerPoints = [
      [-0.57, -0.28],
      [0.38, -0.28],
      [0.65, -0.1],
      [0.65, 0.12],
      [0.42, 0.31],
      [-0.49, 0.31],
      [-0.68, 0.15],
      [-0.68, -0.13],
    ],
    openingPoints = [
      [-0.45, -0.18],
      [0.31, -0.18],
      [0.5, -0.06],
      [0.5, 0.08],
      [0.32, 0.2],
      [-0.38, 0.2],
      [-0.49, 0.1],
      [-0.49, -0.08],
    ],
    outline = polygonShape(outerPoints);
  outline.holes.push(polygonPath(openingPoints));
  return {
    frame: new THREE.ExtrudeGeometry(outline, {
      depth: 0.1,
      bevelEnabled: true,
      bevelSegments: 2,
      bevelSize: 0.025,
      bevelThickness: 0.018,
      steps: 1,
      curveSegments: 8,
    }),
    opening: new THREE.ShapeGeometry(polygonShape(openingPoints), 8),
  };
}

function addFrontAssembly(ship, model, sourceMaterial) {
  const surface = createSurfaceSamplers(model),
    orangeMetal = shipMaterial(sourceMaterial, "#d48a45", {
      metalness: 0.78,
      roughness: 0.28,
    }),
    brightTitanium = shipMaterial(sourceMaterial, "#b9c0c1", {
      metalness: 0.84,
      roughness: 0.24,
    }),
    darkTitanium = shipMaterial(sourceMaterial, "#343c42", {
      metalness: 0.78,
      roughness: 0.3,
    }),
    vectorCore = new THREE.MeshStandardMaterial({
      color: "#073444",
      emissive: "#14bde7",
      emissiveIntensity: 1.4,
      metalness: 0.58,
      roughness: 0.22,
    }),
    cockpitArmor = shipMaterial(sourceMaterial, "#d8cfb6", {
      metalness: 0.52,
      roughness: 0.36,
    }),
    cockpitTrim = shipMaterial(sourceMaterial, "#292f35", {
      metalness: 0.72,
      roughness: 0.3,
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

  const cockpitFrontY = 8.7,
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

  const intakeGeometry = createFrontIntakeGeometry();
  for (const side of [-1, 1]) {
    const centerX = side * 2.18, centerY = 1.08,
      intakeName = side < 0 ? "left" : "right",
      centerZ = (surface.front(centerX, centerY) ?? 2.9) + 0.035;
    addFrontPart(
      ship,
      `pg0847-intake-${intakeName}-armored-rim`,
      placeFrontGeometry(intakeGeometry.frame.clone(), centerX, centerY, centerZ, side),
      brightTitanium,
    );
    addFrontPart(
      ship,
      `pg0847-intake-${intakeName}-shadow-cavity`,
      placeFrontGeometry(intakeGeometry.opening.clone(), centerX, centerY, centerZ + 0.025, side),
      darkTitanium,
    );
    addFrontPart(
      ship,
      `pg0847-vector-core-${intakeName}`,
      placeFrontGeometry(
        new THREE.BoxGeometry(0.22, 0.13, 0.018),
        centerX,
        centerY,
        centerZ + 0.046,
        side,
      ),
      vectorCore,
    );
    for (let slot = 0; slot < 5; slot++) {
      addFrontPart(
        ship,
        `pg0847-intake-${intakeName}-louver-${slot + 1}`,
        placeFrontGeometry(
          new THREE.BoxGeometry(0.88 - Math.abs(slot - 2) * 0.1, 0.028, 0.016),
          centerX,
          centerY - 0.2 + slot * 0.09,
          centerZ + 0.055,
          side,
        ),
        slot === 2 ? brightTitanium : darkTitanium,
      );
    }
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
      part.castShadow = true;
      part.receiveShadow = true;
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
