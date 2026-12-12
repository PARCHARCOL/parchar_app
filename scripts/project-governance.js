/* Copyright (c) JOSIDIA. Parchar source attribution. */
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const root = path.resolve(__dirname, "..");
const manualPath = "docs/MANUAL_CODIGO.md";
const manifestPath = "docs/CODIGO_SHA256.txt";
const marker = "Copyright (c) JOSIDIA. Parchar source attribution.";
const beginMarker = "<!-- BEGIN JOSIDIA REGISTRY -->";
const endMarker = "<!-- END JOSIDIA REGISTRY -->";
const codeExtensions = new Set([
  ".js", ".jsx", ".cjs", ".mjs", ".ts", ".tsx", ".css", ".html",
  ".ps1", ".cmd", ".bat", ".sh",
]);
const generatedPaths = new Set([
  "public/planet.bundle.js",
  "public/spatial-wall.bundle.js",
  "public/spatial-wall.css",
  "public/creative-world-3d.module.js",
]);

function git(args) {
  return execFileSync("git", args, { cwd: root });
}

function normalize(file) {
  return file.replace(/\\/g, "/");
}

function isOwnedCode(file) {
  const normalized = normalize(file);
  return (normalized === ".githooks/pre-commit" || codeExtensions.has(path.posix.extname(normalized).toLowerCase())) &&
    !normalized.startsWith("tmp/") &&
    !normalized.startsWith("node_modules/") &&
    !normalized.startsWith("public/vendor/") &&
    !normalized.startsWith("public/planet-chunks/") &&
    !generatedPaths.has(normalized);
}

function listFiles(stagedOnly) {
  const args = stagedOnly
    ? ["ls-files", "-z", "--cached"]
    : ["ls-files", "-z", "--cached", "--others", "--exclude-standard"];
  const files = git(args).toString("utf8").split("\0").filter(Boolean).map(normalize);
  for (const config of ["package.json", "render.yaml"]) {
    if (fs.existsSync(path.join(root, config)) && !files.includes(config)) files.push(config);
  }
  return [...new Set(files)]
    .filter((file) => isOwnedCode(file) || ["package.json", "render.yaml"].includes(file))
    .sort();
}

function getContents(file, stagedOnly) {
  return stagedOnly ? git(["show", `:${file}`]) : fs.readFileSync(path.join(root, file));
}

function headerFor(file) {
  const extension = path.posix.extname(file).toLowerCase();
  if (extension === ".html") return `<!-- ${marker} -->`;
  if ([".ps1", ".sh"].includes(extension) || file === ".githooks/pre-commit") return `# ${marker}`;
  if ([".cmd", ".bat"].includes(extension)) return `REM ${marker}`;
  return `/* ${marker} */`;
}

