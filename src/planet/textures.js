/* Copyright (c) JOSIDIA. Parchar source attribution. */
import * as THREE from "three";
import { random } from "./layout";
export function createTextures() {
  const maps = [];
  function canvasTexture(size, draw, repeat = 1) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    draw(canvas.getContext("2d"), size);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(repeat, repeat);
    texture.anisotropy = 4;
    maps.push(texture);
    return texture;
  }
  const grass = canvasTexture(
    512,
    (ctx, s) => {
      const rnd = random(62);
      ctx.fillStyle = "#b6c39b";
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 25000; i++) {
        ctx.strokeStyle = ["#5a724c77", "#d1d7a066", "#7e915c77", "#f0dfad33"][
          i % 4
        ];
        const x = rnd() * s,
          y = rnd() * s;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.quadraticCurveTo(
          x - 2 + rnd() * 4,
          y - 2,
          x - 3 + rnd() * 6,
          y - 2 - rnd() * 4,
        );
        ctx.stroke();
      }
    },
    16,
  );
  // Repeat counts use the sphere UV aspect ratio so close-up grass retains a consistent scale.
  grass.repeat.set(16, 8);
  const wood = canvasTexture(
    256,
    (ctx, s) => {
      const rnd = random(4);
      ctx.fillStyle = "#a5784c";
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 1200; i++) {
        ctx.strokeStyle = i % 2 ? "#e7c39144" : "#59371944";
        const x = rnd() * s;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.bezierCurveTo(x + 8, 70, x - 8, 170, x + 3, s);
        ctx.stroke();
      }
    },
    2,
  );
  const stone = canvasTexture(
    256,
    (ctx, s) => {
      const rnd = random(12);
      ctx.fillStyle = "#b7b3a4";
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 5000; i++) {
        ctx.fillStyle = i % 2 ? "#f4e6c14d" : "#584e463d";
        ctx.fillRect(rnd() * s, rnd() * s, 1 + rnd() * 3, 1 + rnd() * 3);
      }
    },
    4,
  );
  return {
    grass,
    wood,
    stone,
    dispose: () => maps.forEach((m) => m.dispose()),
  };
}
