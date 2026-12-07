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
    edges = new Map(),
    omittedEdges = new Set();
  let cells = 0,
    omittedCells = 0;

  for (let q = -10; q <= 10; q++) {
    for (let row = -10; row <= 10; row++) {
      const centerX = 1.5 * radius * q,
        centerY = SQRT3 * radius * (row + q / 2);
      if (
        Math.abs(centerX) > width / 2 + radius ||
        Math.abs(centerY) > height / 2 + radius
      ) continue;
      if (noise(q, row, 3) < 0.2) {
        omittedCells++;
        continue;
      }
      cells++;
      const hex = [];
      for (let corner = 0; corner < 6; corner++) {
        const angle = (corner * Math.PI) / 3,
          x = centerX + radius * Math.cos(angle),
          y = centerY + radius * Math.sin(angle) * (SQRT3 / 2),
          key = vertexKey(x, y),
          [ix, iy] = key.split(":").map(Number);
        if (!vertices.has(key)) {
          const warp = radius * 0.18;
          vertices.set(key, [
            x + (noise(ix, iy, 11) - 0.5) * warp,
            y + (noise(ix, iy, 17) - 0.5) * warp,
          ]);
        }
        hex.push(key);
      }

      for (let corner = 0; corner < 6; corner++) {
        const a = hex[corner],
          b = hex[(corner + 1) % 6],
          key = a < b ? `${a}|${b}` : `${b}|${a}`;
        if (keyNoise(key, 29) < 0.11) {
          omittedEdges.add(key);
          continue;
        }
        const [start, end] = [vertices.get(a), vertices.get(b)];
        if (
          start[0] < -width / 2 || start[0] > width / 2 ||
          end[0] < -width / 2 || end[0] > width / 2 ||
          start[1] < -height / 2 || start[1] > height / 2 ||
          end[1] < -height / 2 || end[1] > height / 2
        ) continue;
        edges.set(key, [start, end]);
      }
    }
  }

  const positions = [];
  for (const [start, end] of edges.values()) {
    for (const [x, y] of [start, end]) {
      positions.push(x, y, -0.12 * (1 - 4 * x * x) + 0.0015);
    }
  }

  return {
    positions: Float32Array.from(positions),
    cells,
    omittedCells,
    omittedEdges: omittedEdges.size,
    edges: edges.size,
  };
}

module.exports = { createIncompleteHoneycomb };
