/* Copyright (c) JOSIDIA. Parchar source attribution. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

test("el multiverso sincroniza el cierre de sesion entre pestañas y al volver a primer plano", () => {
  const hook = read("src/planet/use-client-session.js");
  const account = read("public/clients.js");
  const universe = read("src/planet/UniverseView.jsx");
  const chat = read("src/planet/PrivateChat.jsx");

  assert.match(hook, /addEventListener\("storage", sync\)/);
  assert.match(hook, /addEventListener\("pageshow", sync\)/);
  assert.match(hook, /addEventListener\("focus", sync\)/);
  assert.match(chat, /addEventListener\("parchar:client-session-change", changed\)/);
  assert.match(account, /removeItem\(SESSION_KEY\);[\s\S]*parchar:client-session-change/);
  assert.match(universe, /if \(!authSession\.token\) \{\s*setMine\(null\)/);
  assert.match(universe, /\[revision, authSession\.token, authSession\.client\?\.id\]/);
});

test("una sesion revocada por el servidor se limpia sin borrar una cuenta iniciada despues", () => {
  const api = read("src/planet/community-api.js");
  const planet = read("src/planet/PlanetView.jsx");
  const social = read("src/planet/SocialPanel.jsx");
  const clients = read("public/clients.html");
  const html = read("public/planeta.html");
  const worker = read("public/service-worker.js");

  assert.match(api, /response\.status === 401 && token/);
  assert.match(api, /if \(saved\.token === token\)/);
  assert.match(planet, /setInventory\(null\);\s*setPet\("dog"\)/);
  assert.match(social, /setNeedLogin\(!authSession\.token\)/);
  assert.match(social, /if \(session\(\)\.token === requestToken\) setDashboard\(dash\)/);
  assert.match(clients, /clients\.js\?v=100/);
  assert.match(html, /planet\.bundle\.js\?v=\d+/);
  assert.match(worker, /parchar-shell-v\d+/);
  assert.match(worker, /josidia03-exploracion-v1\.glb/);
  assert.match(worker, /clients\.js\?v=100/);
});
