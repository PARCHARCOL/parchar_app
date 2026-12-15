/* Copyright (c) JOSIDIA. Parchar source attribution. */
import { Matrix4, Vector3, Color } from "three";
import { RADIUS } from "./spec";
export function createHorizonCuller(meshes, props, colorize) {
  const entries = meshes.map((mesh) => ({
    mesh,
    records: Array.from({ length: mesh.count }, (_, i) => {
      if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
      const matrix = new Matrix4();
      mesh.getMatrixAt(i, matrix);
      const normal = new Vector3().setFromMatrixPosition(matrix).normalize(),
        color = mesh.instanceColor ? new Color() : null;
      if (color) mesh.getColorAt(i, color);
      return {
        matrix,
        normal,
        color,
        center: new Vector3().setFromMatrixPosition(matrix),
        radius:
          (mesh.geometry.boundingSphere.radius *
            new Vector3().setFromMatrixScale(matrix).length()) /
          Math.sqrt(3),
      };
    }),
  }));
  const last = new Vector3(Infinity, Infinity, Infinity),
    direction = new Vector3(),
    shade = new Color();
  const cull = (camera) => {
    if (last.distanceToSquared(camera) < 0.04) return;
    last.copy(camera);
    direction.copy(camera).normalize();
    // Retain a generous margin above the true horizon for tall crowns and buildings.
    const threshold = Math.cos(
      Math.acos(RADIUS / Math.max(RADIUS + 0.1, camera.length())) + 0.85,
    );
    for (const { mesh, records } of entries) {
      let count = 0;
      for (const record of records) {
        if (record.normal.dot(direction) < threshold) continue;
        mesh.setMatrixAt(count, record.matrix);
        if (record.color)
          mesh.setColorAt(
            count,
            colorize ? colorize(record.color, shade) : record.color,
          );
        count++;
      }
      mesh.count = count;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    for (const group of props.children)
      group.visible =
        group.position.clone().normalize().dot(direction) > threshold;
  };
  cull.invalidate = () => last.set(Infinity, Infinity, Infinity);
  return cull;
}
