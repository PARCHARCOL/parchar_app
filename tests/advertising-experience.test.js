/* Copyright (c) JOSIDIA. Parchar source attribution. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const ads = fs.readFileSync(path.join(root, "public/ads.js"), "utf8");
const styles = fs.readFileSync(path.join(root, "public/styles.css"), "utf8");
const planetStyles = fs.readFileSync(path.join(root, "public/planeta.css"), "utf8");

test("an advertiser destination requires an in-app confirmation before opening externally", () => {
  const targetFlow = ads.slice(ads.indexOf("function openAdTarget"), ads.indexOf("function openAdPreview"));
  const preview = ads.slice(ads.indexOf("function openAdPreview"), ads.indexOf("function bindAdBannerClick"));
  assert.match(targetFlow, /destination\.protocol/);
  assert.match(targetFlow, /openAdPreview\(destination\.href, campaignId\)/);
  assert.doesNotMatch(targetFlow, /window\.open/);
  assert.match(preview, /showModal\(\)/);
  assert.match(preview, /Vas a salir de Parchar/);
  assert.match(preview, /trackAdClick\(dialog\.dataset\.campaignId\)/);
  assert.match(preview, /window\.open\(url, "_blank", "noopener,noreferrer"\)/);
});

test("the planet banner keeps a compact cosmic treatment and identifies sponsored content", () => {
  assert.match(planetStyles, /planet-body > \.ad-banner\.ad-compact/);
  assert.match(planetStyles, /position: fixed !important/);
  assert.match(planetStyles, /z-index: 1000/);
  assert.match(planetStyles, /#83ede0a8/);
  assert.match(ads, /pill\.textContent = "Anuncio"/);
  assert.match(styles, /\.parchar-ad-preview/);
});
