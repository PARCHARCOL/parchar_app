/* Copyright (c) JOSIDIA. Parchar source attribution. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

// Change these fingerprints only after an explicit request to change the dog.
const approved = [
  ["public/models/parchar-german-shepherd.glb", "be9437953cc4e6fd62275b8cd0896e7be79b221d4284e8edf9a1b587429b9cff"],
  ["public/assets/parchar-shepherd-sprite.webp", "b671029e1ee5cfd06d2ba9469fb0c83f7b4376166765424ca26ea017d1d79077"],
  ["src/planet/shepherd-motion.js", "3cf5655d364fd33ee6c0e4437fc788c6b17c36c94844b91bf113c9ec5828842f"],
  ["src/planet/companion-runtime.js", "8be8e16704c7b89f678beb559b0d04df87352922194cecca6642255f95a9b6c2"],
  ["src/planet/models.js", "3c2ee0fe5cd29a662bb17e148f2fe0d2e7fb3a8a5d46bab4f18ca8725461181e"],
];

test("approved shepherd design and animation remain unchanged", () => {
  for (const [file, expected] of approved) {
    let data = fs.readFileSync(path.join(__dirname, "..", file));
    if (file.endsWith(".js")) {
      let source = data.toString("utf8").replace(/\r\n/g, "\n");
      if (file.endsWith("/models.js")) {
        const start = source.indexOf("export function makeCompanion()");
        assert.ok(start >= 0, "makeCompanion must remain present");
        source = source.slice(start);
      }
      data = Buffer.from(source);
    }
    assert.equal(crypto.createHash("sha256").update(data).digest("hex"), expected, file);
  }
});

test("approved shepherd scene and compatibility animation remain unchanged", () => {
  const sections = [
    ["src/planet/scene.js", "    const side = new THREE.Vector3().crossVectors(state.forward, state.normal),",
      "pet.animate(t, petSpeed, dt, reduced);", true, "6997ff167275583039979b9d4c7067e4ba97fb8474e15e1e3039a158da534103"],
    ["src/planet/canvas-planet.js", '    } else if (type === "pet" && item.kind === "dog") {',
      "    } else {\n      ellipse(p.x,p.y", false, "f979047de88a51ea7d9b8528a16010375c8dc1ec51221d4fe520499c33bfb7a0"],
  ];
  for (const [file, begin, end, includeEnd, expected] of sections) {
    const source = fs.readFileSync(path.join(__dirname, "..", file), "utf8").replace(/\r\n/g, "\n");
    const start = source.indexOf(begin), stop = source.indexOf(end, start);
    assert.ok(start >= 0 && stop > start, file);
    const section = source.slice(start, stop + (includeEnd ? end.length : 0));
    assert.equal(crypto.createHash("sha256").update(section).digest("hex"), expected, file);
  }
});
