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

function createIncompleteHoneycomb(width = 1, height = 0.58) {
  const radius = Math.min(width / 18, height / 10),
    vertices = new Map(),
    surfacePositions = [],
    surfaceUvs = [],
    surfaceIndices = [],
    edgePositions = [],
    omittedEdges = new Set(),
    drawnEdges = new Set();
  let cells = 0,
    omittedCells = 0;

  function getVertex(x, y) {
    const key = vertexKey(x, y);
    if (!vertices.has(key)) {
      const [ix, iy] = key.split(":").map(Number),
        warp = radius * 0.18;
      vertices.set(key, [
        x + (noise(ix, iy, 11) - 0.5) * warp,
        y + (noise(ix, iy, 17) - 0.5) * warp,
      ]);
    }
    return vertices.get(key);
  }

  function addSurfaceVertex(x, y) {
    surfacePositions.push(x, y, -0.12 * (1 - 4 * x * x));
    surfaceUvs.push(x / width + 0.5, 0.5 - y / height);
  }

  for (let q = -10; q <= 10; q++) {
    for (let row = -10; row <= 10; row++) {
      const centerX = 1.5 * radius * q,
        centerY = SQRT3 * radius * (row + q / 2);
      if (
        Math.abs(centerX) > width / 2 + radius ||
        Math.abs(centerY) > height / 2 + radius
      ) continue;
      const nx = centerX / (width * 0.52),
        ny = centerY / (height * 0.52),
        angle = Math.atan2(ny, nx),
        outline = 1 + 0.12 * Math.sin(angle * 3 + 0.7) + 0.07 * Math.sin(angle * 6 - 0.9);
      if (nx * nx + ny * ny > outline * outline) continue;
      if (noise(q, row, 3) < 0.22) {
        omittedCells++;
        continue;
      }

      const hex = [];
      for (let corner = 0; corner < 6; corner++) {
        const angle = (corner * Math.PI) / 3,
          x = centerX + radius * Math.cos(angle),
          y = centerY + radius * Math.sin(angle) * (SQRT3 / 2),
          key = vertexKey(x, y);
        hex.push({ key, point: getVertex(x, y) });
      }

      if (hex.some(({ point: [x, y] }) =>
        x < -width / 2 || x > width / 2 || y < -height / 2 || y > height / 2
      )) continue;

      cells++;
      const center = [
          centerX + (noise(q, row, 41) - 0.5) * radius * 0.1,
          centerY + (noise(q, row, 43) - 0.5) * radius * 0.1,
        ],
        inset = 0.92,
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
    omittedCells,
    omittedEdges: omittedEdges.size,
    edges: drawnEdges.size,
  };
}

module.exports = { createIncompleteHoneycomb };
