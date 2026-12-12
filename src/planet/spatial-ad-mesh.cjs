/* Copyright (c) JOSIDIA. Parchar source attribution. */
const SQRT3 = Math.sqrt(3);

function noise(a, b, seed) {
  const value = Math.sin(a * 127.1 + b * 311.7 + seed * 74.7) * 43758.5453;
  return value - Math.floor(value);
}

function vertexKey(x, y) {
  return `${Math.round(x * 100000)}:${Math.round(y * 100000)}`;
}

function keyNoise(key, seed) {
  let hash = 2166136261 ^ seed;
  for (let index = 0; index < key.length; index++) {
    hash = Math.imul(hash ^ key.charCodeAt(index), 16777619);
  }
  return (hash >>> 0) / 4294967296;
}

function createIncompleteHoneycomb(width = 1.2, height = 0.68) {
  const radius = Math.min(width / 32, height / 19),
    vertices = new Map(),
    surfacePositions = [],
    surfaceUvs = [],
    surfaceIndices = [],
    edgePositions = [],
    omittedEdges = new Set(),
    drawnEdges = new Set();
  let cells = 0,
    coreCells = 0,
    sideCells = 0,
    omittedCells = 0;

  function getVertex(x, y) {
    const key = vertexKey(x, y);
    if (!vertices.has(key)) {
      const [ix, iy] = key.split(":").map(Number),
        warp = radius * 0.12;
      vertices.set(key, [
        x + (noise(ix, iy, 11) - 0.5) * warp,
        y + (noise(ix, iy, 17) - 0.5) * warp,
      ]);
    }
    return vertices.get(key);
  }

  function addSurfaceVertex(x, y) {
    surfacePositions.push(x, y, -0.12 * (1 - 4 * x * x));
    surfaceUvs.push(
      Math.max(0, Math.min(1, x / (width * 0.76) + 0.5)),
      Math.max(0, Math.min(1, y / (height * 0.82) + 0.5)),
    );
  }

  for (let q = -24; q <= 24; q++) {
    for (let row = -24; row <= 24; row++) {
      const centerX = 1.5 * radius * q,
        centerY = SQRT3 * radius * (row + q / 2);
      if (
        Math.abs(centerX) > width / 2 - radius * 0.7 ||
        Math.abs(centerY) > height / 2 - radius * 0.7
      ) continue;

      const nx = centerX / (width / 2),
        ny = centerY / (height / 2),
        angle = Math.atan2(ny, nx),
        edge = 1 + 0.065 * Math.sin(angle * 3 + 0.7) + 0.045 * Math.sin(angle * 6 - 0.9),
        core = Math.hypot(nx / 0.78, ny / 0.78) <= edge,
        sideCurve = Math.sin(nx * 5) * 0.17,
        sideSpan = 0.52 + 0.1 * Math.cos(nx * 6),
        wing =
          (nx < -0.64 && Math.abs(ny - sideCurve) < sideSpan) ||
          (nx > 0.64 && Math.abs(ny + sideCurve) < sideSpan * 0.92);

      if (!core && (!wing || noise(q, row, 3) < 0.38)) {
        if (wing) omittedCells++;
        continue;
      }

      const hex = [];
      for (let corner = 0; corner < 6; corner++) {
        const cornerAngle = (corner * Math.PI) / 3,
          x = centerX + radius * Math.cos(cornerAngle),
          y = centerY + radius * Math.sin(cornerAngle) * (SQRT3 / 2),
          key = vertexKey(x, y);
        hex.push({ key, point: getVertex(x, y) });
      }

      if (hex.some(({ point: [x, y] }) =>
        x < -width / 2 || x > width / 2 || y < -height / 2 || y > height / 2
      )) continue;

      cells++;
      if (core) coreCells++;
      else sideCells++;
      const center = [
          centerX + (noise(q, row, 41) - 0.5) * radius * 0.06,
          centerY + (noise(q, row, 43) - 0.5) * radius * 0.06,
        ],
        inset = core ? 0.985 : 0.9,
        tile = hex.map(({ point: [x, y] }) => [
          center[0] + (x - center[0]) * inset,
          center[1] + (y - center[1]) * inset,
        ]),
        base = surfacePositions.length / 3;

      addSurfaceVertex(center[0], center[1]);
      for (const [x, y] of tile) addSurfaceVertex(x, y);
      for (let corner = 0; corner < 6; corner++) {
        surfaceIndices.push(base, base + 1 + corner, base + 1 + ((corner + 1) % 6));

        const a = hex[corner].key,
          b = hex[(corner + 1) % 6].key,
          key = a < b ? `${a}|${b}` : `${b}|${a}`;
        if (keyNoise(key, 29) < 0.13) {
          omittedEdges.add(key);
          continue;
        }
        if (drawnEdges.has(key)) continue;
        drawnEdges.add(key);
        const [x1, y1] = tile[corner],
          [x2, y2] = tile[(corner + 1) % 6];
        edgePositions.push(
          x1, y1, -0.12 * (1 - 4 * x1 * x1) + 0.0015,
          x2, y2, -0.12 * (1 - 4 * x2 * x2) + 0.0015,
        );
      }
    }
  }

  return {
    positions: Float32Array.from(surfacePositions),
    uvs: Float32Array.from(surfaceUvs),
    indices: Uint16Array.from(surfaceIndices),
    edgePositions: Float32Array.from(edgePositions),
    cells,
    coreCells,
    sideCells,
    omittedCells,
    omittedEdges: omittedEdges.size,
    edges: drawnEdges.size,
  };
}

module.exports = { createIncompleteHoneycomb };
