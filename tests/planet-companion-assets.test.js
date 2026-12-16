/* Copyright (c) JOSIDIA. Parchar source attribution. */
const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path");

const root = path.resolve(__dirname, "..");

test("the realistic German Shepherd companion is rigged, textured, and attributed", () => {
  const file = fs.readFileSync(
      path.join(root, "public/models/parchar-german-shepherd.glb"),
    ),
    jsonLength = file.readUInt32LE(12),
    asset = JSON.parse(file.toString("utf8", 20, 20 + jsonLength)),
    attribution = fs.readFileSync(
      path.join(root, "public/models/GERMAN_SHEPHERD_ATTRIBUTION.txt"),
      "utf8",
    );
  assert.ok(asset.meshes.length > 0);
  assert.ok(asset.skins.length > 0);
  assert.ok(asset.images.length >= 3);
  assert.ok(asset.materials.some((material) => material.pbrMetallicRoughness?.baseColorTexture));
  assert.match(attribution, /3dskillup\.art/);
  assert.match(attribution, /CC BY 4\.0/);
});

test("the realistic dog upgrades the planet companion lazily with a procedural fallback", () => {
  const runtime = fs.readFileSync(
      path.join(root, "src/planet/companion-runtime.js"),
      "utf8",
    ),
    scene = fs.readFileSync(path.join(root, "src/planet/scene.js"), "utf8"),
    models = fs.readFileSync(path.join(root, "src/planet/models.js"), "utf8"),
    worker = fs.readFileSync(path.join(root, "public/service-worker.js"), "utf8"),
    html = fs.readFileSync(path.join(root, "public/planeta.html"), "utf8");
  assert.match(runtime, /loadAsync\("\/models\/parchar-german-shepherd\.glb"\)/);
  assert.match(scene, /loadGermanShepherdAsset\(\)[\s\S]*?installGermanShepherd\(pet, asset\)/);
  assert.match(models, /if \(detailedDog\) detailedDog\.visible = value === "dog"/);
  assert.match(worker, /parchar-shell-v329/);
  assert.doesNotMatch(worker, /models\/parchar-german-shepherd\.glb/);
  assert.match(html, /planet\.bundle\.js\?v=100/);
});
