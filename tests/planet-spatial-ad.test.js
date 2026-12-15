/* Copyright (c) JOSIDIA. Parchar source attribution. */
const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  { createIncompleteHoneycomb } = require("../src/planet/spatial-ad-mesh.cjs");

const root = path.join(__dirname, "..");

test("one active campaign is anchored as a readable honeycomb billboard in every galaxy", () => {
  const scene = fs.readFileSync(
      path.join(root, "src/planet/universe-scene.js"),
      "utf8",
    ),
    view = fs.readFileSync(path.join(root, "src/planet/UniverseView.jsx"), "utf8"),
    mesh = fs.readFileSync(path.join(root, "src/planet/spatial-ad-mesh.cjs"), "utf8"),
    api = fs.readFileSync(path.join(root, "server.js"), "utf8");
  assert.match(scene, /createIncompleteHoneycomb\(1\.2, 0\.68\)/);
  assert.match(scene, /adGeometry\.setIndex/);
  assert.doesNotMatch(scene, /new THREE\.PlaneGeometry\(1, 0\.58/);
  assert.match(scene, /const spatialAds = GALAXIES\.map\(\(galaxy\)/);
  assert.match(scene, /baseScale = small \? 1400 : 1250/);
  assert.match(scene, /group\.scale\.setScalar\(baseScale\)/);
  assert.match(scene, /systemAt\(galaxy\.sx, galaxy\.sz\)/);
  assert.match(scene, /placeSpatialAdPanel\(panel, adAnchor\)/);
  assert.doesNotMatch(scene, /galaxy\.sx - sx\) \* SECTOR_SIZE - \(small \? 250 : 680/);
  assert.match(scene, /host\.dataset\.spatialAdPanels = String\(spatialAds\.length\)/);
  assert.doesNotMatch(scene, /now \* 0\.000055/);
  assert.doesNotMatch(scene, /spatialAdGroup\.position/);
  assert.match(scene, /group\.quaternion\.copy\(camera\.quaternion\)/);
  assert.match(scene, /Boolean\(adBanner\?\.enabled\)/);
  assert.match(scene, /allSpatialAds\.some\(\(panel\) => panel\.group\.visible\)/);
  assert.match(scene, /new THREE\.VideoTexture\(video\)/);
  assert.match(scene, /video\.muted = true/);
  assert.match(scene, /video\.loop = true/);
  assert.match(scene, /video\.playsInline = true/);
  assert.match(mesh, /y \/ \(height \* 0\.82\) \+ 0\.5/);
  assert.match(scene, /setAdvertisement: \(banner\)/);
  assert.match(scene, /onAdvertisement\?\.\(adBanner\)/);
  assert.match(view, /api\/public\/feature\?slot=universe/);
  assert.match(view, /Ver pauta/);
  assert.match(view, /openParcharAdPreview/);
  assert.match(api, /FROM ad_campaigns\s+WHERE status = 'activa'/);
  assert.match(api, /hasAdCampaignCreative\(item\)/);
  assert.match(fs.readFileSync(path.join(root, "public/ads.js"), "utf8"), /window\.openParcharAdPreview/);
});

test("my planet stays reachable during travel and can cancel the current comet trip", () => {
  const view = fs.readFileSync(path.join(root, "src/planet/UniverseView.jsx"), "utf8"),
    app = fs.readFileSync(path.join(root, "src/planet/App.jsx"), "utf8");
  assert.match(view, /className="pl-icon pl-home-world"/);
  assert.match(view, /<span>Mi planeta<\/span>/);
  assert.match(view, /onCancelJourney\?\.\(journey\.id\)/);
  assert.match(view, /engine\.current\?\.cancelJourney\(\)/);
  assert.match(view, /planetApi\("\/me", \{ signal: controller\.signal \}\)/);
  assert.match(view, /loginUrl\(\)/);
  assert.match(app, /function cancelJourney\(id\)/);
  assert.match(app, /onCancelJourney=\{cancelJourney\}/);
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
  assert.match(css, /@media \(min-width: 1100px\) \{ \.pl-universe \.pl-navigation-modes \{ top: 12px; \} \}/);
  assert.match(html, /planet\.bundle\.js\?v=\d+/);
  assert.match(html, /planeta\.css\?v=\d+/);
  assert.match(html, /ads\.js\?v=121/);
  assert.match(fs.readFileSync(path.join(root, "public/service-worker.js"), "utf8"), /parchar-shell-v\d+/);
});

test("los paneles se anclan a las estrellas y el encuadre evita recortar la pauta", () => {
  const { PANEL_HEIGHT, PANEL_WIDTH, spatialAdScale } = require("../src/planet/spatial-ad-layout.cjs"),
    scene = fs.readFileSync(path.join(root, "src/planet/universe-scene.js"), "utf8"),
    drawStart = scene.indexOf("function drawSpatialAdvertisement"),
    drawEnd = scene.indexOf("function placeSpatialAdPanel", drawStart),
    draw = scene.slice(drawStart, drawEnd);
  for (const [aspect, distance] of [[0.46, 80], [0.46, 2500], [1.7, 80], [1.7, 2500]]) {
    const scale = spatialAdScale(distance, 55, aspect, 1400),
      viewHeight = 2 * distance * Math.tan((55 * Math.PI) / 360);
    assert.ok(PANEL_HEIGHT * scale <= viewHeight * 0.42 + 1e-6);
    assert.ok(PANEL_WIDTH * scale <= viewHeight * aspect * 0.88 + 1e-6);
  }
  assert.match(scene, /panel\.absolutePosition = new THREE\.Vector3\(star\.x, star\.y, star\.z\)/);
  assert.match(scene, /panel\.starRadius \+ scale \* 0\.34 \+ 8/);
  assert.match(scene, /panel\.routeCenterY = flightPoint\.y/);
  assert.match(scene, /placeSpatialAdPanel\(panel, adAnchor, panel\.routeCenterY\)/);
  assert.match(scene, /if \(Number\.isFinite\(routeCenterY\)\) panel\.group\.position\.y = routeCenterY/);
  assert.match(draw, /ctx\.fillText\("ANUNCIO"/);
  assert.doesNotMatch(draw, /advertiserName|VER PAUTA|Descubre esta marca|ctx\.font = "800/);
});

test("la luna de actividad abre las publicaciones del planeta desde el universo", () => {
  const scene = fs.readFileSync(path.join(root, "src/planet/universe-scene.js"), "utf8"),
    view = fs.readFileSync(path.join(root, "src/planet/UniverseView.jsx"), "utf8");
  assert.match(scene, /activityMoonWorlds\[mi\] = w\.id/);
  assert.match(scene, /Math\.max\(3\.2, w\.radius \* 0\.23\)/);
  assert.match(scene, /raycaster\.intersectObject\(activityMoons, false\)/);
  assert.match(scene, /onOpenActivity\?\.\(activityWorldId\)/);
  assert.match(view, /onOpenActivity: \(id\)/);
  assert.match(view, /setManage\(true\)/);
  assert.match(view, /toca su luna para verlas/);
});

test("los anuncios del viaje tienen un limite local y no crean peticiones por cometa", () => {
  const { MAX_TRAVEL_AD_STOPS, travelAdProgresses } = require("../src/planet/travel-ad-stops.cjs"),
    scene = fs.readFileSync(path.join(root, "src/planet/universe-scene.js"), "utf8"),
    view = fs.readFileSync(path.join(root, "src/planet/UniverseView.jsx"), "utf8"),
    journeySource = scene.slice(scene.indexOf("startJourney(journey, callbacks)"), scene.indexOf("cancelJourney()"));
  assert.equal(MAX_TRAVEL_AD_STOPS, 3);
  assert.deepEqual(travelAdProgresses({ x: 0, z: 0 }, { x: 1000, z: 0 }), [0.5]);
  const longTrip = travelAdProgresses({ x: 0, z: 0 }, { x: 100000, z: 0 });
  assert.equal(longTrip.length, MAX_TRAVEL_AD_STOPS);
  assert.ok(longTrip.every((progress) => progress > 0 && progress < 1));
  assert.deepEqual(longTrip, [...longTrip].sort((a, b) => a - b));
  assert.match(scene, /routeAds = Array\.from\(\{ length: 3 \}/);
  assert.match(scene, /panel\.absolutePosition\.x - sx \* SECTOR_SIZE/);
  assert.match(scene, /new THREE\.VideoTexture\(video\)/);
  assert.doesNotMatch(journeySource, /\bfetch\s*\(/);
  assert.equal((view.match(/fetch\("\/api\/public\/feature\?slot=universe"/g) || []).length, 1);
});

test("space advertisement mesh is an irregular, incomplete honeycomb", () => {
  const mesh = createIncompleteHoneycomb(),
    repeated = createIncompleteHoneycomb();
  assert.deepEqual(mesh, repeated);
  assert.ok(mesh.cells > 120);
  assert.ok(mesh.coreCells > 100);
  assert.ok(mesh.sideCells > 10);
  assert.ok(mesh.omittedCells > 0);
  assert.ok(mesh.omittedEdges > 15);
  assert.ok(mesh.edges > 80);
  assert.equal(mesh.positions.length, mesh.cells * 21);
  assert.equal(mesh.indices.length, mesh.cells * 18);
  assert.equal(mesh.positions.length % 3, 0);
  assert.equal(mesh.uvs.length, (mesh.positions.length / 3) * 2);

  for (let index = 0; index < mesh.positions.length; index += 3) {
    assert.ok(mesh.positions[index] >= -0.6 && mesh.positions[index] <= 0.6);
    assert.ok(mesh.positions[index + 1] >= -0.34 && mesh.positions[index + 1] <= 0.34);
  }
  assert.ok(mesh.indices.every((index) => index < mesh.positions.length / 3));
  assert.equal(mesh.edgePositions.length % 6, 0);
  assert.ok(mesh.edgePositions.length > 80 * 6);
});

test("el muro ofrece registro de usuario y devuelve a la persona al planeta elegido", () => {
  const panel = fs.readFileSync(path.join(root, "src/planet/SocialPanel.jsx"), "utf8"),
    accountApi = fs.readFileSync(path.join(root, "src/planet/community-api.js"), "utf8"),
    accountPage = fs.readFileSync(path.join(root, "public/clients.js"), "utf8");
  assert.match(panel, /cuenta gratuita de usuario/);
  assert.match(panel, /href=\{registerUrl\(world\.id\)\}/);
  assert.match(panel, /Ya tengo cuenta: iniciar sesion/);
  assert.match(accountApi, /next: "planet"/);
  assert.match(accountApi, /params\.set\("view", view\)/);
  assert.match(accountApi, /registerUrl = \(worldId\) => accountUrl\(worldId, "register"\)/);
  assert.match(accountPage, /requestedView === "register" \? requestedView : "login"/);
  assert.match(accountPage, /Cuenta creada\. Iniciando sesion/);
  assert.match(accountPage, /location\.replace\('\/planeta\.html#world='\+encodeURIComponent\(world\)\)/);
});
