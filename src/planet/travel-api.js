/* Copyright (c) JOSIDIA. Parchar source attribution. */
import { useEffect } from "react";
import { planetApi, session } from "./community-api";
import { remoteJourney } from "./travel-path";
const mine = new Set();
export function announceJourney(journey, onFailure) {
  mine.add(journey.id);
  if (mine.size > 16) mine.delete(mine.values().next().value);
  if (!session().token) return () => {};
  let finished = false;
  const controller = new AbortController(),
    timeout = setTimeout(() => controller.abort(), 10000);
  const end = () =>
    planetApi(`/travels/${journey.id}/end`, {
      method: "POST",
      body: "{}",
      keepalive: true,
    }).catch(() => {});
  const request = planetApi("/travels", {
    method: "POST",
    signal: controller.signal,
    body: JSON.stringify({
      id: journey.id,
      fromId: journey.from.id,
      toId: journey.to.id,
      duration: journey.duration,
    }),
  })
    .then(() => {
      if (finished) end();
    })
    .catch(() => {
      if (!finished) onFailure?.();
    })
    .finally(() => clearTimeout(timeout));
  return () => {
    if (finished) return;
    finished = true;
    end();
    void request;
  };
}
export function useTravelFeed(engine, ready, paused) {
  useEffect(() => {
    if (!ready || paused) return;
    let alive = true,
      timer,
      controller,
      generation = 0;
    async function poll() {
      if (!alive || document.hidden) return;
      const zone = engine.current?.sector();
      if (!zone) return;
      const sequence = ++generation,
        current = new AbortController();
      controller = current;
      const timeout = setTimeout(() => current.abort(), 12000),
        sent = performance.now();
      try {
        const data = await planetApi(`/travels?sx=${zone.sx}&sz=${zone.sz}`, {
          signal: current.signal,
        });
        if (!alive || sequence !== generation) return;
        const received = performance.now(),
          latency = Math.min(1000, (received - sent) / 2);
        if (!Number.isFinite(data.serverNow) || !Array.isArray(data.items))
          return;
        const journeys = data.items
          .filter((r) => !mine.has(r.id))
          .slice(0, 128)
          .map((r) => remoteJourney(r, data.serverNow, received, latency))
          .filter(Boolean);
        engine.current?.setTravels(journeys);
      } catch {
        /* Existing comets expire naturally if the connection is lost. */
      } finally {
        clearTimeout(timeout);
        if (alive && sequence === generation && !document.hidden)
          timer = setTimeout(poll, 4000 + Math.random() * 400);
      }
    }
    const visibility = () => {
      generation++;
      clearTimeout(timer);
      controller?.abort();
      if (!document.hidden) poll();
    };
    document.addEventListener("visibilitychange", visibility);
    poll();
    return () => {
      alive = false;
      clearTimeout(timer);
      controller?.abort();
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [engine, ready, paused]);
}
