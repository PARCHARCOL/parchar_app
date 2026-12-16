/* Copyright (c) JOSIDIA. Parchar source attribution. */
import { Vector3, PerspectiveCamera, Object3D, Matrix4 } from "three";
import { createLayout, chooseLandingNormal, obstaclesFor, landingShipObstacle } from "./layout";
import { createWalker } from "./physics";
import { RADIUS, PLAYER_RADIUS, PALETTES, DOCKED_SHIP_SCALE } from "./spec";
import { boardingFrame, boardingPath, sampleBoardingPath } from "./ship-boarding";
import { HATCH_Z, HATCH_FLOOR, rampKinematics } from "./ship-hatch";
import { BIOMES } from "./worlds";
import { CARE_TASKS } from "./care-actions";
import proportions from "../../lib/ship-proportions.cjs";

// A CPU-projected, interactive view for browsers that cannot create WebGL 2.
export function createCanvasPlanet(host, options) {
  const { world, landed, onMode, onNear, onShipPhase, onPostSelect } = options;
  const biome = BIOMES[world.biome] || BIOMES.jardin;
  const layout = createLayout(world.seed, biome);
  const dock = landed ? chooseLandingNormal(layout) : null;
  const obstacles = obstaclesFor(layout);
  if (dock) obstacles.push(landingShipObstacle(dock));
  const walker = createWalker(obstacles);
  let state = walker.step(1 / 60, { x: 0, y: 0 }, false);
  const canvas = document.createElement("canvas"), ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw new Error("Canvas 2D unavailable");
  canvas.style.cssText = "width:100%;height:100%;display:block;touch-action:none";
  canvas.setAttribute("aria-label", "Planeta en modo compatible");
  host.appendChild(canvas);
  const camera = new PerspectiveCamera(48, 1, 0.25, 2000);
  const orbit = new Vector3(0.5, 1.1, 0.65).normalize();
  const input = { x: 0, y: 0 }, keys = new Set(), pointers = new Map();
  let mode = landed ? "walk" : "orbit", distance = 8, orbitDistance = 64;
  let palette = PALETTES[biome.palette] || PALETTES.jardin, paused = false, disposed = false;
  let posts = [], visitors = [], sites = [], pet = "dog", avatarKind = "man", front = false, aboard = false;
  let boarding = null, hatchOpen = 0;
  const dockScale = DOCKED_SHIP_SCALE, canvasShip = new Object3D();
  if (dock) {
    const forward = new Vector3(0, 0, -1).projectOnPlane(dock).normalize();
    const right = new Vector3().crossVectors(dock, forward).normalize();
    canvasShip.position.copy(dock).multiplyScalar(RADIUS + 1.3 * dockScale);
    canvasShip.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(right, dock, forward));
    canvasShip.scale.setScalar(dockScale);
    canvasShip.updateMatrixWorld(true);
  }
  let nearId = "", frame = 0, last = 0, drawn = 0, width = 1, height = 1, care = null, departure = null;
  let hits = [], chat = null, dirty = true, sized = false;
  const shepherdSprite = new Image();
  shepherdSprite.onload = () => { if (!disposed) dirty = true; };
  shepherdSprite.src = "/assets/parchar-shepherd-sprite.webp?v=2";
  const lightDirection = new Vector3(-0.3, 0.85, 0.4);
  const surface = (n, h = 0) => n.clone().multiplyScalar(RADIUS + h);
  const vec = (a) => new Vector3(...a).normalize();
  const valid = (a) => Array.isArray(a) && a.length === 3 && a.every(Number.isFinite) && a.some((v) => v !== 0);
  const avatarColor = (kind) => kind === "woman" ? "#a85e79" : kind === "classic" ? "#6f75a5" : "#de8737";
  function fitDistance() {
    const halfAngle = Math.atan(Math.tan(48 * Math.PI / 360) * Math.min(1, width / height));
    return RADIUS / Math.sin(halfAngle) * 1.13;
  }
  function resize() {
    dirty = true;
    const previousFit = fitDistance();
    width = Math.max(1, host.clientWidth);
    height = Math.max(1, host.clientHeight);
    const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    orbitDistance = sized ? orbitDistance / previousFit * fitDistance() : fitDistance();
    sized = true;
  }
  function setMode(next) {
    if (!["walk", "orbit"].includes(next) || next === mode) return;
    mode = next;
    if (next !== "walk" && front) {
      front = false;
      options.onAvatarView?.(false);
    }
    input.x = input.y = 0;
    keys.clear();
    host.dataset.mode = mode;
    onMode?.(mode);
  }
  function cameraUpdate() {
    if (mode === "orbit") {
      camera.position.copy(orbit).multiplyScalar(orbitDistance);
      camera.up.set(0, 1, 0);
      camera.lookAt(0, 0, 0);
    } else {
      const actor = boarding?.pose || state;
      const side = new Vector3().crossVectors(actor.forward, actor.normal).normalize();
      camera.position.copy(actor.position).addScaledVector(actor.normal, 1.1 + distance * 0.31)
        .addScaledVector(actor.forward, (front && !boarding ? 1 : -1) * distance * 0.88);
      camera.up.copy(actor.normal);
      camera.lookAt(actor.position.clone().addScaledVector(actor.normal, 0.4).addScaledVector(actor.forward, front ? 0 : 0.7)
        .addScaledVector(side, 0));
    }
    camera.updateMatrixWorld();
  }
  function project(p) {
    const local = p.clone().applyMatrix4(camera.matrixWorldInverse);
    if (local.z > -0.3) return null;
    const z = -local.z, q = local.applyMatrix4(camera.projectionMatrix);
    return { x: (q.x + 1) * width / 2, y: (1 - q.y) * height / 2, z,
      scale: height / (2 * Math.tan(48 * Math.PI / 360) * z) };
  }
  function visible(n, h = 0) {
    return n.dot(camera.position) > RADIUS + h - 0.2;
  }
  function polygon(points, color, stroke) {
    if (points.some((p) => !p)) return;
    ctx.beginPath();
    points.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
    ctx.closePath(); ctx.fillStyle = color; ctx.fill();
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1; ctx.stroke(); }
  }
  function ellipse(x, y, rx, ry, color) {
    if (!(rx > 0 && ry > 0 && rx < 10000 && ry < 10000)) return;
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill();
  }
  // The mesh is fixed; only its screen projection changes when the camera moves.
  const rows = 36, cols = 72, vertices = [], faces = [];
  for (let y = 0; y <= rows; y++) {
    for (let x = 0; x < cols; x++) {
      const a = y / rows * Math.PI, b = x / cols * Math.PI * 2;
      vertices.push(new Vector3(Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b)));
    }
  }
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const a = y * cols + x, b = y * cols + (x + 1) % cols;
    const c = a + cols, d = b + cols;
    faces.push({ ids: [a, b, d, c], normal: vertices[a].clone().add(vertices[b]).add(vertices[c]).add(vertices[d]).normalize(),
      tint: ((x * 17 + y * 31) % 7) - 3 });
  }
  function ground() {
    const base = parseInt(palette.ground.slice(1), 16);
    const rgb = [base >> 16, (base >> 8) & 255, base & 255];
    const projected = new Map();
    const vertex = (i) => {
      if (!projected.has(i)) projected.set(i, project(surface(vertices[i])));
      return projected.get(i);
    };
    const visibleFaces = [];
    for (const f of faces) {
      if (!visible(f.normal)) continue;
      const pts = f.ids.map(vertex);
      if (pts.some((p) => !p)) continue;
      const z = pts.reduce((sum, p) => sum + p.z, 0) / 4;
      const light = 0.78 + 0.22 * Math.max(0, f.normal.dot(lightDirection)) + f.tint * 0.002;
      const color = `rgb(${rgb.map((v) => Math.round(v * light)).join(",")})`;
      visibleFaces.push({ pts, z, color });
    }
    visibleFaces.sort((a, b) => b.z - a.z);
    for (const f of visibleFaces) {
      polygon(f.pts, f.color, f.color);
    }
  }
  function drawObject(item) {
    const { normal: n, type } = item;
    if (!visible(n, 1)) return;
    const p = project(surface(n, 0.04 + (item.base || 0))), top = project(surface(n, item.h + (item.base || 0)));
    if (!p || !top || p.x < -150 || p.x > width + 150 || p.y < -150 || p.y > height + 150) return;
    const s = Math.min(p.scale, 180), r = Math.max(1, s * (item.r || 0.5));
    if (type === "tree") {
      ctx.strokeStyle = "#805437"; ctx.lineWidth = Math.max(1, s * 0.14);
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(top.x, top.y); ctx.stroke();
      ellipse(top.x, top.y, r, r * 0.85, item.color);
      ellipse(top.x - r * 0.25, top.y - r * 0.24, r * 0.57, r * 0.43, "#78a655");
    } else if (type === "house") {
      const w = r, h = r * 0.85;
      polygon([{ x: p.x-w, y:p.y }, { x:p.x+w, y:p.y }, { x:p.x+w,y:p.y-h }, { x:p.x-w,y:p.y-h }], "#dfbe91", "#82644d");
      polygon([{ x:p.x-w*1.16,y:p.y-h }, { x:p.x,y:p.y-h*1.75 }, { x:p.x+w*1.16,y:p.y-h }], biome.roof || "#c97650", "#87553b");
      ctx.fillStyle = "#644a38"; ctx.fillRect(p.x-r*0.23,p.y-h*0.6,r*0.46,h*0.6);
    } else if (type === "ship") {
      if (p.z < 4) return;
      const forward = new Vector3(0, 0, 1).applyQuaternion(canvasShip.quaternion).projectOnPlane(n).normalize();
      const side = new Vector3().crossVectors(n, forward).normalize();
      const point = (x, y, h) => project(surface(n, h + (item.base || 0)).addScaledVector(side, x).addScaledVector(forward, y));
      const shape = (coords, fill) => polygon(coords.map(([x,y,h]) => point(x,y,h)), fill, "#79502e");
      const hull = (coords, color) => shape(coords.map(([x, z, h]) =>
        [x * dockScale / 0.48 * proportions.width, z * dockScale / 0.48, h * dockScale / 0.48 * proportions.height]), color);
      hull([[-0.8,2.9,0.6],[-1.6,0,0.9],[-4,-0.8,0.8],[-4,-1.7,0.8],[-1.1,-1.2,1.1],[1.1,-1.2,1.1],[4,-1.7,0.8],[4,-0.8,0.8],[1.6,0,0.9],[0.8,2.9,0.6]], "#c88a4b");
      hull([[-0.8,2.9,0.6],[-1,0.1,1.3],[-0.7,-3.05,1.4],[0.7,-3.05,1.4],[1,0.1,1.3],[0.8,2.9,0.6]], "#d49a56");
      hull([[-0.55,2.35,0.9],[-0.68,0.6,1.4],[0.68,0.6,1.4],[0.55,2.35,0.9]], "#303c32");
      if (hatchOpen > 0.02) {
        const { length, inner, outer } = rampKinematics(dockScale, hatchOpen);
        const rotate = (y, z, a) => [y * Math.cos(a) - z * Math.sin(a), y * Math.sin(a) + z * Math.cos(a)];
        const [jy, jz] = rotate(0.12, -length / 2, inner);
        const [ey, ez] = rotate(-0.06, -length / 2, outer);
        const [ty, tz] = rotate(0.12 + ey, -length / 2 + ez, inner);
        const [sy, sz] = rotate(0.06, 0, inner);
        const baseY = HATCH_FLOOR - 0.06, baseZ = HATCH_Z - 0.05;
        const edge = (x, y, z) => [x * dockScale, (baseZ + z) * dockScale, (1.3 + baseY + y) * dockScale];
        shape([edge(-0.725,sy,sz),edge(0.725,sy,sz),edge(0.68,jy,jz),edge(-0.68,jy,jz)], "#697174");
        shape([edge(-0.68,jy,jz),edge(0.68,jy,jz),edge(0.64,ty,tz),edge(-0.64,ty,tz)], "#697174");
      }
    } else if (type === "post") {
      polygon([{ x:top.x,y:top.y-r }, { x:top.x+r,y:top.y }, { x:top.x,y:top.y+r }, { x:top.x-r,y:top.y }], "#ffd66e", "#936d30");
      hits.push({ x:top.x, y:top.y, r:Math.max(14,r*2), id:item.id });
    } else if (type === "avatar") {
      ctx.strokeStyle = item.color; ctx.lineWidth = Math.max(2, s * 0.24); ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(p.x-r*0.4,p.y); ctx.lineTo(top.x,top.y+r*0.3); ctx.lineTo(p.x+r*0.4,p.y); ctx.stroke();
      if (!item.front) {
        ctx.fillStyle = "#76502e";
        ctx.fillRect(top.x - r * 0.66, top.y + r * 0.7, r * 1.32, r * 1.65);
      }
      ellipse(top.x,top.y,r*0.55,r*0.55,"#27323a");
      if (item.front) {
        ellipse(top.x, top.y, r * 0.43, r * 0.32, "#b58c48");
        ellipse(top.x-r*0.12,top.y-r*0.1,r*0.19,r*0.1,"#e7c684");
      } else ellipse(top.x, top.y, r * 0.39, r * 0.39, "#b9782d");
    } else if (type === "pet" && item.kind === "dog") {
      if (!shepherdSprite.complete || !shepherdSprite.naturalWidth) return;
      const ahead = project(surface(n, 0.04).addScaledVector(state.forward, 0.5));
      const step = state.speed > 0.15 ? 1 + Math.floor(performance.now() / 125) % 8 : 0;
      const size = Math.min(320, Math.max(10, s * 1.35));
      ctx.save();
      ctx.translate(p.x, p.y);
      if (ahead && ahead.x > p.x) ctx.scale(-1, 1);
      ctx.drawImage(shepherdSprite, step * 256, 0, 256, 256, -size / 2, -size * 0.85, size, size);
      ctx.restore();
    } else {
      ellipse(p.x,p.y,r,r*0.42,type === "water" ? "#49b8c7" : "#d7899c");
    }
  }
  function beginBoarding(exiting) {
    if (!dock || boarding || departure || aboard !== exiting) return false;
    const footprint = [{ x: 0, z: 0, halfX: 4, halfZ: 6.2 }];
    const path = boardingPath(canvasShip, state.position, footprint, dockScale, exiting, obstaclesFor(layout));
    if (!path) return false;
    aboard = false;
    front = false;
    options.onAvatarView?.(false);
    setMode("walk");
    blur();
    boarding = { path, exiting, start: performance.now(), duration: Math.max(650, path.length / 3.3 * 1000), pose: sampleBoardingPath(path, 0) };
    host.dataset.shipAboard = "false";
    onShipPhase?.(exiting ? "disembarking" : "boarding");
    return true;
  }
  function draw() {
    cameraUpdate();
    const sky = ctx.createLinearGradient(0, 0, 0, height);
    sky.addColorStop(0, biome.sky || "#be90c9"); sky.addColorStop(1, "#ddbddb");
    ctx.fillStyle = sky; ctx.fillRect(0, 0, width, height);
    ground();
    const objects = layout.trees.map((t) => ({ normal:t.normal, type:"tree", h:1.8*t.scale, r:0.72*t.scale,
      color:(biome.leaves || ["#619449"])[t.variant % (biome.leaves?.length || 1)] }));
    for (const l of layout.landmarks) objects.push({ normal:l.normal, type:({casa:"house",fuente:"water"})[l.id] || "garden", h:2, r:l.id === "casa" ? 1.65 : 1.2 });
    if (dock && !aboard && !departure) objects.push({ normal:dock, type:"ship", h:1.5, r:3.1 });
    if (dock && departure) {
      const t = Math.min(1, (performance.now() - departure.start) / 2800);
      const normal = dock.clone().addScaledVector(new Vector3(0, 0, 1).applyQuaternion(canvasShip.quaternion), t * 0.6).normalize();
      objects.push({ normal, type:"ship", h:1.5, r:3.1, base:t * t * 32 });
    }
    for (const p of posts) if (valid(p.normal)) objects.push({ normal:vec(p.normal), type:"post", h:1, r:0.24, id:p.id });
    for (const p of sites) if (valid(p.normal)) objects.push({ normal:vec(p.normal), type:p.kind === "water" ? "water" : "garden", h:0.5, r:0.65 });
    for (const p of visitors) if (valid(p.normal)) objects.push({ normal:vec(p.normal), type:"avatar", h:1.5, r:0.36, color:avatarColor(p.avatar) });
    if (mode === "walk" && !aboard && !boarding?.pose.inside) {
      const pose = boarding?.pose;
      const normal = pose ? pose.position.clone().normalize() : state.normal;
      const base = pose ? pose.position.length() - RADIUS - PLAYER_RADIUS - 0.08 : 0;
      objects.push({ normal, base, type:"avatar", h:1.5, r:0.36, color:avatarColor(avatarKind), front });
    }
    if (mode === "walk" && !aboard) {
      const side = new Vector3().crossVectors(state.forward,state.normal).normalize();
      objects.push({ normal:state.normal.clone().addScaledVector(side, 1.1/RADIUS).normalize(), type:"pet", kind:pet, h:pet === "cat" ? 0.45 : 0.94, r:0.27 });
    }
    hits = [];
    objects.sort((a,b) => surface(b.normal).distanceTo(camera.position) - surface(a.normal).distanceTo(camera.position));
    objects.forEach(drawObject);
    if (chat && mode === "walk") {
      const p = project(surface(state.normal, 2.2));
      if (p) { chat.style.left = `${p.x}px`; chat.style.top = `${p.y}px`; }
    }
  }
  function tick(now) {
    if (disposed) return;
    frame = requestAnimationFrame(tick);
    if (now - drawn < 45) return;
    const dt = Math.min(0.1, (now - (last || now)) / 1000); last = drawn = now;
    if (boarding) {
      const elapsed = now - boarding.start;
      const { progress, hatch, done } = boardingFrame(elapsed, boarding.duration);
      hatchOpen = hatch;
      boarding.pose = sampleBoardingPath(boarding.path, progress);
      if (done) {
        const motion = boarding;
        boarding = null; hatchOpen = 0;
        if (motion.exiting) {
          walker.placeAt(motion.pose.normal, motion.pose.forward);
          state = walker.step(1 / 60, { x: 0, y: 0 }, false);
          onShipPhase?.("landed");
        } else {
          aboard = true; host.dataset.shipAboard = "true"; onShipPhase?.("aboard");
        }
      }
      dirty = true;
    }
    if (!paused && mode === "walk" && !aboard && !boarding && !care && (input.x || input.y || keys.size || state.speed > 0.03)) {
      const x = Math.max(-1,Math.min(1,input.x + Number(keys.has("d") || keys.has("arrowright")) - Number(keys.has("a") || keys.has("arrowleft"))));
      const y = Math.max(-1,Math.min(1,input.y + Number(keys.has("w") || keys.has("arrowup")) - Number(keys.has("s") || keys.has("arrowdown"))));
      state = walker.step(dt, { x, y }, true);
      dirty = true;
    }
    if (care) {
      care.time += dt;
      const p = Math.min(1, care.time / 4.5);
      care.progress(p); host.dataset.careProgress = p.toFixed(2);
      if (p === 1) { const action = care; care = null; action.resolve({ kind:action.kind }); }
    }
    if (departure) dirty = true;
    if (departure && now - departure.start >= 2800) {
      const done = departure.done; departure = null; host.dataset.shipPhase = "departed"; done?.();
    }
    const nearest = mode === "walk" ? layout.landmarks.map((l) => ({ ...l, distance:l.normal.distanceTo(state.normal)*RADIUS })).sort((a,b) => a.distance-b.distance)[0] : null;
    const id = nearest && nearest.distance < 7 ? nearest.id : "";
    if (id !== nearId) { nearId = id; onNear?.(id ? nearest : null); }
    host.dataset.position = state.normal.toArray().map((n) => n.toFixed(4)).join(",");
    if (dirty) { draw(); dirty = false; }
  }
  function down(e) { pointers.set(e.pointerId,{x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY}); canvas.setPointerCapture(e.pointerId); }
  function move(e) {
    const p = pointers.get(e.pointerId); if (!p || paused) return;
    const dx = e.clientX-p.x, dy = e.clientY-p.y; p.x=e.clientX; p.y=e.clientY;
    dirty = true;
    if (mode === "orbit") {
      orbit.applyAxisAngle(new Vector3(0,1,0),-dx*0.006);
      const right = new Vector3().crossVectors(new Vector3(0,1,0),orbit).normalize();
      const candidate = orbit.clone().applyAxisAngle(right,-dy*0.006);
      if (Math.abs(candidate.y) < 0.98) orbit.copy(candidate);
    } else if (!aboard && !boarding) {
      walker.turn(-dx*0.006);
      state=walker.step(0, {x:0,y:0}, false);
    }
  }
  function up(e) {
    const p = pointers.get(e.pointerId); pointers.delete(e.pointerId);
    if (!p || Math.hypot(e.clientX-p.startX,e.clientY-p.startY)>8) return;
    const rect = canvas.getBoundingClientRect(), x=e.clientX-rect.left, y=e.clientY-rect.top;
    const hit = hits.find((h) => Math.hypot(h.x-x,h.y-y) <= h.r);
    if (hit) onPostSelect?.(hit.id);
  }
  function key(e) { if (e.target instanceof HTMLElement && /INPUT|TEXTAREA|SELECT|BUTTON/.test(e.target.tagName)) return;
    const k=e.key.toLowerCase(); if (["w","a","s","d","arrowup","arrowdown","arrowleft","arrowright"].includes(k)) { keys.add(k); e.preventDefault(); } }
  function keyUp(e) { keys.delete(e.key.toLowerCase()); }
  function blur() { keys.clear(); pointers.clear(); input.x=input.y=0; }
  function wheel(e) { e.preventDefault(); zoom(e.deltaY > 0 ? 1 : -1); dirty = true; }
  function zoom(amount) { if (mode === "walk") distance=Math.max(3.2,Math.min(18,distance+amount));
    else orbitDistance=Math.max(fitDistance()*0.55,Math.min(fitDistance()*2,orbitDistance*(amount>0?1.12:0.89))); }
  function cancelCare() { if (care) { care.resolve(null); care=null; } }
  const observer = new ResizeObserver(resize); observer.observe(host); resize();
  canvas.addEventListener("pointerdown",down); canvas.addEventListener("pointermove",move);
  canvas.addEventListener("pointerup",up); canvas.addEventListener("pointercancel",up);
  canvas.addEventListener("wheel",wheel,{passive:false});
  window.addEventListener("keydown",key); window.addEventListener("keyup",keyUp); window.addEventListener("blur",blur);
  host.dataset.graphicsMode="canvas"; host.dataset.ready="true"; host.dataset.mode=mode;
  frame=requestAnimationFrame(tick); options.onReady?.();
  const api = {
    setMode, zoom, setFrontView: (value) => {
      front = Boolean(value); dirty = true;
      host.dataset.avatarView = front ? "front" : "back";
      options.onAvatarView?.(front);
    },
    setInput: (x,y) => { if (!aboard && !boarding) { input.x=x; input.y=y; } },
    setPaused: (value) => { paused=value; blur(); }, setQuality: () => {},
    setPalette: (id) => { palette=PALETTES[id] || PALETTES.jardin; },
    setPet: (kind) => { pet=kind; }, setAvatarKind: (kind) => { if (["man", "woman", "classic"].includes(kind)) avatarKind=kind; dirty=true; }, setChatAnchor: (element) => { chat=element; }, showChatMessage: () => {},
    setVisitors: (items) => { visitors=Array.isArray(items)?items.filter((v) => valid(v.normal)).slice(0,24):[]; },
    setPosts: (items) => { posts=Array.isArray(items)?items:[]; },
    setWorkSites: (items, objects=[]) => { sites=[...items,...objects]; },
    setEcology: (health, trees) => { host.dataset.health=String(health); host.dataset.plantedTrees=String(trees); },
    getPosition: () => state.normal.toArray(), getPose: () => ({normal:state.normal.toArray(),heading:state.forward.toArray()}),
    getWorkPosition: () => state.normal.clone().addScaledVector(state.forward,1/RADIUS).normalize().toArray(),
    focusObject: (normal) => { if (valid(normal) && !aboard && walker.locate(normal)) { state=walker.step(1/60,{x:0,y:0},false); setMode("walk"); } },
    focusShip: () => { if (!dock || aboard || boarding) return false; walker.locate(dock.toArray(),0.3); state=walker.step(1/60,{x:0,y:0},false); setMode("walk"); onShipPhase?.("landed"); return true; },
    boardShip: () => beginBoarding(false),
    disembarkShip: () => beginBoarding(true),
    departShip: (done) => { if (!aboard || departure || boarding) return false; aboard=false; departure={start:performance.now(),done}; setMode("orbit"); return true; },
    performCare: (kind,progress=()=>{}) => { if (!CARE_TASKS[kind] || care) return Promise.resolve(null); setMode("walk"); blur();
      return new Promise((resolve) => { care={kind,progress,resolve,time:0}; }); },
    cancelCare, reset: () => { if (aboard) return; walker.reset(); state=walker.step(1/60,{x:0,y:0},false); orbit.set(0.5,1.1,0.65).normalize(); orbitDistance=fitDistance(); distance=8; },
    dispose: () => { disposed=true; shepherdSprite.onload=null; cancelAnimationFrame(frame); cancelCare(); observer.disconnect();
      window.removeEventListener("keydown",key); window.removeEventListener("keyup",keyUp); window.removeEventListener("blur",blur); canvas.remove(); },
  };
  for (const [name, fn] of Object.entries(api)) {
    api[name] = (...args) => { dirty = true; return fn(...args); };
  }
  return api;
}
