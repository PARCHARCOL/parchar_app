/* Copyright (c) JOSIDIA. Parchar source attribution. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const read = (name) => fs.readFileSync(path.join(__dirname, "../public", name), "utf8");

test("actualizar desde el planeta activa el worker antes de recargar", async () => {
  const listeners = new Map();
  let reloaded, activated = false;
  const worker = {
    state: "installed",
    addEventListener: (name, fn) => listeners.set(name, fn),
    removeEventListener: (name) => listeners.delete(name),
    postMessage: (message) => {
      assert.equal(message.type, "SKIP_WAITING");
      activated = true;
      worker.state = "activated";
    },
  };
  const registration = { waiting: worker, update: async () => {} };
  const window = {
    setTimeout, clearTimeout,
    location: { href: "https://parchar.test/planeta.html", replace: (url) => { reloaded = url; } },
  };
  const navigator = { serviceWorker: {
    register: async () => registration,
    addEventListener: () => {},
  } };
  const document = { readyState: "loading" };
  window.addEventListener = () => {};
  vm.runInNewContext(read("update.js"), { window, navigator, document, URL, Date });
  await window.parcharUpdateNow();
  assert.equal(activated, true);
  assert.equal(new URL(reloaded).pathname, "/planeta.html");
  assert.ok(new URL(reloaded).searchParams.has("app-refresh"));
});

test("una nueva version se activa solo despues de guardar los recursos", async () => {
  const handlers = {};
  const order = [];
  const self = {
    addEventListener: (name, fn) => { handlers[name] = fn; },
    skipWaiting: async () => { order.push("activate"); },
  };
  const caches = { open: async () => ({
    addAll: async () => { order.push("cached"); },
  }) };
  vm.runInNewContext(read("service-worker.js"), { self, caches });
  let installed;
  handlers.install({ waitUntil: (promise) => { installed = promise; } });
  await installed;
  assert.deepEqual(order, ["cached", "activate"]);
});
