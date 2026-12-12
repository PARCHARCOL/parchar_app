/* Copyright (c) JOSIDIA. Parchar source attribution. */
export function bindPlanetViewport(target, view) {
  const viewport = view.visualViewport;
  const previous = target.style.getPropertyValue("--pl-viewport-height");
  let frame = 0,
    last = "";
  function update() {
    frame = 0;
    // Native page zoom must not shrink the application a second time.
    if (viewport && Math.abs(viewport.scale - 1) > 0.01) return;
    const height = Math.floor(viewport?.height || view.innerHeight);
    if (!Number.isFinite(height) || height <= 0) return;
    const value = `${height}px`;
    if (value !== last) {
      target.style.setProperty("--pl-viewport-height", value);
      last = value;
    }
  }
  function schedule() {
    if (!frame) frame = view.requestAnimationFrame(update);
  }
  view.addEventListener("resize", schedule);
  view.addEventListener("pageshow", schedule);
  viewport?.addEventListener("resize", schedule);
  update();
  return () => {
    if (frame) view.cancelAnimationFrame(frame);
    view.removeEventListener("resize", schedule);
    view.removeEventListener("pageshow", schedule);
    viewport?.removeEventListener("resize", schedule);
    if (previous) target.style.setProperty("--pl-viewport-height", previous);
    else target.style.removeProperty("--pl-viewport-height");
  };
}
