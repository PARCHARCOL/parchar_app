/* Copyright (c) JOSIDIA. Parchar source attribution. */
import * as THREE from "three";
import {
  createSpaceControls,
  createSpaceMovement,
  SPACE_KEYS,
} from "./space-navigation";
import {
  BIOMES,
  SECTOR_SIZE,
  HOME_WORLD,
  defaultMapState,
  rebaseMap,
  sectorWindow,
  systemForWorld,
  systemAt,
  ORBIT_RADII,
} from "./worlds";
import { createLayout } from "./layout";
import { createCosmicSky } from "./cosmic-sky";
import { GALAXIES, stellarExposure } from "./astronomy";
import { getEnvironment } from "./environment";
import {
  createStellarTextures,
  createPlanetPreviewMaterial,
} from "./celestial";
import { createComets } from "./comets";
import { createFlightShips } from "./flight-ships";
import { assignJourneyLanes, pointOnJourney } from "./travel-path";
import { orbitalPosition } from "./orbits";
import { createIncompleteHoneycomb } from "./spatial-ad-mesh.cjs";
import { spatialAdScale } from "./spatial-ad-layout.cjs";
import { travelAdProgresses } from "./travel-ad-stops.cjs";
import { createCompatibleRenderer } from "./renderer";
import graphicsQuality from "./graphics-quality.cjs";

