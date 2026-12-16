/* Copyright (c) JOSIDIA. Parchar source attribution. */
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RADIUS, PLAYER_RADIUS, PALETTES, SHIP_HALF_WINGSPAN, SHIP_MODEL_LENGTH } from "./spec";
import {
  createLayout,
  obstaclesFor,
  chooseLandingNormal,
  landingShipObstacle,
} from "./layout";
import { createSpaceSky } from "./space-sky";
import { createWalker } from "./physics";
import { createTextures } from "./textures";
import {
  makeStage,
  makeExplorer,
  makeCompanion,
} from "./models";
import { getEnvironment } from "./environment";
import { BIOMES, HOME_WORLD, systemForWorld } from "./worlds";
import { createStellarTextures } from "./celestial";
import { createPostMarkers } from "./post-markers";
import { createCareActions } from "./care-actions";
import { stellarExposure } from "./astronomy";
import { bubblePlacement } from "./avatar-bubble";
import { createWorldObjects } from "./world-objects";
import {
  createTravelShip,
  loadTravelShipAsset,
  SHIP_SURFACE_OFFSET,
} from "./ship-model.js";
import { loadAstronautAsset, upgradeExplorer } from "./astronaut-runtime";
import { installGermanShepherd, loadGermanShepherdAsset } from "./companion-runtime.js";
import { createCompatibleRenderer, GraphicsContextLostError } from "./renderer";
import graphicsQuality from "./graphics-quality.cjs";
import { boardingPath, sampleBoardingPath } from "./ship-boarding";

const AVATAR_KINDS = new Set(["man", "woman", "classic"]);

function makePlayerAvatar(kind, astronautAsset, suitColor) {
  const group = new THREE.Group(),
    models = new Map();
  group.name = "parchar-player-avatar";
  let activeKind = "";
  function select(nextKind) {
    const next = AVATAR_KINDS.has(nextKind) ? nextKind : "man";
    if (next === activeKind) return;
    if (activeKind) models.get(activeKind).group.visible = false;
    let model = models.get(next);
    if (!model) {
      model = makeExplorer({
        suitColor: next === "woman" ? "#cf7183" : suitColor,
      });
      if (next !== "classic" && astronautAsset)
        upgradeExplorer(model, astronautAsset, () => {}, { variant: next });
      models.set(next, model);
    }
    activeKind = next;
    if (model.group.parent !== group) group.add(model.group);
    model.group.visible = true;
    group.userData.avatarKind = next;
  }
  select(kind);
  return {
    group,
    get kind() {
      return activeKind;
    },
    get isDetailed() {
      return Boolean(models.get(activeKind)?.group.userData.realAstronaut);
    },
    get arms() {
      return models.get(activeKind)?.arms || [];
    },
    get legs() {
      return models.get(activeKind)?.legs || [];
    },
    get toolAnchor() {
      return models.get(activeKind)?.toolAnchor || null;
    },
    animate(time, speed) {
      models.get(activeKind)?.animate(time, speed);
    },
    setKind: select,
  };
}

