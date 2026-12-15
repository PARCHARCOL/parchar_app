/* Copyright (c) JOSIDIA. Parchar source attribution. */

export class GraphicsUnavailableError extends Error {
  constructor() {
    super("WebGL 2 context unavailable");
    this.name = "GraphicsUnavailableError";
  }
}

export class GraphicsContextLostError extends Error {
  constructor() {
    super("WebGL context lost");
    this.name = "GraphicsContextLostError";
  }
}

export function createCompatibleRenderer(THREE, options, makeCanvas = () => document.createElement("canvas")) {
  const settings = { alpha: false, ...options };
  const attempts = [settings, { ...settings, antialias: false, powerPreference: "low-power" }];
  for (const attempt of attempts) {
    const canvas = makeCanvas();
    let context;
    try {
      context = canvas.getContext("webgl2", attempt);
    } catch {
      continue;
    }
    if (context) return new THREE.WebGLRenderer({ ...attempt, canvas, context });
  }
  throw new GraphicsUnavailableError();
}

export function graphicsErrorMessage(error, destination) {
  if (error instanceof GraphicsUnavailableError) {
    return "No se pudo iniciar WebGL 2. Abre Parchar en Chrome o Firefox actualizado, fuera del navegador interno de otras apps, y vuelve a intentar. Si sigue igual, revisa que la aceleracion grafica este habilitada.";
  }
  return `No se pudo iniciar ${destination}. Reintenta; si sigue igual, actualiza el navegador o la app.`;
}