export function createUniverse(
  host,
  {
    state,
    onReady,
    onError,
    onSelect,
    onCatalog,
    onSave,
    onVisit,
    onAdvertisement,
    onOpenActivity,
  },
) {
  const small = host.clientWidth < 700,
    mobile = graphicsQuality.detectMobileGraphics(host.clientWidth),
    reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const renderer = createCompatibleRenderer(THREE, {
    antialias: true,
    powerPreference: mobile ? "low-power" : "high-performance",
  });
  const gl = renderer.getContext(),
    debug = gl.getExtension("WEBGL_debug_renderer_info"),
    software =
      debug &&
      /swiftshader|llvmpipe|basic render|software/i.test(
        gl.getParameter(debug.UNMASKED_RENDERER_WEBGL),
      );
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.3;
  const canvas = renderer.domElement;
  canvas.setAttribute(
    "aria-label",
    "Mapa tridimensional del universo de Parchar",
  );
  canvas.tabIndex = 0;
  host.append(canvas);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#03050a");
  const camera = new THREE.PerspectiveCamera(55, 1, 1, 20000),
    controls = createSpaceControls(camera, canvas);
  const sky = new THREE.HemisphereLight("#e9dcff", "#727f9c", 2.6),
    sun = new THREE.DirectionalLight("#fff1d1", 3);
  sun.position.set(-180, 400, 220);
  scene.add(sky, sun);
  const makePool = (geometry, material, capacity) => {
    const mesh = new THREE.InstancedMesh(geometry, material, capacity);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.count = 0;
    scene.add(mesh);
    return mesh;
  };
  const bodyMat = createPlanetPreviewMaterial(),
    waterMat = new THREE.MeshLambertMaterial({ color: "#ffffff" }),
    leavesMat = new THREE.MeshLambertMaterial({ color: "#ffffff" });
  const near = makePool(new THREE.SphereGeometry(1, 24, 16), bodyMat, 12),
    far = makePool(new THREE.SphereGeometry(1, 12, 8), bodyMat, 108),
    water = makePool(
      new THREE.SphereGeometry(1.012, 16, 8, 0, Math.PI * 2, 0, 0.1),
      waterMat,
      12,
    );
  const trunks = makePool(
      new THREE.CylinderGeometry(0.12, 0.23, 2.6, 6),
      new THREE.MeshLambertMaterial({ color: "#d3ac80" }),
      72,
    ),
    crowns = makePool(new THREE.SphereGeometry(1, 8, 6), leavesMat, 72);
  const houses = makePool(
      new THREE.BoxGeometry(4.8, 2.5, 3.7),
      new THREE.MeshLambertMaterial({ color: "#f4ead5" }),
      12,
    ),
    roofs = makePool(
      new THREE.ConeGeometry(3.7, 1.8, 4),
      new THREE.MeshLambertMaterial({ color: "#ffffff" }),
      12,
    );
  const rings = makePool(
    new THREE.TorusGeometry(1.38, 0.025, 5, 48),
    new THREE.MeshBasicMaterial({
      color: "#e8d09b",
      transparent: true,
      opacity: 0.6,
    }),
    108,
  );
  for (const [mesh, capacity] of [
    [near, 12],
    [far, 108],
  ]) {
    mesh.geometry.setAttribute(
      "stellarPosition",
      new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3),
    );
    mesh.geometry.setAttribute(
      "stellarTint",
      new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3),
    );
  }
  const stellarTextures = createStellarTextures(),
    stellarCores = makePool(
      new THREE.SphereGeometry(1, 24, 16),
      new THREE.MeshBasicMaterial({
        map: stellarTextures.grain,
        color: "#ffffff",
      }),
      9,
    ),
    stellarHalos = makePool(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        map: stellarTextures.corona,
        transparent: true,
        opacity: 0.6,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
      9,
    ),
    orbitGeometry = new THREE.BufferGeometry(),
    orbitLines = new THREE.LineSegments(
      orbitGeometry,
      new THREE.LineBasicMaterial({
        color: "#b3a8d7",
        transparent: true,
        opacity: 0.22,
      }),
    );
  scene.add(orbitLines);
  const comets = createComets(scene, stellarTextures.halo);
  const flightShips = createFlightShips(scene);
  const activityMoons = makePool(
    new THREE.SphereGeometry(1, 16, 12),
    new THREE.MeshBasicMaterial({ color: "#b4fff5" }),
    108,
  );
  const activityMoonWorlds = [];
  const adCanvas = document.createElement("canvas");
  adCanvas.width = 1200;
  adCanvas.height = 600;
  const adContext = adCanvas.getContext("2d");
  const adTexture = new THREE.CanvasTexture(adCanvas);
  adTexture.colorSpace = THREE.SRGBColorSpace;
  const adMaterial = new THREE.MeshBasicMaterial({
    map: adTexture,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const adHoneycomb = createIncompleteHoneycomb(1.2, 0.68),
    adGeometry = new THREE.BufferGeometry();
  adGeometry.setAttribute(
    "position",
    new THREE.BufferAttribute(adHoneycomb.positions, 3),
  );
  adGeometry.setAttribute("uv", new THREE.BufferAttribute(adHoneycomb.uvs, 2));
  adGeometry.setIndex(new THREE.BufferAttribute(adHoneycomb.indices, 1));
  adGeometry.computeVertexNormals();
  adGeometry.computeBoundingSphere();
  const adOverlayGeometry = adGeometry.clone();
  for (let i = 2; i < adOverlayGeometry.attributes.position.count * 3; i += 3) {
    adOverlayGeometry.attributes.position.array[i] += 0.003;
  }
  adOverlayGeometry.attributes.position.needsUpdate = true;
  adOverlayGeometry.computeBoundingSphere();
  const adOverlayMaterial = new THREE.MeshBasicMaterial({
      map: adTexture,
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    });
  const adHoneycombGeometry = new THREE.BufferGeometry();
  adHoneycombGeometry.setAttribute(
    "position",
    new THREE.BufferAttribute(adHoneycomb.edgePositions, 3),
  );
  const adLineMaterial = new THREE.LineBasicMaterial({
    color: "#9be9ed",
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  adHoneycombGeometry.computeBoundingSphere();
  const adAnchor = new THREE.Vector3(),
    adUp = new THREE.Vector3();
  // Panels share one campaign texture; only a few fixed trip stops are added locally.
  function makeSpatialAdPanel(id, galaxy = null) {
    const star = galaxy ? systemAt(galaxy.sx, galaxy.sz) : null,
      baseScale = small ? 1400 : 1250;
    const group = new THREE.Group(),
      surface = new THREE.Mesh(adGeometry, adMaterial),
      videoOverlay = new THREE.Mesh(adOverlayGeometry, adOverlayMaterial),
      honeycomb = new THREE.LineSegments(adHoneycombGeometry, adLineMaterial);
    surface.userData.isSpatialAdvertisement = true;
    videoOverlay.visible = false;
    group.add(surface, videoOverlay, honeycomb);
    group.scale.setScalar(baseScale);
    group.visible = false;
    group.userData.galaxyId = id;
    scene.add(group);
    return {
      galaxy,
      baseScale,
      starRadius: star?.star.radius || 0,
      group,
      surface,
      videoOverlay,
      absolutePosition: star ? new THREE.Vector3(star.x, star.y, star.z) : null,
    };
  }
  const spatialAds = GALAXIES.map((galaxy) => makeSpatialAdPanel(galaxy.id, galaxy)),
    routeAds = Array.from({ length: 3 }, (_, index) =>
      makeSpatialAdPanel(`route-${index + 1}`),
    ),
    allSpatialAds = [...spatialAds, ...routeAds];
  host.dataset.spatialAdPanels = String(spatialAds.length);
  host.dataset.travelAdCapacity = String(routeAds.length);
  let adImage = null,
    adBanner = null,
    adVideo = null,
    adVideoTexture = null,
    adVideoBlocked = false,
    adVideoStarting = false,
    lastAdRender = 0;
  function drawSpatialAdvertisement(videoOverlay = false) {
    const ctx = adContext;
    if (!ctx) return;
    ctx.clearRect(0, 0, 1200, 600);
    if (!videoOverlay) {
      ctx.fillStyle = "#07121f";
      ctx.fillRect(0, 0, 1200, 600);
      if (adImage?.complete && adImage.naturalWidth) {
        const scale = Math.max(1200 / adImage.width, 600 / adImage.height);
        ctx.drawImage(adImage, (1200 - adImage.width * scale) / 2, (600 - adImage.height * scale) / 2, adImage.width * scale, adImage.height * scale);
      }
    }
    ctx.save();
    ctx.fillStyle = "rgba(3, 9, 20, 0.76)";
    ctx.fillRect(24, 22, 154, 42);
    ctx.strokeStyle = "rgba(220, 250, 255, 0.72)";
    ctx.lineWidth = 2;
    ctx.strokeRect(24, 22, 154, 42);
    ctx.fillStyle = "#ffffff";
    ctx.font = "700 20px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText("ANUNCIO", 38, 43);
    ctx.restore();
    adTexture.needsUpdate = true;
  }

  function placeSpatialAdPanel(panel, anchor, routeCenterY = null) {
    const distance = camera.position.distanceTo(anchor),
      scale = spatialAdScale(distance, camera.fov, camera.aspect, panel.baseScale);
    panel.group.scale.setScalar(scale);
    adUp.set(0, 1, 0).applyQuaternion(camera.quaternion).normalize();
    panel.group.position
      .copy(anchor)
      .addScaledVector(adUp, panel.starRadius + scale * 0.34 + 8);
    if (Number.isFinite(routeCenterY)) panel.group.position.y = routeCenterY;
    panel.group.quaternion.copy(camera.quaternion);
  }

  function stopSpatialAdVideo() {
    if (adVideo) {
      adVideo.pause();
      adVideo.removeAttribute("src");
      adVideo.load();
    }
    adVideoTexture?.dispose();
    adVideo = null;
    adVideoTexture = null;
    adVideoBlocked = false;
    adVideoStarting = false;
    adMaterial.map = adTexture;
    adMaterial.needsUpdate = true;
    allSpatialAds.forEach((panel) => {
      panel.videoOverlay.visible = false;
    });
    delete host.dataset.spatialAdPlayback;
  }

  function showSpatialAdVideo(video) {
    if (adVideo !== video || !video.videoWidth) return;
    if (!adVideoTexture) {
      adVideoTexture = new THREE.VideoTexture(video);
      adVideoTexture.colorSpace = THREE.SRGBColorSpace;
      adVideoTexture.generateMipmaps = false;
    }
    adMaterial.map = adVideoTexture;
    adMaterial.needsUpdate = true;
    allSpatialAds.forEach((panel) => {
      panel.videoOverlay.visible = true;
    });
    drawSpatialAdvertisement(true);
    dirty = true;
  }

  function syncSpatialAdPlayback(userGesture = false) {
    if (!adVideo) return;
    const shouldPlay =
      allSpatialAds.some((panel) => panel.group.visible) &&
      !paused &&
      !document.hidden;
    if (!shouldPlay) {
      if (!adVideo.paused) adVideo.pause();
      adVideoStarting = false;
      return;
    }
    if (adVideo.paused && !adVideoStarting && (!adVideoBlocked || userGesture)) {
      adVideoBlocked = false;
      adVideoStarting = true;
      const video = adVideo;
      video.play().then(() => {
        if (adVideo === video) {
          adVideoStarting = false;
          host.dataset.spatialAdPlayback = "playing";
          showSpatialAdVideo(video);
          dirty = true;
        }
      }).catch(() => {
        if (adVideo !== video) return;
        adVideoStarting = false;
        adVideoBlocked = true;
        host.dataset.spatialAdPlayback = "tap-to-play";
        adMaterial.map = adTexture;
        adMaterial.needsUpdate = true;
        allSpatialAds.forEach((panel) => {
          panel.videoOverlay.visible = false;
        });
        drawSpatialAdvertisement();
        dirty = true;
      });
    }
  }

  function startSpatialAdVideo(source) {
    const video = document.createElement("video");
    video.crossOrigin = "anonymous";
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    video.autoplay = true;
    video.preload = "auto";
    video.addEventListener("loadeddata", () => showSpatialAdVideo(video));
    video.addEventListener("playing", () => {
      if (adVideo !== video) return;
      adVideoStarting = false;
      showSpatialAdVideo(video);
      host.dataset.spatialAdPlayback = "playing";
      dirty = true;
    });
    video.addEventListener("error", () => {
      if (adVideo !== video) return;
      stopSpatialAdVideo();
      drawSpatialAdvertisement();
      dirty = true;
    });
    adVideo = video;
    video.src = source;
    video.load();
  }

  drawSpatialAdvertisement();
  const marker = new THREE.Mesh(
    new THREE.TorusGeometry(1, 0.027, 6, 64),
    new THREE.MeshBasicMaterial({ color: "#ffda78" }),
  );
  scene.add(marker);
  const spaceSky = createCosmicSky(scene, {
    small: mobile,
    reduced,
    pixelRatio: renderer.getPixelRatio(),
  });
  host.dataset.skyReady = "true";
  host.dataset.skyStyle = "sharp-stars";
  host.dataset.skyStars = String(spaceSky.starCount);
  const temp = new THREE.Object3D(),
    root = new THREE.Object3D(),
    matrix = new THREE.Matrix4(),
    axis = new THREE.Vector3(0, 1, 0),
    color = new THREE.Color(),
    raycaster = new THREE.Raycaster(),
    pointer = new THREE.Vector2(),
    sphere = new THREE.Sphere(),
    point = new THREE.Vector3();
  const memory = state || defaultMapState(),
    keys = new Set(),
    pointers = new Set();
  let sx = memory.sx,
    sz = memory.sz,
    selected = memory.selected || "",
    worlds = [],
    systems = [],
    orbitId = "",
    conditions = new Map(),
    disposed = false,
    paused = false,
    dirty = true,
    frame,
    last = performance.now(),
    lastEnvironment = -Infinity,
    lastLoad = "",
    drag = null,
    multi = false,
    flight = null,
    travelers = [],
    cometJourneys = [],
    previousComets = 0,
    orbitTime = Date.now(),
    lastOrbitFrame = 0;
  const orbitBindings = [],
    orbitPoint = {},
    orbitMatrix = new THREE.Matrix4();
  const flightPoint = {}, flightProbe = {},
    flightDirection = new THREE.Vector3(), flightSide = new THREE.Vector3(),
    flightUp = new THREE.Vector3(0, 1, 0), flightLook = new THREE.Vector3();
  function updateFlightCamera(progress, target) {
    const ahead = progress < 0.998;
    pointOnJourney(flight.from, flight.to, ahead ? progress + 0.002 : progress - 0.002,
      flightProbe, orbitTime, true, flight.lane);
    flightDirection.set(flightProbe.x - flightPoint.x, flightProbe.y - flightPoint.y,
      flightProbe.z - flightPoint.z).multiplyScalar(ahead ? 1 : -1).normalize();
    if (flightDirection.lengthSq() < 1e-8) flightDirection.set(0, 0, 1);
    flightSide.crossVectors(flightDirection, flightUp).normalize();
    camera.position.copy(target).addScaledVector(flightDirection, -32)
      .addScaledVector(flightUp, 15).addScaledVector(flightSide, 14);
    camera.lookAt(flightLook.copy(target).addScaledVector(flightDirection, 3));
  }
  const lastCenter = new THREE.Vector3(Infinity, 0, Infinity);
  let lastDistance = 0;
  let firstResize = true;
  controls.addEventListener("change", () => {
    dirty = true;
  });
  controls.target.fromArray(memory.target);
  camera.up.fromArray(memory.up || [0, 1, 0]).normalize();
  const initialOffset = new THREE.Vector3(...memory.offset);
  if (!state && small) initialOffset.multiplyScalar(1.35);
  camera.position.copy(controls.target).add(initialOffset);
  controls.setMode(memory.navigation || "move", true);
  controls.update();
  const moveInSpace = createSpaceMovement(camera, controls.target);
  const relative = (w) => {
    const p = orbitalPosition(w, orbitTime, orbitPoint);
    return new THREE.Vector3(
      p.x - sx * SECTOR_SIZE,
      p.y,
      p.z - sz * SECTOR_SIZE,
    );
  };
  function bindOrbit(mesh, index, world) {
    mesh.getMatrixAt(index, orbitMatrix);
    orbitBindings.push({
      mesh,
      index,
      world,
      matrix: orbitMatrix.clone(),
      origin: relative(world),
    });
  }
  function animateOrbits() {
    const meshes = new Set();
    for (const binding of orbitBindings) {
      const p = orbitalPosition(binding.world, orbitTime, orbitPoint),
        e = binding.matrix.elements;
      orbitMatrix.copy(binding.matrix);
      orbitMatrix.elements[12] =
        e[12] + p.x - sx * SECTOR_SIZE - binding.origin.x;
      orbitMatrix.elements[13] = e[13] + p.y - binding.origin.y;
      orbitMatrix.elements[14] =
        e[14] + p.z - sz * SECTOR_SIZE - binding.origin.z;
      binding.mesh.setMatrixAt(binding.index, orbitMatrix);
      meshes.add(binding.mesh);
    }
    meshes.forEach((mesh) => {
      mesh.instanceMatrix.needsUpdate = true;
    });
    host.dataset.orbitTime = String(orbitTime);
    const chosen = worlds.find((w) => w.id === selected);
    if (chosen)
      host.dataset.orbitPosition = JSON.stringify(relative(chosen).toArray());
    dirty = true;
  }
  function snapshot() {
    return {
      sx,
      sz,
      target: controls.target.toArray(),
      offset: camera.position.clone().sub(controls.target).toArray(),
      up: camera.up.toArray(),
      navigation: controls.mode,
      selected,
    };
  }
  function place(mesh, index, position, scale, quaternion, colorValue) {
    temp.position.copy(position);
    temp.scale.set(...(Array.isArray(scale) ? scale : [scale, scale, scale]));
    temp.quaternion.copy(quaternion || new THREE.Quaternion());
    temp.updateMatrix();
    mesh.setMatrixAt(index, temp.matrix);
    if (colorValue) mesh.setColorAt(index, color.set(colorValue));
  }
  function refresh(force = false) {
    const distance = camera.position.distanceTo(controls.target),
      radius = 1,
      centerX =
        sx + Math.floor((controls.target.x + SECTOR_SIZE / 2) / SECTOR_SIZE),
      centerZ =
        sz + Math.floor((controls.target.z + SECTOR_SIZE / 2) / SECTOR_SIZE),
      tag = `${centerX}:${centerZ}:${radius}`;
    if (
      !force &&
      tag === lastLoad &&
      lastCenter.distanceToSquared(controls.target) < 400 &&
      Math.abs(distance - lastDistance) < 25
    )
      return;
    if (tag !== lastLoad) {
      worlds = sectorWindow(centerX, centerZ, radius);
      systems = [
        ...new Map(worlds.map((w) => [w.systemId, systemForWorld(w)])).values(),
      ];
      orbitId = "";
      lastLoad = tag;
      onCatalog(worlds);
      if (selected && !worlds.some((w) => w.id === selected)) {
        selected = "";
        onSelect(null);
      }
    }
    lastCenter.copy(controls.target);
    lastDistance = distance;
    orbitBindings.length = 0;
    systems.forEach((s, i) =>
      place(stellarCores, i, relative(s), s.star.radius, null, s.star.color),
    );
    stellarCores.count = stellarHalos.count = systems.length;
    stellarCores.instanceMatrix.needsUpdate = true;
    if (stellarCores.instanceColor)
      stellarCores.instanceColor.needsUpdate = true;
    const sorted = [...worlds].sort(
      (a, b) =>
        relative(a).distanceToSquared(controls.target) -
        relative(b).distanceToSquared(controls.target),
    );
    const close = sorted
        .filter(
          (w) =>
            (w.radius / camera.position.distanceTo(relative(w))) *
              host.clientHeight >
            18,
        )
        .slice(0, 12),
      closeIds = new Set(close.map((w) => w.id));
    let ni = 0,
      fi = 0,
      ri = 0,
      ti = 0,
      mi = 0;
    activityMoonWorlds.length = 0;
    const identity = new THREE.Quaternion();
    for (const w of worlds) {
      const pos = relative(w),
        style = BIOMES[w.biome],
        worldStatus = conditions.get(w.id) || {},
        dryness = 1 - (worldStatus.health ?? 100) / 100;
      const pool = closeIds.has(w.id) ? near : far,
        index = closeIds.has(w.id) ? ni++ : fi++,
        system = systemForWorld(w),
        star = relative(system);
      place(
        pool,
        index,
        pos,
        w.radius,
        identity,
        new THREE.Color(style.ground)
          .lerp(new THREE.Color("#9b7759"), dryness * 0.9)
          .getHex(),
      );
      pool.geometry
        .getAttribute("stellarPosition")
        .setXYZ(index, star.x, star.y, star.z);
      bindOrbit(pool, index, w);
      if (worldStatus.publications > 0) {
        place(
          activityMoons,
          mi,
          pos.clone().add(new THREE.Vector3(w.radius * 1.65, w.radius * 0.45, 0)),
          Math.max(3.2, w.radius * 0.23),
          identity,
          "#b4fff5",
        );
        activityMoonWorlds[mi] = w.id;
        bindOrbit(activityMoons, mi++, w);
      }
      const tint = color
        .set(system.star.tint)
        .multiplyScalar(
          stellarExposure(
            system.star,
            Math.hypot(w.x - system.x, w.z - system.z),
          ),
        );
      pool.geometry
        .getAttribute("stellarTint")
        .setXYZ(index, tint.r, tint.g, tint.b);
      if (w.biome === "dorado") {
        const q = new THREE.Quaternion().setFromEuler(
          new THREE.Euler(1.1, 0, 0.3),
        );
        place(rings, ri++, pos, w.radius, q);
        bindOrbit(rings, ri - 1, w);
      }
    }
    close.forEach((w, i) => {
      const style = BIOMES[w.biome],
        pos = relative(w),
        layout = createLayout(w.seed, style),
        scale = w.radius / 18,
        dryness = 1 - ((conditions.get(w.id) || {}).health ?? 100) / 100;
      const n = layout.landmarks[1].normal,
        q = new THREE.Quaternion().setFromUnitVectors(axis, n);
      place(water, i, pos, w.radius, q, style.water);
      bindOrbit(water, i, w);
      const hn = layout.landmarks[0].normal,
        hq = new THREE.Quaternion().setFromUnitVectors(axis, hn);
      place(
        houses,
        i,
        pos.clone().addScaledVector(hn, w.radius + 1.3 * scale),
        scale,
        hq,
      );
      bindOrbit(houses, i, w);
      const rq = hq
        .clone()
        .multiply(new THREE.Quaternion().setFromAxisAngle(axis, Math.PI / 4));
      place(
        roofs,
        i,
        pos.clone().addScaledVector(hn, w.radius + 3.35 * scale),
        scale,
        rq,
        style.roof,
      );
      bindOrbit(roofs, i, w);
      for (const t of layout.trees.slice(0, 6)) {
        root.position.copy(pos).addScaledVector(t.normal, w.radius);
        root.quaternion.setFromUnitVectors(axis, t.normal);
        root.scale.setScalar(scale * t.scale);
        root.updateMatrix();
        temp.position.set(0, 1.3, 0);
        temp.scale.set(1, 1, 1);
        temp.quaternion.identity();
        temp.updateMatrix();
        trunks.setMatrixAt(
          ti,
          matrix.multiplyMatrices(root.matrix, temp.matrix),
        );
        temp.position.set(0, 3, 0);
        temp.scale.set(1.35, 1.2, 1.35);
        temp.updateMatrix();
        crowns.setMatrixAt(
          ti,
          matrix.multiplyMatrices(root.matrix, temp.matrix),
        );
        crowns.setColorAt(
          ti,
          color
            .set(style.leaves[ti % 4])
            .lerp(new THREE.Color("#a08b61"), dryness * 0.85),
        );
        bindOrbit(trunks, ti, w);
        bindOrbit(crowns, ti, w);
        ti++;
      }
    });
    for (const [mesh, count] of [
      [near, ni],
      [far, fi],
      [water, close.length],
      [houses, close.length],
      [roofs, close.length],
      [trunks, ti],
      [crowns, ti],
      [rings, ri],
      [activityMoons, mi],
    ]) {
      mesh.count = count;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      if (mesh === near || mesh === far) {
        mesh.geometry.getAttribute("stellarPosition").needsUpdate = true;
        mesh.geometry.getAttribute("stellarTint").needsUpdate = true;
      }
    }
    host.dataset.sector = `${centerX},${centerZ}`;
    host.dataset.activityMoons = String(mi);
    host.dataset.visibleWorlds = String(worlds.length);
    host.dataset.detailedWorlds = String(close.length);
    host.dataset.systems = JSON.stringify(
      systems.map((s) => ({
        id: s.id,
        star: s.starType,
        count: worlds.filter((w) => w.systemId === s.id).length,
      })),
    );
    dirty = true;
  }
  function selectWorld(id, focus = false) {
    const w = worlds.find((w) => w.id === id);
    if (!w) return;
    selected = w.id;
    onSelect(w);
    if (focus) {
      const dest = relative(w);
      camera.position.add(dest.clone().sub(controls.target));
      controls.target.copy(dest);
      controls.update();
    }
    dirty = true;
  }
  function focusSystem(id) {
    const system = systems.find((s) => s.id === id);
    if (!system) return;
    const target = relative(system);
    camera.position.add(target.clone().sub(controls.target));
    controls.target.copy(target);
    const offset = camera.position
      .clone()
      .sub(controls.target)
      .setLength(systemDistance());
    camera.position.copy(controls.target).add(offset);
    controls.update();
    const w =
      worlds.find((w) => w.id === selected && w.systemId === id) ||
      worlds.find((w) => w.systemId === id);
    if (w) selectWorld(w.id);
    dirty = true;
  }
  function systemDistance() {
    return Math.min(
      controls.maxDistance,
      (ORBIT_RADII[ORBIT_RADII.length - 1] + 100) /
        (Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) *
          Math.min(1, camera.aspect)),
    );
  }
  function overviewCamera() {
    camera.up.set(0, 1, 0);
    camera.position
      .copy(controls.target)
      .add(
        new THREE.Vector3(0, 1, 0.64)
          .normalize()
          .multiplyScalar(systemDistance()),
      );
  }
  function resize() {
    const w = host.clientWidth,
      h = Math.max(1, host.clientHeight);
    const ratio = graphicsQuality.pixelRatio({
      deviceRatio: devicePixelRatio, width: w, height: h, small, mobile, software,
    });
    if (renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    controls.handleResize();
    controls.maxDistance = 6500;
    if (firstResize && memory.overview) overviewCamera();
    firstResize = false;
    controls.update();
    refresh(true);
    dirty = true;
  }
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  function tick(now) {
    if (disposed) return;
    frame = requestAnimationFrame(tick);
    if (mobile && now - last < 1000 / 30 - 0.5) return;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (paused || document.hidden) return;
    if (
      !reduced &&
      now - lastOrbitFrame >= (software ? 100 : mobile ? 50 : 40)
    ) {
      orbitTime = Date.now();
      lastOrbitFrame = now;
      animateOrbits();
    }
    if (!flight && moveInSpace(keys, dt)) dirty = true;
    if (flight) {
      const progress = Math.max(
        0,
        Math.min(1, (now - flight.started) / (flight.ends - flight.started)),
      );
      pointOnJourney(
        flight.from,
        flight.to,
        progress,
        flightPoint,
        orbitTime,
        true,
        flight.lane,
      );
      const target = new THREE.Vector3(
        flightPoint.x - sx * SECTOR_SIZE,
        flightPoint.y,
        flightPoint.z - sz * SECTOR_SIZE,
      );
      controls.target.copy(target);
      updateFlightCamera(progress, target);
      flight.onProgress?.(progress);
      host.dataset.travelProgress = progress.toFixed(3);
      const destination = orbitalPosition(flight.to, orbitTime, orbitPoint);
      host.dataset.travelClearance = (
        Math.hypot(
          flightPoint.x - destination.x,
          flightPoint.y - destination.y,
          flightPoint.z - destination.z,
        ) - flight.to.radius
      ).toFixed(2);
      host.dataset.travelPhase =
        progress < 0.12 ? "departure" : progress > 0.82 ? "arrival" : "cruise";
      dirty = true;
      if (progress >= 1 && !flight.completed) {
        flight.completed = true;
        flight.onFinish();
        return;
      }
    } else controls.update();
    const next = rebaseMap(
      sx,
      sz,
      controls.target.toArray(),
      camera.position.toArray(),
    );
    // Rebase only after release so active touch/pan anchors stay continuous.
    if (next.changed && pointers.size === 0) {
      sx = next.sx;
      sz = next.sz;
      controls.target.fromArray(next.target);
      camera.position.fromArray(next.camera);
      if (!flight) controls.update();
      refresh(true);
      dirty = true;
    }
    refresh();
    flightShips.begin();
    let shipSlot = 0;
    const cometCount = comets.update(
      cometJourneys,
      now,
      sx,
      sz,
      camera,
      flight?.id,
      orbitTime,
      (slot, position, previous) => {
        const distance = position.distanceToSquared(camera.position);
        if (!(flight && slot === 0) && distance >= 900 * 900) return false;
        if (!flightShips.place(shipSlot, position, previous, (flight && slot === 0) || distance < 200 * 200))
          return false;
        shipSlot++;
        return true;
      },
    );
    if (cometCount || previousComets) dirty = true;
    previousComets = cometCount;
    host.dataset.comets = String(cometCount);
    host.dataset.flightShips = String(flightShips.count);
    host.dataset.otherComets = String(
      Math.max(0, cometCount - (flight && !flight.completed ? 1 : 0)),
    );
    if (now - lastEnvironment > 15000) {
      const light = getEnvironment();
      sun.intensity = 2 + light.key * 0.3;
      sky.intensity = 2 + light.hemisphere * 0.3;
      sun.color.copy(light.keyColor);
      bodyMat.uniforms.night.value = light.night;
      host.dataset.timeOfDay = light.phase;
      lastEnvironment = now;
      dirty = true;
    }
    const w = worlds.find((w) => w.id === selected);
    marker.visible = !!w;
    if (w) {
      marker.position.copy(relative(w));
      marker.scale.setScalar(w.radius * 1.18);
      marker.quaternion.copy(camera.quaternion);
    }
    let spatialAdVisible = false;
    for (const panel of spatialAds) {
      const { group } = panel;
      group.visible = Boolean(adBanner?.enabled);
      if (!group.visible) continue;
      adAnchor.set(
        panel.absolutePosition.x - sx * SECTOR_SIZE,
        panel.absolutePosition.y,
        panel.absolutePosition.z - sz * SECTOR_SIZE,
      );
      placeSpatialAdPanel(panel, adAnchor);
      spatialAdVisible = true;
    }
    for (const panel of routeAds) {
      const visible = Boolean(adBanner?.enabled && flight && panel.absolutePosition);
      panel.group.visible = visible;
      if (!visible) continue;
      adAnchor.set(
        panel.absolutePosition.x - sx * SECTOR_SIZE,
        panel.absolutePosition.y,
        panel.absolutePosition.z - sz * SECTOR_SIZE,
      );
      placeSpatialAdPanel(panel, adAnchor, panel.routeCenterY);
      spatialAdVisible = true;
    }
    syncSpatialAdPlayback();
    if (spatialAdVisible && now - lastAdRender >= (mobile ? 66 : 40)) {
      lastAdRender = now;
      dirty = true;
    }
    if (dirty) {
      const active =
        (w && systems.find((s) => s.id === w.systemId)) ||
        [...systems].sort(
          (a, b) =>
            relative(a).distanceToSquared(controls.target) -
            relative(b).distanceToSquared(controls.target),
        )[0];
      if (active && orbitId !== active.id) {
        const vertices = [];
        for (const radius of ORBIT_RADII)
          for (let i = 0; i < 96; i++) {
            const a = (i * Math.PI * 2) / 96,
              b = ((i + 1) * Math.PI * 2) / 96;
            vertices.push(
              Math.cos(a) * radius,
              0,
              Math.sin(a) * radius,
              Math.cos(b) * radius,
              0,
              Math.sin(b) * radius,
            );
          }
        orbitGeometry.setAttribute(
          "position",
          new THREE.Float32BufferAttribute(vertices, 3),
        );
        orbitId = active.id;
      }
      if (active) {
        orbitLines.position.copy(relative(active));
        orbitLines.position.y = 0;
      }
      systems.forEach((s, i) =>
        place(
          stellarHalos,
          i,
          relative(s),
          s.star.radius * 7,
          camera.quaternion,
          s.star.color,
        ),
      );
      stellarHalos.instanceMatrix.needsUpdate = true;
      if (stellarHalos.instanceColor)
        stellarHalos.instanceColor.needsUpdate = true;
      spaceSky.update(camera, now);
      renderer.render(scene, camera);
      dirty = false;
      host.dataset.drawCalls = String(renderer.info.render.calls);
      host.dataset.frames = String(renderer.info.render.frame);
      host.dataset.triangles = String(renderer.info.render.triangles);
      host.dataset.target = JSON.stringify([
        sx * SECTOR_SIZE + controls.target.x,
        sz * SECTOR_SIZE + controls.target.z,
      ]);
      host.dataset.distance = camera.position
        .distanceTo(controls.target)
        .toFixed(2);
      host.dataset.selected = selected;
      host.dataset.camera = JSON.stringify(camera.position.toArray());
      host.dataset.cameraUp = JSON.stringify(camera.up.toArray());
      host.dataset.cameraQuaternion = JSON.stringify(
        camera.quaternion.toArray(),
      );
      host.dataset.target3d = JSON.stringify(controls.target.toArray());
      host.dataset.navigation = controls.mode;
    }
  }
  const down = (e) => {
      pointers.add(e.pointerId);
      if (pointers.size > 1) multi = true;
      if (pointers.size === 1) {
        multi = false;
        drag = { x: e.clientX, y: e.clientY, max: 0 };
      }
    },
    move = (e) => {
      if (drag)
        drag.max = Math.max(
          drag.max,
          Math.hypot(e.clientX - drag.x, e.clientY - drag.y),
        );
    },
    up = (e) => {
      pointers.delete(e.pointerId);
      if (!pointers.size && drag) {
        if (!flight && !paused && !multi && drag.max < 8) {
          const r = canvas.getBoundingClientRect();
          pointer.set(
            ((e.clientX - r.left) / r.width) * 2 - 1,
            (-(e.clientY - r.top) / r.height) * 2 + 1,
          );
          raycaster.setFromCamera(pointer, camera);
          let chosen = null,
            activityWorldId = null,
            distance = Infinity;
          const adHit = adBanner?.enabled
            ? raycaster.intersectObjects(
                allSpatialAds
                  .filter((panel) => panel.group.visible)
                  .map((panel) => panel.surface),
                false,
              )[0]?.distance ?? Infinity
            : Infinity;
          for (const w of worlds) {
            sphere.center.copy(relative(w));
            sphere.radius = w.radius;
            if (raycaster.ray.intersectSphere(sphere, point)) {
              const d = point.distanceTo(camera.position);
              if (d < distance) {
                chosen = w;
                distance = d;
              }
            }
          }
          const moonHit = raycaster.intersectObject(activityMoons, false)[0];
          if (moonHit?.instanceId != null) {
            const id = activityMoonWorlds[moonHit.instanceId];
            if (id && moonHit.distance < distance) {
              activityWorldId = id;
              chosen = null;
              distance = moonHit.distance;
            }
          }
          let star = null;
          for (const s of systems) {
            sphere.center.copy(relative(s));
            sphere.radius = s.star.radius * 1.3;
            if (raycaster.ray.intersectSphere(sphere, point)) {
              const d = point.distanceTo(camera.position);
              if (d < distance) {
                star = s;
                distance = d;
              }
            }
          }
          if (adHit < distance) {
            syncSpatialAdPlayback(true);
            onAdvertisement?.(adBanner);
          }
          else if (star) focusSystem(star.id);
          else if (activityWorldId) onOpenActivity?.(activityWorldId);
          else if (chosen) selectWorld(chosen.id);
        }
        drag = null;
      }
    },
    cancel = () => {
      drag = null;
      pointers.clear();
      multi = false;
    };
  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", cancel);
  const keyDown = (e) => {
      if (
        flight ||
        paused ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.target.closest("input,select,textarea,dialog,button,a")
      )
        return;
      const key = e.key.toLowerCase();
      if (SPACE_KEYS.has(key)) {
        e.preventDefault();
        keys.add(key);
      }
      if (key === "enter" && selected) {
        e.preventDefault();
        onSave(snapshot());
        onVisit(worlds.find((w) => w.id === selected));
      }
    },
    keyUp = (e) => keys.delete(e.key.toLowerCase()),
    blur = () => {
      keys.clear();
      cancel();
      lastEnvironment = -Infinity;
      last = performance.now();
    };
  window.addEventListener("keydown", keyDown);
  window.addEventListener("keyup", keyUp);
  window.addEventListener("blur", blur);
  document.addEventListener("visibilitychange", blur);
  const syncAdOnVisibility = () => syncSpatialAdPlayback();
  document.addEventListener("visibilitychange", syncAdOnVisibility);
  const lost = (e) => {
    e.preventDefault();
    paused = true;
    onError(
      "El navegador interrumpio el 3D. Puedes volver a abrir el universo.",
    );
  };
  canvas.addEventListener("webglcontextlost", lost);
  resize();
  refresh(true);
  selectWorld(selected);
  host.dataset.ready = "true";
  host.dataset.mode = "universe";
  onReady();
  frame = requestAnimationFrame(tick);
  return {
    focusGalaxy: (id) => {
      const galaxy = GALAXIES.find((g) => g.id === id);
      if (!galaxy || flight) return;
      sx = galaxy.sx;
      sz = galaxy.sz;
      controls.target.set(0, 0, 0);
      overviewCamera();
      controls.update();
      refresh(true);
      selectWorld(`${sx * 3}:${sz}:0`);
      dirty = true;
    },
    sector: () => ({ sx, sz }),
    setTravels: (items) => {
      travelers = items.slice(0, 128);
      cometJourneys = flight ? [flight, ...travelers] : travelers;
      dirty = true;
    },
    startJourney(journey, callbacks) {
      if (flight) return;
      const started = performance.now();
      flight = {
        ...journey,
        ...callbacks,
        saved: snapshot(),
        started,
        ends: started + journey.duration,
      };
      cometJourneys = [flight, ...travelers];
      flight.lane = assignJourneyLanes(cometJourneys).get(flight.id) || null;
      controls.enabled = false;
      keys.clear();
      cancel();
      sx = journey.from.systemX;
      sz = journey.from.systemZ;
      pointOnJourney(
        journey.from,
        journey.to,
        0,
        flightPoint,
        orbitTime,
        true,
        flight.lane,
      );
      controls.target.set(
        flightPoint.x - sx * SECTOR_SIZE,
        flightPoint.y,
        flightPoint.z - sz * SECTOR_SIZE,
      );
      camera.up.set(0, 1, 0);
      updateFlightCamera(0, controls.target);
      const placedSystems = new Set();
      routeAds.forEach((panel) => {
        panel.absolutePosition = null;
        panel.routeCenterY = null;
        panel.group.visible = false;
      });
      let routeIndex = 0;
      for (const progress of travelAdProgresses(journey.from, journey.to)) {
        if (routeIndex >= routeAds.length) break;
        pointOnJourney(
          journey.from,
          journey.to,
          progress,
          flightPoint,
          orbitTime,
          true,
          flight.lane,
        );
        const star = systemAt(
          Math.round(flightPoint.x / SECTOR_SIZE),
          Math.round(flightPoint.z / SECTOR_SIZE),
        );
        if (!star || placedSystems.has(star.id)) continue;
        placedSystems.add(star.id);
        const panel = routeAds[routeIndex],
          side = routeIndex % 2 ? -1 : 1;
        panel.absolutePosition = new THREE.Vector3(star.x, star.y, star.z);
        panel.routeCenterY = flightPoint.y;
        panel.starRadius = star.star.radius;
        panel.group.visible = Boolean(adBanner?.enabled);
        routeIndex++;
      }
      host.dataset.travelAdPanels = String(routeIndex);
      lastLoad = "";
      refresh(true);
      dirty = true;
      host.dataset.mode = "travel";
      callbacks.onStart?.();
    },
    cancelJourney() {
      if (!flight) return;
      const saved = flight.saved;
      flight = null;
      cometJourneys = travelers;
      routeAds.forEach((panel) => {
        panel.absolutePosition = null;
        panel.routeCenterY = null;
        panel.group.visible = false;
      });
      host.dataset.travelAdPanels = "0";
      controls.enabled = !paused;
      sx = saved.sx;
      sz = saved.sz;
      selected = saved.selected;
      controls.target.fromArray(saved.target);
      camera.up.fromArray(saved.up || [0, 1, 0]);
      camera.position
        .copy(controls.target)
        .add(new THREE.Vector3(...saved.offset));
      controls.update();
      lastLoad = "";
      refresh(true);
      selectWorld(selected);
      host.dataset.mode = "universe";
      delete host.dataset.travelProgress;
      dirty = true;
    },
    selectWorld,
    focusSystem,
    setConditions: (items) => {
      conditions = new Map(items.map((p) => [p.planetId, p]));
      refresh(true);
    },
    setAdvertisement: (banner) => {
      stopSpatialAdVideo();
      adBanner = banner?.enabled ? banner : null;
      adImage = null;
      const mediaPath = String(adBanner?.mediaPath || ""),
        videoPath = /\.(mp4|mov|webm)(?:[?#].*)?$/i.test(mediaPath)
          ? mediaPath
          : "";
      let imagePath = videoPath
        ? String(adBanner?.logoPath || adBanner?.productPath || "")
        : mediaPath || String(adBanner?.logoPath || adBanner?.productPath || "");
      if (videoPath) {
        try {
          const url = new URL(videoPath, location.href);
          if (url.hostname === "res.cloudinary.com" && url.pathname.includes("/video/upload/")) {
            url.pathname = url.pathname.replace(/\.(mp4|mov|webm)$/i, ".jpg");
            imagePath = url.toString();
          }
        } catch {
          imagePath = String(adBanner?.logoPath || adBanner?.productPath || "");
        }
      }
      if (videoPath) startSpatialAdVideo(videoPath);
      if (imagePath) {
        const image = new Image();
        image.crossOrigin = "anonymous";
        const currentBanner = adBanner;
        image.onload = () => {
          if (adBanner === currentBanner) {
            adImage = image;
            drawSpatialAdvertisement(Boolean(adVideoTexture));
            dirty = true;
          }
        };
        image.onerror = () => {
          if (adBanner === currentBanner) {
            adImage = null;
            drawSpatialAdvertisement(Boolean(adVideoTexture));
          }
        };
        image.src = imagePath;
      }
      drawSpatialAdvertisement(Boolean(adVideoTexture));
      spatialAds.forEach((panel) => {
        panel.group.visible = Boolean(adBanner);
      });
      routeAds.forEach((panel) => {
        panel.group.visible = Boolean(adBanner && flight && panel.absolutePosition);
      });
      syncSpatialAdPlayback();
      dirty = true;
    },
    snapshot,
    setNavigation(mode) {
      if (flight || paused) return;
      keys.clear();
      cancel();
      controls.setMode(mode);
      dirty = true;
    },
    visit() {
      if (flight) return;
      const w = worlds.find((w) => w.id === selected);
      if (w) {
        onSave(snapshot());
        onVisit(w);
      }
    },
    zoom(amount) {
      controls.zoom(amount < 0 ? 0.78 : 1.28);
      dirty = true;
    },
    reset() {
      const home = defaultMapState(HOME_WORLD);
      sx = 0;
      sz = 0;
      controls.target.fromArray(home.target);
      overviewCamera();
      controls.update();
      refresh(true);
      selectWorld(HOME_WORLD.id);
    },
    setPaused(value) {
      paused = value;
      controls.enabled = !value && !flight;
      blur();
      syncSpatialAdPlayback();
    },
    dispose() {
      spaceSky.dispose();
      disposed = true;
      stopSpatialAdVideo();
      if (!flight) onSave(snapshot());
      cancelAnimationFrame(frame);
      observer.disconnect();
      controls.dispose();
      window.removeEventListener("keydown", keyDown);
      window.removeEventListener("keyup", keyUp);
      window.removeEventListener("blur", blur);
      document.removeEventListener("visibilitychange", blur);
      document.removeEventListener("visibilitychange", syncAdOnVisibility);
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointercancel", cancel);
      canvas.removeEventListener("webglcontextlost", lost);
      const geometries = new Set(),
        materials = new Set();
      scene.traverse((o) => {
        if (o.isInstancedMesh) o.dispose();
        if (o.geometry) geometries.add(o.geometry);
        for (const m of [].concat(o.material || [])) materials.add(m);
      });
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      flightShips.dispose();
      stellarTextures.dispose();
      adTexture.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
