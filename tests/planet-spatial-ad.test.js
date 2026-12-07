const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  { createIncompleteHoneycomb } = require("../src/planet/spatial-ad-mesh.cjs");

const root = path.join(__dirname, "..");

test("universe campaigns render as a clickable 3D billboard beside the selected world", () => {
  const scene = fs.readFileSync(
      path.join(root, "src/planet/universe-scene.js"),
      "utf8",
    ),
    view = fs.readFileSync(path.join(root, "src/planet/UniverseView.jsx"), "utf8");
  assert.match(scene, /createIncompleteHoneycomb\(1, 0\.58\)/);
  assert.match(scene, /adGeometry\.setIndex/);
  assert.doesNotMatch(scene, /new THREE\.PlaneGeometry\(1, 0\.58/);
  assert.match(scene, /adHoneycombMesh/);
  assert.match(scene, /new THREE\.VideoTexture\(video\)/);
  assert.match(scene, /video\.muted = true/);
  assert.match(scene, /video\.loop = true/);
  assert.match(scene, /video\.playsInline = true/);
  assert.match(scene, /now \* 0\.000055/);
  assert.match(scene, /camera\.aspect/);
  assert.match(scene, /spatialAdGroup\.scale\.set\(width, width, width\)/);
  assert.match(scene, /setAdvertisement: \(banner\)/);
  assert.match(scene, /onAdvertisement\?\.\(adBanner\)/);
  assert.match(scene, /spatialAdGroup\.position/);
  assert.match(view, /api\/public\/feature\?slot=universe/);
  assert.match(view, /Ver pauta/);
  assert.match(view, /openParcharAdPreview/);
  assert.match(fs.readFileSync(path.join(root, "public/ads.js"), "utf8"), /window\.openParcharAdPreview/);
});

test("active posts signal their planets with moons and the bottom menu stays above legacy ads", () => {
  const scene = fs.readFileSync(
      path.join(root, "src/planet/universe-scene.js"),
      "utf8",
    ),
    api = fs.readFileSync(path.join(root, "lib/planet-community.js"), "utf8"),
    css = fs.readFileSync(path.join(root, "public/planeta.css"), "utf8"),
    ads = fs.readFileSync(path.join(root, "public/ads.js"), "utf8"),
    html = fs.readFileSync(path.join(root, "public/planeta.html"), "utf8");
  assert.match(scene, /const activityMoons = makePool/);
  assert.match(scene, /worldStatus\.publications > 0/);
  assert.match(api, /AS publications FROM planet_owners/);
  assert.match(api, /cp\.status='activo'/);
  assert.match(css, /\.pl-world-choice\s*\{\s*position: absolute;\s*bottom: calc\(var\(--ad-height\) \+ 10px\)/);
  assert.match(css, /data-spatial-ad="true"\] > \.ad-banner\s*\{\s*display: none/);
  assert.match(ads, /document\.body\.dataset\.spatialAd/);
  assert.match(html, /planet\.bundle\.js\?v=26/);
  assert.match(html, /ads\.js\?v=121/);
});

test("space advertisement mesh is an irregular, incomplete honeycomb", () => {
  const mesh = createIncompleteHoneycomb(),
    repeated = createIncompleteHoneycomb();
  assert.deepEqual(mesh, repeated);
  assert.ok(mesh.cells > 20);
  assert.ok(mesh.omittedCells > 0);
  assert.ok(mesh.omittedEdges > 15);
  assert.ok(mesh.edges > 80);
  assert.equal(mesh.positions.length, mesh.cells * 21);
  assert.equal(mesh.indices.length, mesh.cells * 18);
  assert.equal(mesh.positions.length % 3, 0);
  assert.equal(mesh.uvs.length, (mesh.positions.length / 3) * 2);

  for (let index = 0; index < mesh.positions.length; index += 3) {
    assert.ok(mesh.positions[index] >= -0.5 && mesh.positions[index] <= 0.5);
    assert.ok(mesh.positions[index + 1] >= -0.29 && mesh.positions[index + 1] <= 0.29);
  }
  assert.ok(mesh.indices.every((index) => index < mesh.positions.length / 3));
  assert.equal(mesh.edgePositions.length % 6, 0);
  assert.ok(mesh.edgePositions.length > 80 * 6);
});
