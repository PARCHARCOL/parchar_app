/* Copyright (c) JOSIDIA. Parchar source attribution. */
const path = require("node:path"),
  fs = require("node:fs/promises"),
  zlib = require("node:zlib"),
  { execFileSync } = require("node:child_process"),
  { build } = require("esbuild");
(async () => {
  const root = path.resolve(__dirname, ".."),
    publicDir = path.join(root, "public");
  let trackedChunks = new Set();
  try {
    trackedChunks = new Set(
      execFileSync("git", ["ls-files", "--", "public/planet-chunks"], {
        cwd: root,
        encoding: "utf8",
      })
        .split(/\r?\n/)
        .filter(Boolean)
        .map((file) => path.basename(file)),
    );
  } catch {
    // Without Git metadata, leave existing chunks untouched.
  }
  const result = await build({
    entryPoints: [{ in: path.join(root, "src/planet/main.jsx"), out: "planet.bundle" }],
    outdir: publicDir,
    chunkNames: "planet-chunks/[name]-[hash]",
    bundle: true,
    splitting: true,
    minify: true,
    format: "esm",
    target: "es2022",
    jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"' },
    legalComments: "eof",
    write: false,
  });
  const chunkDir = path.join(publicDir, "planet-chunks"),
    currentChunks = new Set();
  await fs.mkdir(chunkDir, { recursive: true });
  for (const output of result.outputFiles) {
    if (!output.path.includes(`${path.sep}planet-chunks${path.sep}`) || !output.path.endsWith(".js")) continue;
    const name = path.basename(output.path);
    currentChunks.add(name);
    currentChunks.add(`${name}.br`);
    currentChunks.add(`${name}.gz`);
  }
  for (const entry of await fs.readdir(chunkDir, { withFileTypes: true })) {
    if (
      entry.isFile() &&
      /^[a-z0-9-]+-[A-Z0-9]{8}\.js(?:\.(?:br|gz))?$/.test(entry.name) &&
      trackedChunks.has(entry.name) &&
      !currentChunks.has(entry.name)
    ) {
      await fs.rm(path.join(chunkDir, entry.name));
    }
  }
  for (const output of result.outputFiles) {
    await fs.mkdir(path.dirname(output.path), { recursive: true });
    await fs.writeFile(output.path, output.contents);
    if (!output.path.endsWith(".js")) continue;
    const br = zlib.brotliCompressSync(output.contents, {
      params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9 },
    });
    await fs.writeFile(`${output.path}.br`, br);
    await fs.writeFile(
      `${output.path}.gz`,
      zlib.gzipSync(output.contents, { level: 9 }),
    );
  }
  const data = await fs.readFile(path.join(publicDir, "planet.bundle.js")),
    br = zlib.brotliCompressSync(data, {
      params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9 },
    });
  await fs.copyFile(
    path.join(root, "node_modules/cannon-es/LICENSE"),
    path.join(root, "public/vendor/cannon-es-LICENSE.txt"),
  );
  console.log(
    `Planet bundle: ${Math.round(data.length / 1024)}KB raw / ${Math.round(br.length / 1024)}KB Brotli; ${result.outputFiles.filter((file) => file.path.endsWith(".js") && file.path.includes("planet-chunks")).length} deferred chunks`,
  );
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
