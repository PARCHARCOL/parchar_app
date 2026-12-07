import * as THREE from "three";
import { RADIUS } from "./spec";
export function createPostMarkers(scene) {
  const stem = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.12, 0.22, 0.65, 6),
      new THREE.MeshLambertMaterial({ color: "#b29772" }),
      30,
    ),
    rune = new THREE.InstancedMesh(
      new THREE.OctahedronGeometry(0.3),
      new THREE.MeshStandardMaterial({
        color: "#8de6d5",
        emissive: "#378779",
        emissiveIntensity: 0.5,
        roughness: 0.4,
      }),
      30,
    ),
    temp = new THREE.Object3D(),
    up = new THREE.Vector3(0, 1, 0),
    ray = new THREE.Raycaster(),
    pointer = new THREE.Vector2(),
    sphere = new THREE.Sphere(),
    point = new THREE.Vector3(),
    storyRing = new THREE.Group(),
    ring = new THREE.Mesh(
      new THREE.TorusGeometry(RADIUS + 2.7, 0.045, 5, 96),
      new THREE.MeshBasicMaterial({
        color: "#69f5ef",
        transparent: true,
        opacity: 0.68,
        depthWrite: false,
      }),
    );
  storyRing.rotation.x = Math.PI / 2;
  ring.material.blending = THREE.AdditiveBlending;
  storyRing.add(ring);
  const ringPoints = new THREE.BufferGeometry(),
    ringPositions = new Float32Array(48 * 3);
  for (let i = 0; i < 48; i++) {
    const angle = (i / 48) * Math.PI * 2;
    ringPositions[i * 3] = Math.cos(angle) * (RADIUS + 2.7);
    ringPositions[i * 3 + 1] = Math.sin(angle) * (RADIUS + 2.7);
    ringPositions[i * 3 + 2] = 0;
  }
  ringPoints.setAttribute("position", new THREE.BufferAttribute(ringPositions, 3));
  storyRing.add(
    new THREE.Points(
      ringPoints,
      new THREE.PointsMaterial({
        color: "#c7ffff",
        size: 0.4,
        transparent: true,
        opacity: 0.9,
        sizeAttenuation: true,
        depthWrite: false,
      }),
    ),
  );
  storyRing.visible = false;
  let items = [];
  const signs = new Map(),
    normal = new THREE.Vector3();
  function makeSign(p) {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 288;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#315852";
    ctx.beginPath();
    ctx.moveTo(10, 70);
    ctx.quadraticCurveTo(100, 4, 420, 22);
    ctx.quadraticCurveTo(512, 85, 494, 240);
    ctx.quadraticCurveTo(225, 295, 24, 250);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#bbdc9f";
    ctx.lineWidth = 6;
    ctx.stroke();
    const wrap = (value, y, font, maxLines) => {
      ctx.font = font;
      ctx.fillStyle = "#fff9de";
      const words = String(value || "").split(/\s+/);
      let line = "",
        lines = 0;
      for (const word of words) {
        if (ctx.measureText(line + word).width > 420 && line) {
          ctx.fillText(line, 44, y);
          y += 36;
          line = "";
          if (++lines >= maxLines) return;
        }
        line += word + " ";
      }
      if (lines < maxLines) ctx.fillText(line, 44, y);
    };
    wrap(p.title, 70, "bold 30px Trebuchet MS", 2);
    wrap(p.text, 150, "26px Trebuchet MS", 3);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2.8, 1.57),
      new THREE.MeshBasicMaterial({
        map: texture,
        transparent: true,
        side: THREE.DoubleSide,
      }),
    );
    mesh.position
      .set(...p.normal)
      .normalize()
      .multiplyScalar(RADIUS + 1.8);
    scene.add(mesh);
    return { mesh, texture, key: p.kind + p.title + "\n" + p.text };
  }
  stem.count = rune.count = 0;
  scene.add(stem, rune, storyRing);
  return {
    set(itemsIn) {
      items = itemsIn
        .filter((p) => p.status === "activo" && Array.isArray(p.normal))
        .slice(0, 30);
      const stories = items.filter((p) => p.kind === "story");
      storyRing.visible = stories.length > 0;
      const fade = stories.length
        ? stories.reduce(
            (sum, p) => sum + Math.max(0, Math.min(1, p.timeRemainingMs / 86400000)),
            0,
          ) / stories.length
        : 0;
      ring.material.opacity = 0.2 + fade * 0.55;
      storyRing.userData.fade = fade;
      storyRing.children[1].material.opacity = 0.3 + fade * 0.7;
      storyRing.children[1].geometry.setDrawRange(0, Math.max(4, Math.round(stories.length / 30 * 48)));
      for (const [id, sign] of signs)
        if (
          !items.some(
            (p) => p.id === id && sign.key === p.kind + p.title + "\n" + p.text,
          )
        ) {
          scene.remove(sign.mesh);
          sign.texture.dispose();
          sign.mesh.geometry.dispose();
          sign.mesh.material.dispose();
          signs.delete(id);
        }
      for (const p of items)
        if (p.kind !== "thought" && !signs.has(p.id))
          signs.set(p.id, makeSign(p));
      items.forEach((p, i) => {
        const n = new THREE.Vector3(...p.normal).normalize();
        temp.position.copy(n).multiplyScalar(RADIUS + 0.65);
        temp.quaternion.setFromUnitVectors(up, n);
        temp.scale.setScalar(p.kind === "thought" ? 0.56 : 1);
        temp.updateMatrix();
        stem.setMatrixAt(i, temp.matrix);
        temp.position.copy(n).multiplyScalar(RADIUS + 2.8);
        temp.scale.setScalar(p.kind === "thought" ? 1.35 : 1);
        temp.updateMatrix();
        rune.setMatrixAt(i, temp.matrix);
        rune.setColorAt(
          i,
          new THREE.Color(
            p.kind === "thought"
              ? "#ffd66e"
              : p.kind === "story"
                ? "#67f3e5"
                : "#8de6d5",
          ),
        );
      });
      stem.count = rune.count = items.length;
      stem.instanceMatrix.needsUpdate = rune.instanceMatrix.needsUpdate = true;
      if (rune.instanceColor) rune.instanceColor.needsUpdate = true;
    },
    update(camera) {
      if (storyRing.visible) {
        storyRing.rotation.z += 0.00045;
        const pulse = 0.78 + Math.sin(performance.now() * 0.0016) * 0.22;
        ring.material.opacity = (0.18 + storyRing.userData.fade * 0.48) * pulse;
      }
      for (const p of items) {
        const sign = signs.get(p.id);
        if (!sign) continue;
        normal.set(...p.normal).normalize();
        sign.mesh.up.copy(normal);
        sign.mesh.lookAt(camera.position);
      }
    },
    dispose() {
      for (const sign of signs.values()) sign.texture.dispose();
      signs.clear();
      storyRing.traverse((object) => {
        object.geometry?.dispose();
        object.material?.dispose();
      });
    },
    pick(x, y, canvas, camera) {
      const r = canvas.getBoundingClientRect();
      pointer.set(
        ((x - r.left) / r.width) * 2 - 1,
        (-(y - r.top) / r.height) * 2 + 1,
      );
      ray.setFromCamera(pointer, camera);
      sphere.center.set(0, 0, 0);
      sphere.radius = RADIUS;
      const surface = ray.ray.intersectSphere(sphere, point)
        ? point.distanceTo(camera.position)
        : Infinity;
      let found = null,
        distance = Infinity;
      for (const p of items) {
        sphere.center
          .set(...p.normal)
          .normalize()
          .multiplyScalar(RADIUS + 1.8);
        sphere.radius = 1.35;
        if (ray.ray.intersectSphere(sphere, point)) {
          const d = point.distanceTo(camera.position);
          if (d < distance && d <= surface + 0.4) {
            distance = d;
            found = p.id;
          }
        }
      }
      return found;
    },
  };
}
