/* Copyright (c) JOSIDIA. Parchar source attribution. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "public/clients.html"), "utf8");
const script = fs.readFileSync(path.join(root, "public/clients.js"), "utf8");
const styles = fs.readFileSync(path.join(root, "public/styles.css"), "utf8");
const server = fs.readFileSync(path.join(root, "server.js"), "utf8");
const home = fs.readFileSync(path.join(root, "public/index.html"), "utf8");
const homeScript = fs.readFileSync(path.join(root, "public/app.js"), "utf8");

test("el registro de cuenta Parchar explica el acceso al multiverso sin exigir negocio", () => {
  assert.match(html, /<h1>Cuenta Parchar<\/h1>/);
  assert.match(script, /No necesitas registrar un negocio/);
  assert.match(html, /name="fullName"[\s\S]*name="email"[\s\S]*name="phone"[\s\S]*name="password"/);
  assert.match(server, /pathname ===\s*"\/api\/clients\/register"/);
  assert.match(server, /Cuenta cliente creada correctamente/);
});

test("el alta inicia sesión y conserva la continuación directa al planeta", () => {
  assert.match(script, /loginForm\.elements\.identifier\.value = email/);
  assert.match(script, /loginForm\.requestSubmit\(\)/);
  assert.match(script, /params\.get\('next'\)\s*===\s*'planet'/);
});

test("la validación documental del negocio permanece separada y obligatoria", () => {
  assert.match(html, /RUT del negocio[\s\S]*name="rutDocument"[\s\S]*required/);
  assert.match(html, /Cámara de Comercio del negocio[\s\S]*name="commerceDocument"[\s\S]*required/);
  assert.match(html, /Tu negocio quedara pendiente hasta ser aprobado/);
});

test("la barra y el anuncio se ocultan mientras se usa el teclado en celular", () => {
  assert.match(script, /clients-keyboard-open/);
  assert.match(script, /scrollIntoView\(\{ behavior: "smooth", block: "center" \}\)/);
  assert.match(styles, /\.clients-body\.clients-keyboard-open \.bottom-nav[\s\S]*\.clients-body\.clients-keyboard-open > \.ad-banner/);
});

test("Cuenta no repite la navegacion y conserva el banner fijo", () => {
  assert.doesNotMatch(html, /<nav class="bottom-nav public-nav"/);
  assert.match(styles, /body\.clients-body > \.ad-banner\s*\{[\s\S]*position: fixed !important/);
  assert.match(styles, /\.clients-body \.app-shell\s*\{[\s\S]*padding-bottom: calc\(var\(--ad-height\)/);
});

test("la descarga de la app queda junto al encabezado y ambos accesos usan el mismo instalador", () => {
  const topEntry = home.indexOf('id="home-install-app-btn"'),
    search = home.indexOf('id="home-search-form"');
  assert.ok(topEntry > -1 && topEntry < search);
  assert.equal((home.match(/data-install-app/g) || []).length, 2);
  assert.match(homeScript, /document\.querySelectorAll\("\[data-install-app\]"\)/);
  assert.match(homeScript, /function setInstallButtonState\(/);
  assert.match(homeScript, /button\.id === "home-install-app-btn" && !disabled/);
  assert.match(homeScript, /installButtons\.forEach\(\(button\) => \{\s*button\.addEventListener\("click"/);
  assert.match(styles, /\.home-install-button\s*\{[\s\S]*min-height: 42px/);
  assert.match(styles, /\.home-install-button\s*\{[\s\S]*border-inline-start: 3px solid var\(--neon-gold\)/);
  assert.match(styles, /\.home-install-button:disabled\s*\{[\s\S]*background: rgba\(35, 8, 71, 0\.86\)/);
});
