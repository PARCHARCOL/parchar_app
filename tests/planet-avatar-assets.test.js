const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path");

test("the rigged astronaut loads before the planet is shown and is shared by visitors", () => {
  const root = path.resolve(__dirname, ".."),
    runtime = fs.readFileSync(path.join(root, "src/planet/astronaut-runtime.js"), "utf8"),
    scene = fs.readFileSync(path.join(root, "src/planet/scene.js"), "utf8"),
    html = fs.readFileSync(path.join(root, "public/planeta.html"), "utf8"),
    worker = fs.readFileSync(path.join(root, "public/service-worker.js"), "utf8"),
    glb = fs.readFileSync(path.join(root, "public/models/parchar-astronaut.glb"));
  const jsonLength = glb.readUInt32LE(12),
    asset = JSON.parse(glb.toString("utf8", 20, 20 + jsonLength));
  assert.match(scene, /makeExplorer\(\)/);
  assert.match(scene, /host\.dataset\.avatarModel = astronautActive/);
  assert.match(scene, /astronautAsset && upgradeExplorer\(avatar, astronautAsset\)/);
  assert.match(scene, /await loadAstronautAsset\(renderer\)/);
  assert.match(scene, /upgradeExplorer\(model, astronautAsset\)/);
  assert.match(runtime, /parchar-astronaut\.glb/);
  assert.match(runtime, /parchar-uniform-patch/);
  assert.match(runtime, /userData\?\.dimensions_m/);
  assert.match(runtime, /sourceHeight = dimensions\[2\] \|\| 1\.9/);
  assert.match(runtime, /suitMaterial\.color\.set\("#b9782d"\)/);
  assert.match(runtime, /patch\.position\.set\(-20, 30, 15\.15\)/);
  assert.doesNotMatch(runtime, /mat\.color\?\.set|RoundedBoxGeometry/);
  assert.ok(asset.materials[0].pbrMetallicRoughness.baseColorTexture);
  assert.ok(asset.animations.some(({ name }) => name === "walk"));
  assert.ok(asset.animations.some(({ name }) => name === "run"));
  assert.match(html, /planet\.bundle\.js\?v=\d+/);
  assert.match(worker, /parchar-shell-v\d+/);
  assert.match(worker, /models\/parchar-astronaut\.glb/);
});
