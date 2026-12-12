/* Copyright (c) JOSIDIA. Parchar source attribution. */
const test = require("node:test"),
  assert = require("node:assert/strict"),
  { buildSync } = require("esbuild"),
  vm = require("node:vm"),
  path = require("node:path");
const js = buildSync({
  entryPoints: [path.join(__dirname, "../src/planet/guide-data.js")],
  bundle: true,
  platform: "node",
  format: "cjs",
  write: false,
}).outputFiles[0].text;
const context = { module: { exports: {} } };
vm.runInNewContext(js, context);
const {
  GUIDE_STEPS,
  guideKey,
  readGuide,
  pendingGuide,
  markGuide,
  guidePlacement,
} = context.module.exports;
const ids = (list) => list.map((s) => s.id).join(",");
test("first visits have contextual steps and completing a scope never repeats those steps", () => {
  assert.equal(pendingGuide(GUIDE_STEPS, {}, "universe").length, 3);
  const seen = markGuide(
    {},
    GUIDE_STEPS.filter((s) => s.scope === "universe"),
  );
  assert.equal(pendingGuide(GUIDE_STEPS, seen, "universe").length, 0);
  assert.equal(pendingGuide(GUIDE_STEPS, seen, "planet").length, 4);
  assert.equal(new Set(GUIDE_STEPS.map((s) => s.id)).size, GUIDE_STEPS.length);
  const known = markGuide({}, GUIDE_STEPS);
  assert.equal(
    pendingGuide(GUIDE_STEPS, known, "social", { claimed: true }).length,
    0,
  );
});
test("a new or revised feature shows only its own message without resetting earlier learning", () => {
  const seen = markGuide({}, GUIDE_STEPS),
    newStep = { id: "universe.future", scope: "universe", revision: 1 };
  assert.equal(
    ids(pendingGuide([...GUIDE_STEPS, newStep], seen, "universe")),
    "universe.future",
  );
  const revised = GUIDE_STEPS.map((s) =>
    s.id === "planet.bag" ? { ...s, revision: 2 } : s,
  );
  assert.equal(ids(pendingGuide(revised, seen, "planet")), "planet.bag");
  assert.equal(
    pendingGuide(revised, markGuide(seen, revised), "planet").length,
    0,
  );
});

test("an older app tab never downgrades acknowledgements from a newer guide revision", () => {
  const seen = markGuide({}, GUIDE_STEPS);
  seen["planet.bag"] = 2;
  assert.equal(pendingGuide(GUIDE_STEPS, seen, "planet").length, 0);
  assert.equal(markGuide(seen, GUIDE_STEPS)["planet.bag"], 2);
});
test("guide progress is scoped by account and corrupt or unavailable storage never blocks the wall", () => {
  assert.notEqual(guideKey(1), guideKey(2));
  assert.notEqual(guideKey(1), guideKey(null));
  assert.equal(guideKey(0), guideKey(null));
  for (const raw of [
    null,
    "oops",
    "[]",
    '{"format":2,"seen":{}}',
    '{"format":1,"seen":[]}',
    "x".repeat(17000),
  ])
    assert.equal(
      Object.keys(readGuide({ getItem: () => raw }, "key")).length,
      0,
    );
  assert.equal(
    Object.keys(
      readGuide(
        {
          getItem: () => {
            throw Error("disabled");
          },
        },
        "key",
      ),
    ).length,
    0,
  );
  const result = readGuide(
    {
      getItem: () =>
        JSON.stringify({
          format: 1,
          seen: {
            "universe.move": 1,
            "planet.bag": 2,
            "bad id": 1,
            "universe.invalid": -1,
            "social.text": "1",
            constructor: 1,
          },
        }),
    },
    "key",
  );
  assert.equal(result["universe.move"], 1);
  assert.equal(result["planet.bag"], 2);
  assert.equal(Object.keys(result).length, 2);
});
test("account and permission tips reflect the actual planet state", () => {
  assert.ok(
    ids(
      pendingGuide(GUIDE_STEPS, {}, "social", {
        needsAccount: true,
        claimed: false,
      }),
    ).includes("social.account"),
  );
  assert.ok(
    !ids(pendingGuide(GUIDE_STEPS, {}, "social", { claimed: false })).includes(
      "social.permissions",
    ),
  );
  assert.ok(
    !ids(pendingGuide(GUIDE_STEPS, {}, "social", { claimed: true })).includes(
      "social.account",
    ),
  );
  assert.ok(
    ids(pendingGuide(GUIDE_STEPS, {}, "social", { claimed: true })).includes(
      "social.permissions",
    ),
  );
});

test("visiting another planet has an explicit return, selection and comet travel step", () => {
  const enter = GUIDE_STEPS.find((s) => s.id === "universe.enter"),
    travel = GUIDE_STEPS.find((s) => s.id === "planet.visit");
  assert.ok(enter.text.includes("No necesitas permiso para mirar"));
  assert.ok(travel.text.includes("Vuelve al universo"));
  assert.ok(travel.text.includes("elige otro planeta y pulsa Visitar"));
  assert.ok(travel.text.includes("cometa"));
});
test("coachmarks fit phone, landscape, tablet and desktop scenes without covering their target or ad row", () => {
  for (const [width, height] of [
    [320, 505],
    [390, 781],
    [740, 961],
    [844, 350],
    [1365, 825],
  ])
    for (const target of [
      { x: width / 2 - 90, y: 76, width: 180, height: 46 },
      { x: 12, y: height - 130, width: width - 82, height: 110 },
      { x: width - 58, y: 12, width: 44, height: 44 },
    ])
      for (const desired of [180, 260, 390]) {
        const root = { x: 0, y: 0, width, height },
          p = guidePlacement(root, target, desired);
        assert.ok(p, JSON.stringify({ root, target, desired }));
        const h = Math.min(desired, p.maxHeight),
          right = p.left + p.width,
          bottom = p.top + h;
        assert.ok(
          p.left >= 0 && p.top >= 0 && right <= width && bottom <= height,
          JSON.stringify(p),
        );
        const overlap =
          p.left < target.x + target.width &&
          right > target.x &&
          p.top < target.y + target.height &&
          bottom > target.y;
        assert.equal(overlap, false, JSON.stringify({ root, target, p }));
      }
});
