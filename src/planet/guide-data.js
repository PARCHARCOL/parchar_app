/* Copyright (c) JOSIDIA. Parchar source attribution. */
export const GUIDE_STEPS = [
  {
    id: "universe.move",
    revision: 1,
    scope: "universe",
    target: "[data-guide='universe-move']",
    title: "Explora el universo",
    text: "Arrastra para moverte. + y - acercan o alejan; Girar cambia la vista.",
  },
  {
    id: "universe.choose",
    revision: 1,
    scope: "universe",
    target: "[data-guide='universe-choose']",
    title: "Elige un planeta",
    text: "Elige un nombre o toca un planeta. Disponible significa que no tiene due\u00f1o.",
  },
  {
    id: "universe.enter",
    revision: 1,
    scope: "universe",
    target: "[data-guide='universe-enter']",
    title: "Visita y descubre",
    text: "Elige un planeta y pulsa Visitar. No necesitas permiso para mirar; su propietario no cambia.",
  },
  {
    id: "planet.walk",
    revision: 1,
    scope: "planet",
    target: "[data-guide='planet-walk']",
    title: "Recorre el planeta",
    text: "Pulsa Recorrer. Usa la palanca para moverte; en computador, las flechas.",
  },
  {
    id: "planet.wall",
    revision: 1,
    scope: "planet",
    target: "[data-guide='planet-wall']",
    title: "Abre el muro",
    text: "Abre el muro para leer y reaccionar. Publicar requiere tu cuenta y permiso.",
  },
  {
    id: "planet.bag",
    revision: 1,
    scope: "planet",
    target: "[data-guide='planet-bag']",
    title: "Cuida y crea",
    text: "Aqu\u00ed est\u00e1n tus labores, semillas y construcciones. Necesitas insumos y permiso.",
  },
  {
    id: "planet.visit",
    revision: 1,
    scope: "planet",
    target: "[data-guide='planet-universe']",
    title: "Visita otros planetas",
    text: "Vuelve al universo, elige otro planeta y pulsa Visitar. Viajar\u00e1s como un cometa.",
  },
  {
    id: "social.account",
    revision: 1,
    scope: "social",
    target: "[data-guide='social-account']",
    title: "Un planeta para ti",
    text: "Inicia sesi\u00f3n para elegir un planeta disponible. Es gratis: uno por cuenta.",
    when: (c) => c.needsAccount || c.canClaim,
  },
  {
    id: "social.posts",
    revision: 1,
    scope: "social",
    target: "[data-guide='social-posts']",
    title: "Publicaciones y reacciones",
    text: "Abre una publicaci\u00f3n para comentar o reaccionar. Nueva publicaci\u00f3n requiere permiso.",
  },
  {
    id: "social.permissions",
    revision: 1,
    scope: "social",
    target: "[data-guide='social-permissions']",
    title: "Permisos del planeta",
    text: "Solicita aqu\u00ed permiso para publicar, cuidar o construir. El due\u00f1o decide.",
    ownerText:
      "Revisa solicitudes y decide qui\u00e9n puede publicar, cuidar o construir en tu planeta.",
    when: (c) => c.claimed,
  },
  {
    id: "social.favors",
    revision: 1,
    scope: "social",
    target: "[data-guide='social-favors']",
    title: "Ayuda y recibe insumos",
    text: "Ayuda a tres personas distintas. Sus confirmaciones completan una recompensa de insumos.",
  },
];

export function guideKey(accountId) {
  return (
    "parchar_multiverse_guide:" +
    (Number.isSafeInteger(accountId) && accountId > 0
      ? "client:" + accountId
      : "guest")
  );
}
export function readGuide(storage, key) {
  try {
    const raw = storage.getItem(key);
    if (!raw || raw.length > 16000) return {};
    const data = JSON.parse(raw);
    if (
      data?.format !== 1 ||
      !data.seen ||
      typeof data.seen !== "object" ||
      Array.isArray(data.seen)
    )
      return {};
    return Object.fromEntries(
      Object.entries(data.seen)
        .filter(
          ([id, rev]) =>
            /^[a-z]+(?:[.-][a-z0-9]+)+$/.test(id) &&
            id.length <= 80 &&
            Number.isSafeInteger(rev) &&
            rev > 0 &&
            rev <= 1000,
        )
        .slice(0, 200),
    );
  } catch {
    return {};
  }
}
export function pendingGuide(steps, seen, scope, context = {}) {
  return steps.filter(
    (s) =>
      s.scope === scope &&
      (!s.when || s.when(context)) &&
      (seen[s.id] || 0) < s.revision,
  );
}
export function markGuide(seen, steps) {
  return {
    ...seen,
    ...Object.fromEntries(
      steps.map((s) => [s.id, Math.max(seen[s.id] || 0, s.revision)]),
    ),
  };
}

// Choose an empty region, never the ad row or the highlighted control.
export function guidePlacement(root, target, desiredHeight = 220) {
  const gap = 10,
    margin = 10,
    left = root.x + margin,
    top = root.y + margin;
  const right = root.x + root.width - margin,
    bottom = root.y + root.height - margin;
  const regions = [
    {
      side: "below",
      x: left,
      y: Math.max(top, target.y + target.height + gap),
      right,
      bottom,
    },
    {
      side: "above",
      x: left,
      y: top,
      right,
      bottom: Math.min(bottom, target.y - gap),
    },
    {
      side: "left",
      x: left,
      y: top,
      right: Math.min(right, target.x - gap),
      bottom,
    },
    {
      side: "right",
      x: Math.max(left, target.x + target.width + gap),
      y: top,
      right,
      bottom,
    },
  ].map((r) => ({
    ...r,
    width: Math.max(0, r.right - r.x),
    height: Math.max(0, r.bottom - r.y),
  }));
  const minimumWidth = Math.min(230, right - left);
  const choices = regions.filter(
    (r) => r.width >= minimumWidth && r.height >= 128,
  );
  const region =
    choices.find((r) => r.height >= desiredHeight) ||
    choices.sort((a, b) => b.height - a.height)[0];
  if (!region) return null;
  const width = Math.min(336, region.width),
    height = Math.min(desiredHeight, region.height);
  const x = Math.max(
    region.x,
    Math.min(region.right - width, target.x + target.width / 2 - width / 2),
  );
  const y =
    region.side === "above"
      ? region.bottom - height
      : region.side === "below"
        ? region.y
        : Math.max(region.y, Math.min(region.bottom - height, target.y));
  return { left: x - root.x, top: y - root.y, width, maxHeight: height };
}