function addHeader(file, source) {
  const text = source.toString("utf8");
  const header = headerFor(file);
  if (text.includes(marker)) return source;
  const extension = path.posix.extname(file).toLowerCase();
  if (extension === ".html") {
    const doctype = text.match(/^\uFEFF?\s*<!doctype html[^>]*>\s*/i);
    if (doctype) return Buffer.from(text.slice(0, doctype[0].length) + `${header}\n` + text.slice(doctype[0].length));
  }
  if ([".ps1", ".sh"].includes(extension) || file === ".githooks/pre-commit") {
    const prefix = text.match(/^\uFEFF?#![^\r\n]*(?:\r?\n)?/);
    if (prefix) return Buffer.from(text.slice(0, prefix[0].length) + `${header}\n` + text.slice(prefix[0].length));
  }
  if ([".cmd", ".bat"].includes(extension)) {
    const prefix = text.match(/^\uFEFF?@echo off[^\r\n]*(?:\r?\n)?/i);
    if (prefix) return Buffer.from(text.slice(0, prefix[0].length) + `${header}\r\n` + text.slice(prefix[0].length));
  }
  return Buffer.from(`${header}\n${text}`);
}

function stamp() {
  const files = listFiles(false).filter(isOwnedCode);
  const changed = [];
  for (const file of files) {
    const filePath = path.join(root, file);
    const original = fs.readFileSync(filePath);
    const updated = addHeader(file, original);
    if (!original.equals(updated)) {
      fs.writeFileSync(filePath, updated);
      changed.push(file);
    }
  }
  console.log(`Firma de autoria presente en ${files.length} fuentes; agregada a ${changed.length}.`);
}

function sha256(bytes) {
  return crypto.createHash("sha256").update(bytes).digest("hex");
}

function normalizedText(bytes) {
  return bytes.toString("utf8").replace(/\r\n/g, "\n");
}

function buildManifest(files, stagedOnly) {
  const rows = files.map((file) => {
    if (!stagedOnly && !fs.existsSync(path.join(root, file))) return null;
    return `${sha256(Buffer.from(normalizedText(getContents(file, stagedOnly))))}  ${file}`;
  }).filter(Boolean);
  const codeCount = files.filter(isOwnedCode).length;
  const content = [
    `# ${marker}`,
    "# Huellas SHA-256 de fuentes propias y configuracion de ejecucion.",
    "# Bundles generados, dependencias, modelos y recursos de terceros se excluyen.",
    `# Fuentes marcadas: ${codeCount}`,
    ...rows,
    "",
  ].join("\n");
  return { content, codeCount, entryCount: rows.length };
}

function manualRegistry(manifest, stagedOnly) {
  const manifestHash = sha256(Buffer.from(normalizedText(Buffer.from(manifest.content))));
  return [
    beginMarker,
    "",
    `- Firma de atribucion declarada: **JOSIDIA**. Fuentes marcadas: **${manifest.codeCount}**.`,
    `- Entradas con huella SHA-256 (fuentes y configuracion): **${manifest.entryCount}**.`,
    "- SHA-256 de CODIGO_SHA256.txt: " + manifestHash + ".",
    "- Referencia: version del repositorio que se esta verificando.",
    "- Actualizar: `npm run manual:update`. Comprobar: `npm run manual:check`.",
    "",
    endMarker,
  ].join("\n");
}

function assertAttribution(files, stagedOnly) {
  const missing = files.filter((file) => isOwnedCode(file) && !getContents(file, stagedOnly).toString("utf8").includes(marker));
  if (missing.length) throw new Error(`Falta la firma JOSIDIA en:\n${missing.join("\n")}\nEjecuta npm run authorship:stamp y prepara los archivos.`);
  const packageJson = JSON.parse(getContents("package.json", stagedOnly).toString("utf8"));
  if (packageJson.author !== "JOSIDIA") throw new Error('package.json debe declarar "author": "JOSIDIA".');
  const render = getContents("render.yaml", stagedOnly).toString("utf8");
  if (!render.includes(marker)) throw new Error("render.yaml no tiene la atribucion JOSIDIA.");
}

function updateFiles(stagedOnly) {
  const files = listFiles(stagedOnly);
  assertAttribution(files, stagedOnly);
  const manifest = buildManifest(files, stagedOnly);
  const manifestFile = path.join(root, manifestPath);
  const manualFile = path.join(root, manualPath);
  fs.mkdirSync(path.dirname(manifestFile), { recursive: true });
  fs.writeFileSync(manifestFile, manifest.content, "utf8");
  const current = fs.readFileSync(manualFile, "utf8");
  const start = current.indexOf(beginMarker);
  const end = current.indexOf(endMarker);
  if (start < 0 || end < start) throw new Error(`${manualPath} debe contener los marcadores de registro JOSIDIA.`);
  const block = manualRegistry(manifest, stagedOnly);
  const updated = current.slice(0, start) + block + current.slice(end + endMarker.length);
  fs.writeFileSync(manualFile, updated, "utf8");
  console.log(`Manual actualizado: ${manualPath}; ${manifest.codeCount} fuentes, ${manifest.entryCount} huellas.`);
}

function check() {
  const files = listFiles(false);
  assertAttribution(files, false);
  const expected = buildManifest(files, false);
  const manifestOnDisk = normalizedText(fs.readFileSync(path.join(root, manifestPath)));
  const manualOnDisk = normalizedText(fs.readFileSync(path.join(root, manualPath)));
  if (manifestOnDisk !== expected.content) throw new Error("CODIGO_SHA256.txt esta desactualizado. Ejecuta npm run manual:update.");
  const start = manualOnDisk.indexOf(beginMarker);
  const end = manualOnDisk.indexOf(endMarker);
  if (start < 0 || end < start) throw new Error(`${manualPath} no contiene el registro generado.`);
  const actualBlock = manualOnDisk.slice(start, end + endMarker.length);
  if (actualBlock !== manualRegistry(expected, false)) throw new Error(`${manualPath} esta desactualizado. Ejecuta npm run manual:update.`);
  console.log(`Gobernanza verificada: JOSIDIA, ${expected.codeCount} fuentes firmadas, ${expected.entryCount} huellas sincronizadas.`);
}

const mode = process.argv[2];
try {
  if (mode === "--stamp") stamp();
  else if (mode === "--update") updateFiles(false);
  else if (mode === "--update-staged") updateFiles(true);
  else if (mode === "--check") check();
  else throw new Error("Uso: --stamp | --update | --update-staged | --check");
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
