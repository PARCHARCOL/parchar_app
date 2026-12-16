/* Copyright (c) JOSIDIA. Parchar source attribution. */
const test = require("node:test"),
  assert = require("node:assert/strict"),
  crypto = require("node:crypto"),
  fs = require("node:fs"),
  path = require("node:path");

test("the approved human astronaut model stays byte-for-byte pinned", () => {
  const model = fs.readFileSync(
    path.resolve(__dirname, "../public/models/parchar-astronaut.glb"),
  );
  assert.equal(
    crypto.createHash("sha256").update(model).digest("hex"),
    "05b9c286917bb380cf5cb8bc305787e83aabf7d8f670a9c9e46f1680002b73bc",
  );
});

test("the rigged astronaut loads before the planet is shown and is shared by visitors", () => {
  const root = path.resolve(__dirname, ".."),
    runtime = fs.readFileSync(path.join(root, "src/planet/astronaut-runtime.js"), "utf8"),
    scene = fs.readFileSync(path.join(root, "src/planet/scene.js"), "utf8"),
    html = fs.readFileSync(path.join(root, "public/planeta.html"), "utf8"),
    worker = fs.readFileSync(path.join(root, "public/service-worker.js"), "utf8"),
    glb = fs.readFileSync(path.join(root, "public/models/parchar-astronaut.glb"));
  const jsonLength = glb.readUInt32LE(12),
    asset = JSON.parse(glb.toString("utf8", 20, 20 + jsonLength));
  assert.match(scene, /makePlayerAvatar\(avatarKind, astronautAsset\)/);
  assert.match(scene, /host\.dataset\.avatarModel = astronautActive/);
  assert.match(scene, /next !== "classic" && astronautAsset/);
  assert.match(scene, /loadAstronautAsset\(renderer\)\.catch/);
  assert.match(scene, /upgradeExplorer\(model, astronautAsset, \(\) => \{\}, \{ variant: next \}\)/);
  assert.match(runtime, /parchar-astronaut\.glb/);
  assert.match(runtime, /parchar-uniform-patch/);
  assert.match(runtime, /userData\?\.dimensions_m/);
  assert.match(runtime, /sourceHeight = dimensions\[2\] \|\| 1\.9/);
  assert.match(runtime, /variant === "woman" \? "#a85e79" : "#b9782d"/);
  assert.match(runtime, /patch\.position\.set\(-8, 25, 17\.5\)/);
  assert.doesNotMatch(runtime, /mat\.color\?\.set|RoundedBoxGeometry/);
  assert.ok(asset.materials[0].pbrMetallicRoughness.baseColorTexture);
  assert.ok(asset.animations.some(({ name }) => name === "walk"));
  assert.ok(asset.animations.some(({ name }) => name === "run"));
  assert.match(html, /planet\.bundle\.js\?v=\d+/);
  assert.match(worker, /parchar-shell-v\d+/);
  assert.match(worker, /models\/parchar-astronaut\.glb/);
});
