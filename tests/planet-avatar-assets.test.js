const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path");

test("the terrestrial EVA avatar stays the same while the planet loads", () => {
  const root = path.resolve(__dirname, ".."),
    models = fs.readFileSync(path.join(root, "src/planet/models.js"), "utf8"),
    scene = fs.readFileSync(path.join(root, "src/planet/scene.js"), "utf8");
  assert.match(scene, /makeExplorer\(\)/);
  assert.match(scene, /host\.dataset\.avatarModel = "terrestrial-eva"/);
  assert.doesNotMatch(scene, /loadAstronautAsset|upgradeExplorer|astronaut-lod1/);
  assert.doesNotMatch(models, /astronaut-runtime|loadAstronautAsset|upgradeExplorer/);
});
