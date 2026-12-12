/* Copyright (c) JOSIDIA. Parchar source attribution. */
import rules from "../../lib/spatial-rules.js";
export const { TOPICS, CITIES, LIFETIMES } = rules;
export const BOARD = { width: 3040, height: 3700 };
export const editionPeriod = () =>
  Number(
    new Intl.DateTimeFormat("en", {
      timeZone: "America/Bogota",
      hour: "2-digit",
      hourCycle: "h23",
    }).format(new Date()),
  ) >= 18 ||
  Number(
    new Intl.DateTimeFormat("en", {
      timeZone: "America/Bogota",
      hour: "2-digit",
      hourCycle: "h23",
    }).format(new Date()),
  ) < 6
    ? "night"
    : "morning";
export function readLocal(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}
export function saveLocal(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}
export function session() {
  const saved = readLocal("parchar_client_session", {});
  return typeof saved?.token === "string" ? saved : {};
}
export async function api(path, options = {}) {
  const token = session().token,
    response = await fetch(`/api/creative${path}`, {
      ...options,
      cache: "no-store",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });
  const data = await response.json();
  if (!response.ok) {
    const error = new Error(data.error || "No se pudo completar la operación.");
    error.status = response.status;
    throw error;
  }
  return data;
}
export function islandOrigin(index) {
  return { x: 80 + (index % 2) * 1500, y: 70 + Math.floor(index / 2) * 1800 };
}
export function nodePresentation(post) {
  if (post.strokes?.length) return "drawing";
  const hash = Array.from(String(post.id)).reduce(
    (n, c) => n + c.codePointAt(0),
    0,
  );
  return ["quote", "poster", "note"][hash % 3];
}
const SLOTS = [
  [0, 110, 310, 280],
  [400, 180, 340, 260],
  [810, 115, 310, 300],
  [30, 470, 320, 300],
  [430, 530, 340, 280],
  [830, 490, 300, 260],
  [0, 850, 310, 300],
  [420, 910, 330, 270],
  [820, 830, 310, 300],
  [30, 1190, 310, 280],
  [430, 1270, 330, 260],
  [820, 1200, 310, 280],
];
export function layoutPosts(posts) {
  // Staggered slots reserve each publication's full bounds, including its growth.
  const counts = {};
  return posts.map((post) => {
    const topic = TOPICS.findIndex((t) => t.id === post.topic),
      index = Math.max(0, topic),
      slot = counts[index] || 0;
    counts[index] = slot + 1;
    const origin = islandOrigin(index),
      weight = Math.min(
        3,
        Math.max(0, Math.floor(Number(post.contributions || 0) / 3)),
      ),
      [x, y, width, height] = SLOTS[slot % SLOTS.length];
    return {
      ...post,
      x: origin.x + x,
      y: origin.y + y,
      width: width + weight * 6,
      height:
        Math.max(height, nodePresentation(post) === "poster" ? 280 : 0) +
        weight * 6,
      visual: nodePresentation(post),
    };
  });
}
export function filterPosts(posts, { city, reach, depth }, now = Date.now()) {
  return posts.filter(
    (p) =>
      (!p.expiresAt || Date.parse(p.expiresAt) > now) &&
      p.depth >= depth &&
      (!city ||
        reach === 100 ||
        p.city === city ||
        (reach === 50 &&
          CITIES.slice(0, 10).includes(p.city) &&
          CITIES.slice(0, 10).includes(city))),
  );
}
export function lifeLabel(post, now = Date.now()) {
  if (!post.expiresAt) return "Permanente";
  const ms =
    Date.parse(post.expiresAt) - Math.max(now, Date.parse(post.createdAt) || 0);
  if (ms <= 0) return "Finalizó";
  const minutes = Math.ceil(ms / 60000);
  return minutes < 60
    ? `Expira en ${minutes} min`
    : minutes < 1440
      ? `Expira en ${Math.ceil(minutes / 60)} h`
      : `Expira en ${Math.ceil(minutes / 1440)} días`;
}
export function nodeReducer(state, action) {
  if (action.type === "visit")
    return state.includes(action.id)
      ? state
      : [...state, action.id].slice(-1000);
  if (action.type === "restore")
    return Array.isArray(action.ids)
      ? action.ids.filter((id) => typeof id === "string").slice(-1000)
      : [];
  return state;
}
