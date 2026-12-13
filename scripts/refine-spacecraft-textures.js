/* Copyright (c) JOSIDIA. Parchar source attribution. */
const fs = require("node:fs");
const path = require("node:path");
const sharp = require("sharp");

const JSON_CHUNK = 0x4e4f534a;
const BIN_CHUNK = 0x004e4942;
const FINISH_VERSION = 1;

function align4(length) {
  return (length + 3) & ~3;
}

async function refineTextures(sourcePath, outputPath) {
  const input = fs.readFileSync(sourcePath);
  if (input.toString("ascii", 0, 4) !== "glTF" || input.readUInt32LE(4) !== 2)
    throw new Error("Expected a binary glTF 2.0 spacecraft model.");

  const jsonLength = input.readUInt32LE(12),
    jsonType = input.readUInt32LE(16),
    binHeader = 20 + jsonLength;
  if (jsonType !== JSON_CHUNK || input.readUInt32LE(binHeader + 4) !== BIN_CHUNK)
    throw new Error("Expected JSON and BIN chunks in the spacecraft model.");

  const asset = JSON.parse(input.toString("utf8", 20, binHeader)),
    binLength = input.readUInt32LE(binHeader),
    binStart = binHeader + 8,
    binary = input.subarray(binStart, binStart + binLength),
    originalBufferLength = asset.buffers?.[0]?.byteLength;
  if (asset.asset?.extras?.parcharSurfaceFinishVersion)
    throw new Error("This model already has the Parchar surface finish applied.");
  if (!Number.isInteger(originalBufferLength) || originalBufferLength > binary.length)
    throw new Error("The spacecraft GLB has an invalid binary buffer length.");
  if (asset.images?.length !== 2)
    throw new Error("Expected one base-color map and one metallic-roughness map.");

  const refinedViews = new Map();
  for (const [index, image] of asset.images.entries()) {
    const sourceView = asset.bufferViews[image.bufferView];
    if (image.uri || image.mimeType !== "image/webp" || !sourceView)
      throw new Error(`Unsupported embedded spacecraft texture at index ${index}.`);

    const start = sourceView.byteOffset || 0,
      end = start + sourceView.byteLength,
      sourceTexture = binary.subarray(start, end),
      pipeline = sharp(sourceTexture).sharpen(
        index === 0
          ? { sigma: 1.05, m1: 0.6, m2: 2.2, x1: 2, y2: 10, y3: 20 }
          : { sigma: 0.75, m1: 0.4, m2: 1.4, x1: 2, y2: 10, y3: 20 },
      );
    if (index === 0) pipeline.modulate({ brightness: 1.16, saturation: 1.04, hue: 350 });
    refinedViews.set(image.bufferView, await pipeline.webp({ quality: 92, effort: 6 }).toBuffer());
  }

  const views = asset.bufferViews
      .map((view, index) => ({ view, index, start: view.byteOffset || 0 }))
      .sort((a, b) => a.start - b.start),
    parts = [];
  let sourceCursor = 0,
    outputBufferLength = 0;
  for (const { view, index, start } of views) {
    const end = start + view.byteLength;
    if (start < sourceCursor || end > originalBufferLength)
      throw new Error("Overlapping or out-of-range spacecraft buffer views.");
    if (start > sourceCursor) {
      const gap = binary.subarray(sourceCursor, start);
      parts.push(gap);
      outputBufferLength += gap.length;
    }
    const alignedOffset = align4(outputBufferLength);
    if (alignedOffset > outputBufferLength)
      parts.push(Buffer.alloc(alignedOffset - outputBufferLength));
    outputBufferLength = alignedOffset;
    const data = refinedViews.get(index) || binary.subarray(start, end);
    view.byteOffset = outputBufferLength;
    view.byteLength = data.length;
    parts.push(data);
    outputBufferLength += data.length;
    sourceCursor = end;
  }
  if (sourceCursor < originalBufferLength) {
    const trailing = binary.subarray(sourceCursor, originalBufferLength);
    parts.push(trailing);
    outputBufferLength += trailing.length;
  }

  asset.asset.extras = {
    ...asset.asset.extras,
    parcharSurfaceFinishVersion: FINISH_VERSION,
  };
  asset.buffers[0].byteLength = outputBufferLength;
  const json = Buffer.from(JSON.stringify(asset)),
    paddedJsonLength = align4(json.length),
    paddedBinLength = align4(outputBufferLength),
    jsonChunk = Buffer.alloc(paddedJsonLength, 0x20),
    binChunk = Buffer.concat([...parts, Buffer.alloc(paddedBinLength - outputBufferLength)]);
  json.copy(jsonChunk);

  const result = Buffer.alloc(12 + 8 + jsonChunk.length + 8 + binChunk.length);
  result.write("glTF", 0, 4, "ascii");
  result.writeUInt32LE(2, 4);
  result.writeUInt32LE(result.length, 8);
  result.writeUInt32LE(jsonChunk.length, 12);
  result.writeUInt32LE(JSON_CHUNK, 16);
  jsonChunk.copy(result, 20);
  const binHeaderOffset = 20 + jsonChunk.length;
  result.writeUInt32LE(binChunk.length, binHeaderOffset);
  result.writeUInt32LE(BIN_CHUNK, binHeaderOffset + 4);
  binChunk.copy(result, binHeaderOffset + 8);

  const target = path.resolve(outputPath),
    temporary = `${target}.refining`;
  try {
    fs.writeFileSync(temporary, result);
    fs.renameSync(temporary, target);
  } catch (error) {
    if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
    throw error;
  }
  console.log(`Refined two 2048px spacecraft maps: ${result.length} bytes.`);
}

const [sourcePath, outputPath] = process.argv.slice(2);
if (!sourcePath || !outputPath) {
  console.error("Usage: node scripts/refine-spacecraft-textures.js <source.glb> <output.glb>");
  process.exitCode = 2;
} else {
  refineTextures(sourcePath, outputPath).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
