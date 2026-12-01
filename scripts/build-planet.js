const path = require("node:path"),
  fs = require("node:fs/promises"),
  zlib = require("node:zlib"),
  { build } = require("esbuild");
(async () => {
  const root = path.resolve(__dirname, "..");
  await build({
    entryPoints: [path.join(root, "src/planet/main.jsx")],
    outfile: path.join(root, "public/planet.bundle.js"),
    bundle: true,
    minify: true,
    format: "esm",
    target: "es2022",
    jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"' },
    legalComments: "eof",
  });
  const data = await fs.readFile(path.join(root, "public/planet.bundle.js")),
    br = zlib.brotliCompressSync(data, {
      params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9 },
    });
  await fs.writeFile(path.join(root, "public/planet.bundle.js.br"), br);
  await fs.writeFile(
    path.join(root, "public/planet.bundle.js.gz"),
    zlib.gzipSync(data, { level: 9 }),
  );
  await fs.copyFile(
    path.join(root, "node_modules/cannon-es/LICENSE"),
    path.join(root, "public/vendor/cannon-es-LICENSE.txt"),
  );
  console.log(
    `Planet bundle: ${Math.round(data.length / 1024)}KB raw / ${Math.round(br.length / 1024)}KB Brotli; loaded only on planeta.html`,
  );
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
