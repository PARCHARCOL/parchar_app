const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path");

const root = path.join(__dirname, "..");

test("universe campaigns render as a clickable 3D billboard beside the selected world", () => {
  const scene = fs.readFileSync(
      path.join(root, "src/planet/universe-scene.js"),
      "utf8",
    ),
    view = fs.readFileSync(path.join(root, "src/planet/UniverseView.jsx"), "utf8");
  assert.match(scene, /new THREE\.PlaneGeometry\(1, 0\.46, 48, 12\)/);
  assert.match(scene, /viewDistance \* 0\.72/);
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
  assert.match(html, /planet\.bundle\.js\?v=22/);
  assert.match(html, /ads\.js\?v=121/);
});