export async function createPlanet(
  host,
  {
    onReady,
    onError,
    onContextLost,
    onMode,
    onAvatarView = () => {},
    onNear,
    onShipPhase = () => {},
    onQuality,
    onPostSelect = () => {},
    world = HOME_WORLD,
    landed = false,
    safeGraphics = false,
    avatarKind = "man",
  },
) {
  const small = host.clientWidth < 700,
    mobile = graphicsQuality.detectMobileGraphics(host.clientWidth),
    dockedShipScale = 1,
    reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const renderer = createCompatibleRenderer(THREE, {
    antialias: !safeGraphics,
    alpha: false,
    powerPreference: mobile || safeGraphics ? "low-power" : "high-performance",
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.28;
  renderer.shadowMap.enabled = !mobile && !safeGraphics;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.setAttribute(
    "aria-label",
    "Planeta de Parchar en tres dimensiones",
  );
  renderer.domElement.setAttribute("role", "img");
  let initializationLost = false;
  const initializationLoss = (event) => {
    event.preventDefault();
    initializationLost = true;
  };
  renderer.domElement.addEventListener("webglcontextlost", initializationLoss);
  const [astronautAsset, shipAsset] = await Promise.all([
    safeGraphics ? Promise.resolve(null) : loadAstronautAsset(renderer).catch(() => null),
    landed
      ? loadTravelShipAsset(renderer).catch((error) => {
          console.error("Parchar spacecraft asset could not be loaded", error);
          return null;
        })
      : Promise.resolve(null),
  ]);
  renderer.domElement.removeEventListener("webglcontextlost", initializationLoss);
  if (initializationLost || renderer.getContext().isContextLost()) {
    renderer.dispose();
    renderer.domElement.remove();
    throw new GraphicsContextLostError();
  }
  if (landed && !shipAsset)
    onError("No se pudo cargar el modelo 3D de la nave. Revisa tu conexión e inténtalo de nuevo.");
  const gl = renderer.getContext(),
    debug = gl.getExtension("WEBGL_debug_renderer_info"),
    software =
      debug &&
      /swiftshader|llvmpipe|basic render|software/i.test(
        gl.getParameter(debug.UNMASKED_RENDERER_WEBGL),
      );
  host.append(renderer.domElement);
  const scene = new THREE.Scene();
  const worldObjects = createWorldObjects(scene);
  scene.background = new THREE.Color(PALETTES.jardin.sky);
  const camera = new THREE.PerspectiveCamera(small ? 62 : 55, 1, 0.06, 600),
    orbit = new OrbitControls(camera, renderer.domElement);
  orbit.enablePan = false;
  orbit.enableDamping = true;
  orbit.dampingFactor = 0.08;
  orbit.rotateSpeed = 0.65;
  orbit.zoomSpeed = 0.7;
  const ambient = new THREE.HemisphereLight("#fff7dd", "#737c89", 2.3);
  scene.add(ambient);
  const sun = new THREE.DirectionalLight("#fff0ce", 3.2);
  sun.position.set(35, 55, 30);
  sun.castShadow = true;
  sun.shadow.mapSize.set(mobile ? 512 : 2048, mobile ? 512 : 2048);
  sun.shadow.camera.left = sun.shadow.camera.bottom = -29;
  sun.shadow.camera.right = sun.shadow.camera.top = 29;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 130;
  sun.shadow.normalBias = 0.035;
  sun.shadow.bias = -0.00015;
  sun.shadow.radius = 2;
  scene.add(sun);
  const fill = new THREE.DirectionalLight("#b8e1ed", 1.2);
  fill.position.set(-40, -20, -25);
  scene.add(fill);
  const system = systemForWorld(world),
    stellarTextures = createStellarTextures(),
    sourceDirection = new THREE.Vector3(
      system.x - world.x,
      85,
      system.z - world.z,
    ).normalize(),
    starBody = new THREE.Mesh(
      new THREE.SphereGeometry(system.star.radius * 0.16, 24, 16),
      new THREE.MeshBasicMaterial({
        map: stellarTextures.grain,
        color: system.star.color,
      }),
    ),
    starHalo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: stellarTextures.corona,
        color: system.star.color,
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
  starBody.position.copy(sourceDirection).multiplyScalar(230);
  starHalo.position.copy(starBody.position);
  starHalo.scale.setScalar(system.star.radius * 1.2);
  scene.add(starBody, starHalo);
  sun.position.copy(sourceDirection).multiplyScalar(75);
  const style = BIOMES[world.biome] || BIOMES.jardin,
    textures = createTextures(),
    layout = createLayout(world.seed, style),
    stage = makeStage(scene, textures, layout, { ground: style.ground }, style),
    avatar = makePlayerAvatar(avatarKind, astronautAsset),
    pet = makeCompanion(),
    dockedShip = landed && shipAsset ? createTravelShip(shipAsset, dockedShipScale) : null,
    dockNormal = landed
      ? chooseLandingNormal(layout)
      : new THREE.Vector3(0, 1, 0),
    walker = createWalker(obstaclesFor(layout)),
    dockForward = new THREE.Vector3(0, 0, -1)
      .projectOnPlane(dockNormal)
      .normalize(),
    dockRight = new THREE.Vector3().crossVectors(dockNormal, dockForward).normalize(),
    dockBasis = new THREE.Matrix4();
  const astronautActive = avatar.isDetailed;
  let shipNormal = dockNormal.clone(),
    shipFootprintForward = dockForward.clone();
  scene.add(avatar.group, pet.group);
  if (dockedShip) {
    dockBasis.makeBasis(dockRight, dockNormal, dockForward);
    dockedShip.position
      .copy(shipNormal)
      .multiplyScalar(RADIUS + SHIP_SURFACE_OFFSET * dockedShipScale);
    dockedShip.quaternion.setFromRotationMatrix(dockBasis);
    dockedShip.scale.setScalar(dockedShipScale);
    dockedShip.visible = true;
    dockedShip.traverse((part) => {
      if (part.isMesh || part.isSprite) part.frustumCulled = false;
    });
    scene.add(dockedShip);
    host.dataset.dockedShip = "true";
    host.dataset.shipPhase = "landed";
  }
  const care = createCareActions(avatar, scene);
  const postMarkers = createPostMarkers(scene);
  let ecology = { health: 100, trees: 0 },
    postTap = null,
    postPointers = new Set();
  const shadowCanvas = document.createElement("canvas");
  shadowCanvas.width = shadowCanvas.height = 64;
  const sc = shadowCanvas.getContext("2d"),
    sg = sc.createRadialGradient(32, 32, 2, 32, 32, 31);
  sg.addColorStop(0, "#24362699");
  sg.addColorStop(1, "#24362600");
  sc.fillStyle = sg;
  sc.fillRect(0, 0, 64, 64);
  const shadowMap = new THREE.CanvasTexture(shadowCanvas),
    contactShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.9, 0.65),
      new THREE.MeshBasicMaterial({
        map: shadowMap,
        transparent: true,
        depthWrite: false,
      }),
    );
  scene.add(contactShadow);
  const spaceSky = createSpaceSky(scene, {
    radius: 420,
    small: mobile,
    reduced,
    onReady: () => {
      host.dataset.skyReady = "true";
    },
  });
  let environmentAt = -Infinity,
    night = 0;
  function updateEnvironment(now) {
    if (now - environmentAt < 15000) return;
    environmentAt = now;
    const light = getEnvironment();
    scene.background.copy(light.sky);
    ambient.color.copy(light.skyLight);
    ambient.groundColor.copy(light.groundLight);
    ambient.intensity = light.hemisphere;
    sun.color.copy(light.keyColor);
    sun.color.lerp(new THREE.Color(system.star.tint), 0.28);
    sun.intensity =
      light.key *
      stellarExposure(
        system.star,
        Math.hypot(world.x - system.x, world.z - system.z),
      );
    fill.color.copy(light.fillColor);
    fill.intensity = light.fill;
    renderer.toneMappingExposure = light.exposure;
    night = light.night;
    worldObjects.setNight(night);
    stage.windowMaterial.emissiveIntensity = light.night * 0.9;
    starHalo.material.opacity = 0.3 + light.night * 0.15;
    host.dataset.timeOfDay = light.phase;
    host.dataset.localHour = light.hour.toFixed(2);
    host.dataset.starType = system.starType;
  }
  const input = { x: 0, y: 0 },
    keys = new Set(),
    touches = new Map(),
    q = new THREE.Quaternion(),
    basis = new THREE.Matrix4(),
    petPrevious = new THREE.Vector3(),
    petHeading = new THREE.Vector3(),
    petRotation = new THREE.Quaternion(),
    zero = new THREE.Vector3();
  let mode = landed ? "walk" : "orbit",
    petFacingReady = false,
    frontView = false,
    savedWalkView = null,
    chatElement = null,
    lastChatAnchor = 0,
    focusedSite = null,
    state = walker.step(1 / 60, input, false),
    distance = landed ? (small ? 11.4 : 8.5) : 5.4,
    pitch = landed ? 0.45 : 0.28,
    paused = false,
    disposed = false,
    shipAboard = false,
    boardingMotion = null,
    inspectionShip = false,
    shipDeparture = null,
    frame,
    last = performance.now(),
    rendered = last,
    elapsed = 0,
    transition = null,
    quality = "auto",
    low = false,
    adaptiveRatio = Infinity,
    slow = 0,
    statsTime = last,
    statsFrames = 0,
    nearId = "",
    dragDistance = 0,
    petLoading = false,
    petLoaded = false,
    petRetries = 0,
    petRetryTimer;
  function loadPetModel() {
    if (disposed || petLoading || petLoaded) return;
    petLoading = true;
    host.dataset.petModel = "loading";
    loadGermanShepherdAsset()
      .then((asset) => {
        if (disposed) return;
        if (!installGermanShepherd(pet, asset)) throw new Error("No se pudo instalar el pastor realista.");
        petLoaded = true;
        host.dataset.petModel = "german-shepherd";
      })
      .catch((error) => {
        if (disposed) return;
        host.dataset.petModel = "unavailable";
        console.warn("No se pudo cargar el pastor alemán realista.", error);
        if (petRetries < 2) {
          petRetryTimer = setTimeout(loadPetModel, [3000, 15000][petRetries++]);
        }
      })
      .finally(() => { petLoading = false; });
  }
  function retryPetOnline() {
    clearTimeout(petRetryTimer);
    petRetries = 0;
    loadPetModel();
  }
  // Safe graphics uses the same approved model; never substitute the old dog.
  window.addEventListener("online", retryPetOnline);
  loadPetModel();
  const viewLook = new THREE.Vector3(),
    targetEye = new THREE.Vector3(),
    currentLook = new THREE.Vector3();
  if (landed && dockedShip && walker.locate(dockNormal.toArray(), 0.55)) {
    state = walker.step(1 / 60, { x: 0, y: 0 }, false);
    shipNormal.copy(dockNormal);
    dockForward
      .copy(state.normal)
      .addScaledVector(shipNormal, -state.normal.dot(shipNormal))
      .normalize();
    dockRight.crossVectors(shipNormal, dockForward).normalize();
    dockBasis.makeBasis(dockRight, shipNormal, dockForward);
    dockedShip.position
      .copy(shipNormal)
      .multiplyScalar(RADIUS + SHIP_SURFACE_OFFSET * dockedShipScale);
    dockedShip.quaternion.setFromRotationMatrix(dockBasis);
    dockForward
      .copy(state.normal)
      .addScaledVector(shipNormal, -state.normal.dot(shipNormal))
      .normalize();
    const displayForward = dockForward
      .clone()
      .applyAxisAngle(shipNormal, Math.PI * 0.2);
    shipFootprintForward.copy(displayForward);
    dockRight.crossVectors(shipNormal, displayForward).normalize();
    dockBasis.makeBasis(dockRight, shipNormal, displayForward);
    dockedShip.quaternion.setFromRotationMatrix(dockBasis);
    walker.addObstacle(landingShipObstacle(
      shipNormal, dockedShipScale, shipFootprintForward, dockedShip.userData.collisionFootprint,
    ));
    focusedSite = shipNormal.clone();
    inspectionShip = true;
  }
  const remoteActors = new Map(),
    pendingSpeech = new Map(),
    remoteSuits = ["#287f91", "#638d47", "#ad5d72", "#a27035", "#5f67a8", "#32816f"];
  const localSpeechRecord = { group: avatar.group, speech: null, speechUntil: 0 };
  let selfPresenceId = "";
  let fit = 60;
  function spriteFromCanvas(canvas, width, height) {
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: texture,
        transparent: true,
        depthWrite: false,
      }),
    );
    sprite.scale.set(width, height, 1);
    return sprite;
  }
  function makeNameTag(text) {
    const canvas = document.createElement("canvas");
    canvas.width = 320;
    canvas.height = 76;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#21162de8";
    ctx.beginPath();
    ctx.roundRect(4, 4, 312, 68, 28);
    ctx.fill();
    ctx.strokeStyle = "#f5d879";
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.font = "bold 32px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#fff8e6";
    const label = String(text || "Visitante").slice(0, 20);
    ctx.fillText(label, 160, 39, 280);
    const sprite = spriteFromCanvas(canvas, 2.25, 0.54);
    sprite.position.set(0, 1.98, 0);
    return sprite;
  }
  function removeSpeech(record) {
    if (!record?.speech) return;
    record.group.remove(record.speech);
    record.speech.material.map?.dispose();
    record.speech.material.dispose();
    record.speech = null;
  }
  function showSpeech(record, text) {
    if (!record || !String(text || "").trim()) return;
    removeSpeech(record);
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 200;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff8e8";
    ctx.strokeStyle = "#4c3065";
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.roundRect(10, 10, 492, 158, 42);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(94, 160);
    ctx.lineTo(120, 192);
    ctx.lineTo(146, 160);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#2e2140";
    ctx.font = "600 27px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    const words = String(text).replace(/\s+/g, " ").trim().slice(0, 180).split(" ");
    let line = "",
      lines = [],
      truncated = false;
    for (const word of words) {
      const next = line ? line + " " + word : word;
      if (ctx.measureText(next).width > 426 && line) {
        lines.push(line);
        line = word;
        if (lines.length === 3) {
          truncated = true;
          break;
        }
      } else line = next;
    }
    if (lines.length < 3 && line) lines.push(line);
    if (truncated && lines.length) {
      let lastLine = lines[lines.length - 1];
      while (lastLine && ctx.measureText(lastLine + "...").width > 426)
        lastLine = lastLine.slice(0, -1);
      lines[lines.length - 1] = lastLine.trimEnd() + "...";
    }
    lines.forEach((value, i) => ctx.fillText(value, 42, 34 + i * 37, 426));
    const sprite = spriteFromCanvas(canvas, 4.2, 1.64);
    sprite.position.set(0, 3.05, 0);
    record.group.add(sprite);
    record.speech = sprite;
    record.speechUntil = performance.now() + 7000;
  }
  function disposeRemote(record) {
    removeSpeech(record);
    record.model.mixer?.stopAllAction();
    record.group.parent?.remove(record.group);
    record.group.traverse((object) => {
      if (object.userData.sharedAstronautAsset) return;
      object.geometry?.dispose();
      for (const material of [].concat(object.material || [])) material.dispose?.();
    });
    record.nameTag?.material.map?.dispose();
    record.nameTag?.material.dispose();
  }
  function setVisitors(items, ownId) {
    selfPresenceId = typeof ownId === "string" ? ownId : "";
    const seen = new Set(),
      peers = Array.isArray(items) ? items.slice(0, 24) : [];
    peers.forEach((item, index) => {
      if (
        !item ||
        typeof item.id !== "string" ||
        item.id.length > 64 ||
        !Array.isArray(item.normal) ||
        item.normal.length !== 3 ||
        !item.normal.every(Number.isFinite) ||
        !Array.isArray(item.heading) ||
        item.heading.length !== 3 ||
        !item.heading.every(Number.isFinite)
      )
        return;
      const normal = new THREE.Vector3(...item.normal).normalize(),
        heading = new THREE.Vector3(...item.heading);
      heading.addScaledVector(normal, -heading.dot(normal));
      if (heading.lengthSq() < 0.01) return;
      heading.normalize();
      if (normal.distanceTo(state.normal) * RADIUS < 1.35) {
        const side = new THREE.Vector3().crossVectors(normal, heading).normalize(),
          angle = index * 2.399963229728653,
          separation = heading
            .clone()
            .multiplyScalar(Math.cos(angle))
            .addScaledVector(side, Math.sin(angle));
        normal.addScaledVector(separation, (0.82 + Math.floor(index / 6) * 0.4) / RADIUS).normalize();
      }
      seen.add(item.id);
      let record = remoteActors.get(item.id);
      if (!record) {
        const colorIndex = Math.max(1, Math.min(6, Number(item.color) || 1)) - 1,
          model = makePlayerAvatar(
            AVATAR_KINDS.has(item.avatar) ? item.avatar : "man",
            astronautAsset,
            remoteSuits[colorIndex],
          );
        record = {
          group: model.group,
          model,
          avatarKind: model.kind,
          normal: normal.clone(),
          targetNormal: normal.clone(),
          heading: heading.clone(),
          targetHeading: heading.clone(),
          speed: 0,
          speech: null,
          nameTag: null,
        };
        scene.add(record.group);
        record.nameTag = makeNameTag(item.alias);
        record.nameTag.userData.label = item.alias;
        record.group.add(record.nameTag);
        remoteActors.set(item.id, record);
        if (pendingSpeech.has(item.id)) {
          showSpeech(record, pendingSpeech.get(item.id));
          pendingSpeech.delete(item.id);
        }
      } else if (record.nameTag?.userData.label !== item.alias) {
        record.group.remove(record.nameTag);
        record.nameTag.material.map?.dispose();
        record.nameTag.material.dispose();
        record.nameTag = makeNameTag(item.alias);
        record.nameTag.userData.label = item.alias;
        record.group.add(record.nameTag);
      }
      const avatarKind = AVATAR_KINDS.has(item.avatar) ? item.avatar : "man";
      if (record.avatarKind !== avatarKind) {
        record.model.setKind(avatarKind);
        record.avatarKind = avatarKind;
      }
      record.normal = record.normal || normal.clone();
      record.targetNormal.copy(normal);
      record.targetHeading.copy(heading);
      record.group.visible = true;
    });
    for (const [id, record] of remoteActors) {
      if (seen.has(id)) continue;
      disposeRemote(record);
      remoteActors.delete(id);
      pendingSpeech.delete(id);
    }
    host.dataset.remoteAvatars = String(remoteActors.size);
  }
  function showChatMessage(targetId, text) {
    if (!targetId || targetId === selfPresenceId) {
      showSpeech(localSpeechRecord, text);
      return;
    }
    const record = remoteActors.get(targetId);
    if (record) showSpeech(record, text);
    else if (pendingSpeech.size < 8) pendingSpeech.set(targetId, text);
  }
  function updateRemoteActors(dt, time) {
    for (const record of remoteActors.values()) {
      const old = record.normal.clone();
      record.normal.lerp(record.targetNormal, 1 - Math.exp(-dt * 8)).normalize();
      record.heading.lerp(record.targetHeading, 1 - Math.exp(-dt * 7));
      record.heading.addScaledVector(record.normal, -record.heading.dot(record.normal)).normalize();
      record.group.position.copy(record.normal).multiplyScalar(RADIUS + 0.015);
      basis.lookAt(zero, record.heading, record.normal);
      record.group.quaternion.setFromRotationMatrix(basis);
      record.model.animate(time, (old.distanceTo(record.normal) * RADIUS) / Math.max(dt, 0.001));
      if (record.speech && performance.now() >= record.speechUntil) removeSpeech(record);
    }
    if (localSpeechRecord.speech && performance.now() >= localSpeechRecord.speechUntil)
      removeSpeech(localSpeechRecord);
  }
  host.dataset.avatarModel = astronautActive
    ? "parchar-astronaut"
    : "fallback-astronaut";
  function resize() {
    const w = host.clientWidth,
      h = host.clientHeight;
    updatePixelRatio();
    renderer.setSize(w, h, false);
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
    const oldFit = fit;
    fit =
      ((RADIUS + 5) /
        (Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) *
          Math.min(1, camera.aspect))) *
      1.28;
    orbit.minDistance = fit * 0.7;
    orbit.maxDistance = fit * 2.2;
    if (mode === "orbit") {
      if (!host.dataset.ready)
        camera.position.set(0.5, 1.1, 0.65).normalize().multiplyScalar(fit);
      else camera.position.multiplyScalar(fit / oldFit);
    }
    renderOnce();
  }
  function renderOnce() {
    postMarkers.update(camera);
    spaceSky.update(camera, performance.now(), night);
    if (!disposed) {
      camera.updateMatrixWorld();
      renderer.render(scene, camera);
    }
  }
  function updatePixelRatio() {
    const ratio = graphicsQuality.pixelRatio({
      deviceRatio: devicePixelRatio, width: host.clientWidth, height: host.clientHeight,
      small, mobile, software, safe: safeGraphics, quality, adaptive: adaptiveRatio,
    });
    if (renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio);
  }
  function setQuality(value) {
    quality = ["auto", "low", "high"].includes(value) ? value : "auto";
    adaptiveRatio = Infinity;
    slow = 0;
    low = safeGraphics || software || quality === "low";
    renderer.shadowMap.enabled = !low && !mobile;
    onQuality(low ? "Ligero" : quality === "high" ? "Detalle alto" : "Detalle adaptable");
    resize();
  }
  function updateActors(dt, t) {
    const actor = boardingMotion?.pose || state;
    avatar.group.visible = mode === "walk" && !shipAboard;
    contactShadow.visible = mode === "walk" && !shipAboard;
    contactShadow.visible = mode === "walk" && !shipAboard && !boardingMotion;
    contactShadow.position.copy(state.normal).multiplyScalar(RADIUS + 0.045);
    contactShadow.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 0, 1),
      state.normal,
    );
    pet.group.visible = !shipAboard;
    avatar.group.position
      .copy(actor.position)
      .addScaledVector(actor.normal, -PLAYER_RADIUS - 0.08);
    basis.lookAt(zero, actor.forward, actor.normal);
    avatar.group.quaternion.setFromRotationMatrix(basis);
    avatar.animate(t, actor.speed);
    care.update(transition ? 0 : dt, reduced);
    host.dataset.careAction = care.kind;
    const side = new THREE.Vector3().crossVectors(state.forward, state.normal),
      petNormal = state.normal
        .clone()
        .addScaledVector(state.forward, -0.08)
        .addScaledVector(side, -0.11)
        .normalize(),
      petTarget = petNormal.multiplyScalar(RADIUS + 0.01);
    petPrevious.copy(pet.group.position);
    if (!petFacingReady) pet.group.position.copy(petTarget);
    else pet.group.position.lerp(petTarget, 1 - Math.exp(-dt * 4));
    if (pet.group.position.length() < RADIUS - 0.1)
      pet.group.position.copy(petTarget);
    pet.group.position.setLength(RADIUS + 0.01);
    const up = pet.group.position.clone().normalize();
    petHeading.subVectors(pet.group.position, petPrevious).projectOnPlane(up);
    const petSpeed = petFacingReady && dt > 0 ? Math.min(5, petHeading.length() / dt) : 0;
    if (petSpeed < 0.12) petHeading.copy(state.forward).projectOnPlane(up);
    petHeading.normalize();
    basis.lookAt(zero, petHeading, up);
    petRotation.setFromRotationMatrix(basis);
    if (petFacingReady) pet.group.quaternion.slerp(petRotation, 1 - Math.exp(-dt * 8));
    else pet.group.quaternion.copy(petRotation);
    petFacingReady = true;
    pet.animate(t, petSpeed, dt, reduced);
  }
  function walkCamera() {
    if (boardingMotion && dockedShip) {
      const pose = boardingMotion.pose;
      viewLook.copy(pose.position).addScaledVector(pose.normal, 0.7);
      if (pose.position.distanceTo(dockedShip.position) > 11 * dockedShipScale) {
        targetEye.copy(viewLook).addScaledVector(pose.forward, -distance * 0.85)
          .addScaledVector(pose.normal, distance * 0.3);
      } else {
        const direction = dockRight.clone().addScaledVector(shipNormal, 0.65)
          .addScaledVector(shipFootprintForward, -0.85).normalize();
        const right = new THREE.Vector3().crossVectors(shipNormal, direction).normalize();
        const up = new THREE.Vector3().crossVectors(direction, right).normalize();
        const points = [];
        for (const x of [-SHIP_HALF_WINGSPAN, SHIP_HALF_WINGSPAN])
          for (const y of [-1.3, 3.4])
            for (const z of [-SHIP_MODEL_LENGTH / 2, SHIP_MODEL_LENGTH / 2])
              points.push(dockedShip.localToWorld(new THREE.Vector3(x, y, z)));
        points.push(dockedShip.localToWorld(new THREE.Vector3(0, -3.2, -8.8)),
          pose.position, pose.position.clone().addScaledVector(pose.normal, 1.6));
        const center = dockedShip.localToWorld(new THREE.Vector3(0, 0, -3));
        const xs = points.map(p => p.clone().sub(center).dot(right));
        const ys = points.map(p => p.clone().sub(center).dot(up));
        center.addScaledVector(right, (Math.min(...xs) + Math.max(...xs)) / 2)
          .addScaledVector(up, (Math.min(...ys) + Math.max(...ys)) / 2);
        const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 0.88;
        const tanH = tanV * camera.aspect;
        let distanceToFit = 0;
        for (const p of points) {
          const delta = p.clone().sub(center);
          distanceToFit = Math.max(distanceToFit, delta.dot(direction) +
            Math.max(Math.abs(delta.dot(right)) / tanH, Math.abs(delta.dot(up)) / tanV));
        }
        viewLook.copy(center);
        targetEye.copy(center).addScaledVector(direction, distanceToFit);
      }
      return;
    }
    const cameraSide = new THREE.Vector3().crossVectors(
      state.forward,
      state.normal,
    );
    if (inspectionShip && dockedShip) {
      const shotScale = (distance / 11.4) * 1.65;
      viewLook.copy(shipNormal).multiplyScalar(RADIUS + 1.3);
      targetEye
        .copy(viewLook)
        .addScaledVector(shipNormal, 10 * shotScale)
        .addScaledVector(dockForward, 12 * shotScale)
        .addScaledVector(dockRight, 6 * shotScale);
    } else {
      viewLook.copy(state.position).addScaledVector(state.normal, 0.75);
      const showFront = frontView && !care.active && !focusedSite;
      if (showFront) viewLook.addScaledVector(state.normal, 0.1);
      targetEye
        .copy(viewLook)
        .addScaledVector(state.forward, (showFront ? 1 : -1) * distance * Math.cos(pitch))
        .addScaledVector(state.normal, distance * Math.sin(pitch) + 0.35)
        .addScaledVector(cameraSide, showFront ? 0 : distance * 0.12);
      if (care.active) {
        targetEye.addScaledVector(cameraSide, distance * 0.55);
        viewLook.addScaledVector(state.forward, 0.45);
      }
      if (focusedSite && !care.active) {
        viewLook.copy(focusedSite).multiplyScalar(RADIUS + 2.4);
        targetEye.addScaledVector(cameraSide, distance * 0.65);
      }
      if (showFront) {
        const desired = targetEye.clone();
        targetEye.copy(walker.cameraPosition(viewLook, desired));
        let clearance = targetEye.distanceTo(viewLook);
        if (clearance < distance * 0.8) {
          for (const angle of [-0.65, 0.65]) {
            const alternate = desired.clone().sub(viewLook)
              .applyAxisAngle(state.normal, angle).add(viewLook);
            const eye = walker.cameraPosition(viewLook, alternate);
            const available = eye.distanceTo(viewLook);
            if (available > clearance + 0.25) {
              targetEye.copy(eye);
              clearance = available;
            }
          }
        }
        return;
      }
    }
    if (!inspectionShip) targetEye.copy(walker.cameraPosition(viewLook, targetEye));
  }
  function setAvatarFrontView(enabled) {
    const next = Boolean(enabled);
    if (next !== frontView) {
      if (next) {
        savedWalkView = { distance, pitch };
        distance = Math.min(distance, 5.2);
        pitch = Math.min(pitch, 0.16);
      } else if (savedWalkView) {
        ({ distance, pitch } = savedWalkView);
        savedWalkView = null;
      }
    }
    frontView = next;
    if (mode === "walk") {
      focusedSite = null;
      inspectionShip = false;
      transition = null;
    }
    host.dataset.avatarView = frontView ? "front" : "back";
    onAvatarView(frontView);
  }
  function switchMode(next) {
    if (disposed || shipAboard || boardingMotion || next === mode) return;
    mode = next;
    if (next !== "walk" && frontView) setAvatarFrontView(false);
    input.x = input.y = 0;
    keys.clear();
    touches.clear();
    orbit.enabled = false;
    walkCamera();
    const toEye =
        next === "walk"
          ? targetEye.clone()
          : new THREE.Vector3(0.5, 1.1, 0.65).normalize().multiplyScalar(fit),
      toLook = next === "walk" ? viewLook.clone() : zero.clone();
    transition = {
      start: performance.now(),
      fromEye: camera.position.clone(),
      toEye,
      fromLook: currentLook.clone(),
      toLook,
      fromUp: camera.up.clone(),
      toUp: next === "walk" ? state.normal.clone() : new THREE.Vector3(0, 1, 0),
    };
    host.dataset.mode = next;
    onMode(next);
  }
  function focusShip() {
    if (!dockedShip || shipDeparture || boardingMotion || shipAboard) return false;
    if (frontView) setAvatarFrontView(false);
    input.x = input.y = 0;
    keys.clear();
    touches.clear();
    focusedSite = shipNormal.clone();
    inspectionShip = true;
    if (mode !== "walk") switchMode("walk");
    transition = null;
    orbit.enabled = false;
    walkCamera();
    camera.position.copy(targetEye);
    currentLook.copy(viewLook);
    camera.up.copy(inspectionShip ? shipNormal : state.normal);
    camera.lookAt(currentLook);
    host.dataset.shipPhase = "approaching";
    return true;
  }
  function startBoarding(exiting) {
    dockedShip.updateMatrixWorld(true);
    const path = boardingPath(dockedShip, state.position,
      dockedShip.userData.collisionFootprint, dockedShipScale, exiting, obstaclesFor(layout));
    if (!path) {
      onShipPhase("landed");
      return false;
    }
    if (frontView) setAvatarFrontView(false);
    if (mode !== "walk") switchMode("walk");
    input.x = input.y = 0;
    keys.clear();
    touches.clear();
    inspectionShip = false;
    focusedSite = null;
    transition = null;
    shipAboard = false;
    dockedShip.visible = true;
    boardingMotion = {
      path, exiting, started: performance.now(),
      duration: Math.max(650, path.length / 3.3 * 1000),
      pose: sampleBoardingPath(path, 0),
    };
    host.dataset.shipAboard = "false";
    host.dataset.shipPhase = exiting ? "disembarking" : "boarding";
    onShipPhase(host.dataset.shipPhase);
    return true;
  }
  function updateBoarding(now) {
    if (!boardingMotion) return;
    const motion = boardingMotion, elapsedMs = now - motion.started;
    const openMs = 850, closeMs = 800;
    const progress = THREE.MathUtils.clamp((elapsedMs - openMs) / motion.duration, 0, 1);
    const opening = THREE.MathUtils.clamp(elapsedMs / openMs, 0, 1);
    const closing = THREE.MathUtils.clamp((elapsedMs - openMs - motion.duration) / closeMs, 0, 1);
    const smooth = (v) => v * v * (3 - 2 * v);
    dockedShip.userData.setHatchOpen(smooth(opening) * (1 - smooth(closing)));
    motion.pose = sampleBoardingPath(motion.path, progress);
    if (progress === 0 || progress === 1) motion.pose.speed = 0;
    if (closing < 1) return;
    boardingMotion = null;
    input.x = input.y = 0;
    keys.clear();
    touches.clear();
    if (motion.exiting) {
      walker.placeAt(motion.pose.normal, motion.pose.forward);
      state = walker.step(1 / 60, { x: 0, y: 0 }, false);
      host.dataset.shipPhase = "landed";
      onShipPhase("landed");
    } else {
      shipAboard = true;
      host.dataset.shipAboard = "true";
      host.dataset.shipPhase = "aboard";
      onShipPhase("aboard");
    }
  }
  function boardShip() {
    if (!dockedShip || shipDeparture || boardingMotion || shipAboard) return false;
    return startBoarding(false);
  }
  function disembarkShip() {
    if (!dockedShip || !shipAboard || shipDeparture || boardingMotion) return false;
    return startBoarding(true);
  }
  function departShip(onFinish) {
    if (!dockedShip || !shipAboard || shipDeparture || boardingMotion) return false;
    shipAboard = false;
    dockedShip.userData.setHatchOpen(0);
    dockedShip.visible = true;
    host.dataset.shipAboard = "false";
    if (mode !== "orbit") switchMode("orbit");
    const liftForward = shipFootprintForward.clone().multiplyScalar(0.8)
        .addScaledVector(shipNormal, 0.6).normalize(),
      liftRight = new THREE.Vector3().crossVectors(shipNormal, liftForward).normalize(),
      liftUp = new THREE.Vector3().crossVectors(liftForward, liftRight).normalize(),
      liftBasis = new THREE.Matrix4().makeBasis(liftRight, liftUp, liftForward);
    shipDeparture = {
      started: performance.now(),
      duration: 2800,
      onFinish,
      from: dockedShip.quaternion.clone(),
      to: new THREE.Quaternion().setFromRotationMatrix(liftBasis),
    };
    return true;
  }
  function updateTransition(now) {
    const t = Math.min(1, (now - transition.start) / (reduced ? 1 : 1100)),
      ease = t * t * (3 - 2 * t),
      a = transition.fromEye.clone().normalize(),
      b = transition.toEye.clone().normalize();
    q.setFromUnitVectors(a, b);
    const turn = new THREE.Quaternion().slerpQuaternions(
      new THREE.Quaternion(),
      q,
      ease,
    );
    camera.position
      .copy(a.applyQuaternion(turn))
      .multiplyScalar(
        THREE.MathUtils.lerp(
          transition.fromEye.length(),
          transition.toEye.length(),
          ease,
        ),
      );
    currentLook.lerpVectors(transition.fromLook, transition.toLook, ease);
    camera.up.lerpVectors(transition.fromUp, transition.toUp, ease).normalize();
    camera.lookAt(currentLook);
    if (t === 1) {
      transition = null;
      orbit.enabled = mode === "orbit";
      orbit.target.copy(currentLook);
    }
  }
  function update(now) {
    if (disposed) return;
    frame = requestAnimationFrame(update);
    if (paused || document.hidden) {
      last = now;
      return;
    }
    if (mobile && now - rendered < 1000 / 30 - 0.5) return;
    const dt = Math.min(0.2, (now - last) / 1000);
    last = rendered = now;
    elapsed += dt;
    updateEnvironment(now);
    if (shipDeparture) {
      const progress = THREE.MathUtils.clamp(
        (now - shipDeparture.started) / shipDeparture.duration,
        0,
        1,
      );
      const eased = progress * progress * (3 - 2 * progress);
      dockedShip.position
        .copy(shipNormal)
        .multiplyScalar(RADIUS + SHIP_SURFACE_OFFSET * dockedShipScale + eased * 56)
        .addScaledVector(shipFootprintForward, eased * 18);
      dockedShip.quaternion.slerpQuaternions(
        shipDeparture.from,
        shipDeparture.to,
        eased,
      );
      dockedShip.userData.setEnginePower(0.1 + eased * 0.9);
      host.dataset.shipPhase = "takeoff";
      if (progress >= 1) {
        const finish = shipDeparture.onFinish;
        shipDeparture = null;
        host.dataset.shipPhase = "departed";
        dockedShip.visible = false;
        dockedShip.userData.setEnginePower(0);
        finish?.();
        return;
      }
    }
    const move = {
      x:
        input.x +
        (keys.has("d") || keys.has("arrowright") ? 1 : 0) -
        (keys.has("a") || keys.has("arrowleft") ? 1 : 0),
      y:
        input.y +
        (keys.has("w") || keys.has("arrowup") ? 1 : 0) -
        (keys.has("s") || keys.has("arrowdown") ? 1 : 0),
    };
    if (move.x || move.y) {
      focusedSite = null;
      inspectionShip = false;
    }
    updateBoarding(now);
    if (!boardingMotion) state = walker.step(
      dt,
      shipAboard || shipDeparture ? { x: 0, y: 0 } : move,
      mode === "walk" && !transition && !care.active && !shipAboard && !shipDeparture,
    );
    updateActors(dt, elapsed);
    updateRemoteActors(dt, elapsed);
    if (transition) updateTransition(now);
    else if (mode === "walk") {
      walkCamera();
      camera.position.lerp(targetEye, 1 - Math.exp(-dt * 9));
      currentLook.lerp(viewLook, 1 - Math.exp(-dt * 14));
      camera.up
        .lerp(boardingMotion?.pose.normal || (inspectionShip ? shipNormal : state.normal), 1 - Math.exp(-dt * 12))
        .normalize();
      camera.lookAt(currentLook);
    } else {
      orbit.update();
      currentLook.copy(orbit.target);
    }
    stage.ripples.forEach((r, i) => {
      r.material.opacity = 0.2 + Math.sin(elapsed * 1.2 - i) * 0.1;
    });
    stage.cull(camera.position);
    spaceSky.update(camera, now, night);
    postMarkers.update(camera);
    if (chatElement?.isConnected && now - lastChatAnchor > 80) {
      lastChatAnchor = now;
      camera.updateMatrixWorld();
      const p = avatar.group.position
        .clone()
        .addScaledVector(state.normal, 1.95)
        .project(camera);
      const visible =
        mode === "walk" && !shipAboard && !transition && p.z >= -1 && p.z <= 1;
      chatElement.style.visibility = visible ? "visible" : "hidden";
      if (visible) {
        const position = bubblePlacement(
          {
            x: ((p.x + 1) * host.clientWidth) / 2,
            y: ((1 - p.y) * host.clientHeight) / 2,
          },
          host.clientWidth,
          host.clientHeight,
          chatElement.offsetWidth,
          chatElement.offsetHeight,
        );
        chatElement.style.left = position.left + "px";
        chatElement.style.top = position.top + "px";
        chatElement.style.setProperty("--tail-x", position.tail + "px");
      }
    }
    renderer.render(scene, camera);
    statsFrames++;
    if (now - statsTime > 800) {
      const fps = (statsFrames * 1000) / (now - statsTime);
      host.dataset.fps = fps.toFixed(0);
      host.dataset.position = state.position
        .toArray()
        .map((v) => v.toFixed(3))
        .join(",");
      host.dataset.radius = state.position.length().toFixed(3);
      host.dataset.heading = state.forward
        .toArray()
        .map((v) => v.toFixed(4))
        .join(",");
      host.dataset.drawCalls = String(renderer.info.render.calls);
      host.dataset.triangles = String(renderer.info.render.triangles);
      host.dataset.frames = String(renderer.info.render.frame);
      host.dataset.quality = low ? "low" : "normal";
      if (quality === "auto" && !low) {
        slow = fps < 24 ? slow + 0.8 : Math.max(0, slow - 0.8);
        if (slow > 5) {
          // Preserve fine ship lines on phones; reduce scene work before raster detail.
          adaptiveRatio = 1.5;
          low = true;
          renderer.shadowMap.enabled = false;
          onQuality("Ligero automático");
          resize();
        }
      }
      statsFrames = 0;
      statsTime = now;
      const nearest =
        mode === "walk"
          ? layout.landmarks
              .map((l) => ({
                ...l,
                distance: l.normal.distanceTo(state.normal) * RADIUS,
              }))
              .sort((a, b) => a.distance - b.distance)[0]
          : null;
      const id = nearest && nearest.distance < 7 ? nearest.id : "";
      if (id !== nearId) {
        nearId = id;
        onNear(id ? nearest : null);
      }
    }
  }
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  const wheel = (e) => {
    if (mode !== "walk" || shipAboard || shipDeparture) return;
    e.preventDefault();
    distance = THREE.MathUtils.clamp(distance + e.deltaY * 0.006, 3.2, 18);
  };
  renderer.domElement.addEventListener("wheel", wheel, { passive: false });
  const down = (e) => {
    if (mode !== "walk" || paused || transition || shipAboard || shipDeparture) return;
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    renderer.domElement.setPointerCapture(e.pointerId);
    if (touches.size === 2) {
      const [a, b] = [...touches.values()];
      dragDistance = Math.hypot(a.x - b.x, a.y - b.y);
    }
  };
  const move = (e) => {
    const old = touches.get(e.pointerId);
    if (!old || mode !== "walk" || shipAboard || shipDeparture) return;
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.size === 2) {
      const [a, b] = [...touches.values()],
        d = Math.hypot(a.x - b.x, a.y - b.y);
      distance = THREE.MathUtils.clamp(
        distance + (dragDistance - d) * 0.018,
        3.2,
        18,
      );
      dragDistance = d;
    } else {
      walker.turn(-(e.clientX - old.x) * 0.006);
      pitch = THREE.MathUtils.clamp(
        pitch + (e.clientY - old.y) * 0.003,
        0.12,
        0.55,
      );
    }
  };
  const up = (e) => touches.delete(e.pointerId);
  renderer.domElement.addEventListener("pointerdown", down);
  renderer.domElement.addEventListener("pointermove", move);
  renderer.domElement.addEventListener("pointerup", up);
  renderer.domElement.addEventListener("pointercancel", up);
  const postDown = (e) => {
      postPointers.add(e.pointerId);
      if (postPointers.size === 1)
        postTap = { x: e.clientX, y: e.clientY, moved: false };
      else postTap = null;
    },
    postMove = (e) => {
      if (
        postTap &&
        Math.hypot(e.clientX - postTap.x, e.clientY - postTap.y) > 7
      )
        postTap.moved = true;
    },
    postUp = (e) => {
      postPointers.delete(e.pointerId);
      if (
        !postPointers.size &&
        postTap &&
        !postTap.moved &&
        !paused &&
        !transition &&
        !shipAboard &&
        !shipDeparture
      ) {
        const id = postMarkers.pick(
          e.clientX,
          e.clientY,
          renderer.domElement,
          camera,
        );
        if (id) onPostSelect(id);
      }
      if (!postPointers.size) postTap = null;
    },
    postCancel = () => {
      postPointers.clear();
      postTap = null;
    };
  renderer.domElement.addEventListener("pointerdown", postDown);
  renderer.domElement.addEventListener("pointermove", postMove);
  renderer.domElement.addEventListener("pointerup", postUp);
  renderer.domElement.addEventListener("pointercancel", postCancel);
  const keyDown = (e) => {
      if (
        mode !== "walk" ||
        paused ||
        shipAboard ||
        shipDeparture ||
        e.target.closest("input,select,textarea,dialog")
      )
        return;
      const k = e.key.toLowerCase();
      if (
        [
          "w",
          "a",
          "s",
          "d",
          "arrowup",
          "arrowdown",
          "arrowleft",
          "arrowright",
        ].includes(k)
      ) {
        e.preventDefault();
        keys.add(k);
      }
    },
    keyUp = (e) => keys.delete(e.key.toLowerCase()),
    blur = () => {
      keys.clear();
      input.x = input.y = 0;
      walker.body.velocity.setZero();
      touches.clear();
      postCancel();
      environmentAt = -Infinity;
      last = performance.now();
    };
  window.addEventListener("keydown", keyDown);
  window.addEventListener("keyup", keyUp);
  window.addEventListener("blur", blur);
  document.addEventListener("visibilitychange", blur);
  const lost = (e) => {
    e.preventDefault();
    paused = true;
    if (onContextLost) onContextLost();
    else onError("El navegador interrumpio el 3D. Puedes volver a abrir el planeta.");
  };
  renderer.domElement.addEventListener("webglcontextlost", lost);
  setQuality("auto");
  host.dataset.graphicsMode = safeGraphics ? "safe" : mobile ? "mobile" : "default";
  resize();
  updateEnvironment(performance.now());
  if (landed) {
    orbit.enabled = false;
    walkCamera();
    camera.position.copy(targetEye);
    currentLook.copy(viewLook);
    camera.up.copy(state.normal);
    camera.lookAt(currentLook);
  } else {
    camera.lookAt(zero);
    orbit.update();
  }
  pet.group.position.copy(
    new THREE.Vector3(-0.1, 1, 0.12).normalize().multiplyScalar(RADIUS),
  );
  renderOnce();
  host.dataset.ready = "true";
  host.dataset.mode = mode;
  onReady?.();
  frame = requestAnimationFrame(update);
  return {
    performCare: (kind, onProgress) => {
      focusedSite = null;
      switchMode("walk");
      input.x = input.y = 0;
      keys.clear();
      return care.start(kind, (progress) => {
        host.dataset.careProgress = progress.toFixed(2);
        onProgress?.(progress);
      });
    },
    cancelCare: () => care.cancel(),
    getWorkPosition: () =>
      state.normal
        .clone()
        .addScaledVector(state.forward, 1 / RADIUS)
        .normalize()
        .toArray(),
    setWorkSites: (sites, objects = []) => {
      worldObjects.set([...sites, ...objects]);
      host.dataset.worldObjects = String(sites.length + objects.length);
    },
    focusObject: (normal) => {
      if (shipAboard || shipDeparture) return;
      if (!walker.locate(normal)) return;
      if (frontView) setAvatarFrontView(false);
      switchMode("walk");
      transition = null;
      orbit.enabled = false;
      state = walker.step(1 / 60, { x: 0, y: 0 }, false);
      focusedSite = new THREE.Vector3(...normal).normalize();
      inspectionShip = false;
      walkCamera();
      camera.position.copy(targetEye);
      currentLook.copy(viewLook);
      camera.up.copy(state.normal);
      camera.lookAt(currentLook);
      host.dataset.focusObject = JSON.stringify(normal);
    },
    setMode: switchMode,
    setFrontView: setAvatarFrontView,
    focusShip,
    boardShip,
    disembarkShip,
    departShip,
    getPose: () => ({
      normal: state.normal.toArray(),
      heading: state.forward.toArray(),
    }),
    setVisitors,
    setAvatarKind: (kind) => {
      avatar.setKind(kind);
      host.dataset.avatarModel = avatar.isDetailed
        ? "parchar-astronaut"
        : "fallback-astronaut";
    },
    showChatMessage,
    setChatAnchor: (element) => {
      chatElement = element;
      lastChatAnchor = 0;
    },
    setPet: (kind) => {
      pet.setKind(kind);
      host.dataset.pet = kind;
    },
    setInput: (x, y) => {
      if (shipAboard || shipDeparture || boardingMotion) return;
      if (x || y) focusedSite = null;
      input.x = x;
      input.y = y;
    },
    zoom: (amount) => {
      if (mode === "walk")
        distance = THREE.MathUtils.clamp(distance + amount, 3.2, 18);
      else {
        camera.position.multiplyScalar(amount > 0 ? 1.12 : 0.89);
        const length = THREE.MathUtils.clamp(
          camera.position.length(),
          orbit.minDistance,
          orbit.maxDistance,
        );
        camera.position.setLength(length);
      }
    },
    reset: () => {
      if (shipAboard || shipDeparture) return;
      focusedSite = null;
      walker.reset();
      state = walker.step(1 / 60, input, false);
      if (mode === "walk") {
        walkCamera();
        camera.position.copy(targetEye);
        currentLook.copy(viewLook);
        camera.up.copy(state.normal);
        camera.lookAt(currentLook);
      } else {
        camera.up.set(0, 1, 0);
        orbit.minDistance = fit * 0.7;
        camera.position.set(0.5, 1.1, 0.65).normalize().multiplyScalar(fit);
        orbit.target.copy(zero);
        orbit.update();
      }
    },
    setPalette: (id) => {
      const p = PALETTES[id] || PALETTES.jardin;
      stage.setEcology(ecology.health, 0, p.ground);
    },
    getPosition: () => state.normal.toArray(),
    setPosts: (items) => postMarkers.set(items || []),
    setEcology: (health, trees) => {
      ecology = { health, trees };
      stage.setEcology(health, 0);
      host.dataset.health = String(health);
      host.dataset.plantedTrees = String(trees);
    },
    setQuality,
    setPaused: (value) => {
      paused = value;
      blur();
    },
    dispose: () => {
      spaceSky.dispose();
      postMarkers.dispose();
      care.cancel();
      disposed = true;
      clearTimeout(petRetryTimer);
      window.removeEventListener("online", retryPetOnline);
      cancelAnimationFrame(frame);
      observer.disconnect();
      orbit.dispose();
      window.removeEventListener("keydown", keyDown);
      window.removeEventListener("keyup", keyUp);
      window.removeEventListener("blur", blur);
      document.removeEventListener("visibilitychange", blur);
      renderer.domElement.removeEventListener("wheel", wheel);
      renderer.domElement.removeEventListener("pointerdown", down);
      renderer.domElement.removeEventListener("pointermove", move);
      renderer.domElement.removeEventListener("pointerup", up);
      renderer.domElement.removeEventListener("pointercancel", up);
      renderer.domElement.removeEventListener("pointerdown", postDown);
      renderer.domElement.removeEventListener("pointermove", postMove);
      renderer.domElement.removeEventListener("pointerup", postUp);
      renderer.domElement.removeEventListener("pointercancel", postCancel);
      renderer.domElement.removeEventListener("webglcontextlost", lost);
      const gs = new Set(),
        ms = new Set();
      scene.traverse((o) => {
        if (o.isInstancedMesh) o.dispose();
        const sharedAsset =
          o.userData.sharedAstronautAsset || o.userData.sharedCompanionAsset;
        if (o.geometry && !sharedAsset) gs.add(o.geometry);
        if (!sharedAsset)
          for (const m of [].concat(o.material || [])) ms.add(m);
      });
      gs.forEach((g) => g.dispose());
      ms.forEach((m) => m.dispose());
      textures.dispose();
      shadowMap.dispose();
      stellarTextures.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    },
  };
}
