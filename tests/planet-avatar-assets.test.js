const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path");

test("the detailed EVA avatar is a deferred, animated CC0 model with a lightweight fallback", () => {
  const root = path.resolve(__dirname, ".."),
    file = fs.readFileSync(path.join(root, "public/models/astronaut-lod1.glb")),
    jsonLength = file.readUInt32LE(12),
    gltf = JSON.parse(file.toString("utf8", 20, 20 + jsonLength).trim()),
    license = fs.readFileSync(path.join(root, "public/models/README.txt"), "utf8"),
    models = fs.readFileSync(path.join(root, "src/planet/models.js"), "utf8"),
    runtime = fs.readFileSync(path.join(root, "src/planet/astronaut-runtime.js"), "utf8"),
    scene = fs.readFileSync(path.join(root, "src/planet/scene.js"), "utf8");
  assert.equal(file.toString("ascii", 0, 4), "glTF");
  assert.equal(file.readUInt32LE(8), file.length);
  assert.ok(gltf.extensionsUsed.includes("EXT_meshopt_compression"));
  assert.ok(gltf.extensionsUsed.includes("KHR_texture_basisu"));
  assert.deepEqual(gltf.animations.map((clip) => clip.name), ["idle", "look_around", "walk", "wave"]);
  assert.match(license, /CC0 1\.0 Universal/);
  assert.match(models, /import\("\.\/astronaut-runtime\.js"\)/);
  assert.match(scene, /loadAstronautAsset\(renderer\)/);
  assert.match(scene, /host\.dataset\.avatarModel = "lightweight"/);
  assert.match(runtime, /new THREE\.AnimationMixer\(astronaut\)/);
  assert.match(runtime, /upperarm_R/);
  assert.match(runtime, /hand_R/);
});
