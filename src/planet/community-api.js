/* Copyright (c) JOSIDIA. Parchar source attribution. */
import { session } from "../spatial-wall/domain";
export { session };
export const CLIENT_SESSION_EVENT = "parchar:client-session-change";
export function announceClientSessionChange() {
  window.dispatchEvent(new Event(CLIENT_SESSION_EVENT));
}
export async function planetApi(path, options = {}) {
  const token = session().token,
    multipart = typeof FormData !== "undefined" && options.body instanceof FormData,
    response = await fetch("/api/planets" + path, {
      ...options,
      cache: "no-store",
      headers: {
        ...(!multipart ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });
  let data;
  try {
    data = await response.json();
  } catch {
    data = {
      error: "El servicio del planeta no esta disponible en este momento.",
    };
  }
  if (!response.ok) {
    if (response.status === 401 && token) {
      try {
        const saved = JSON.parse(
          localStorage.getItem("parchar_client_session") || "{}",
        );
        if (saved.token === token) {
          localStorage.removeItem("parchar_client_session");
          announceClientSessionChange();
        }
      } catch {}
    }
    const e = new Error(data.error || "No pudimos completar la operacion.");
    e.status = response.status;
    throw e;
  }
  return data;
}
export const planetPath = (id) => "/" + encodeURIComponent(id);
const accountUrl = (worldId, view) => {
  const params = new URLSearchParams({
    next: "planet",
    world:
      worldId ||
      new URLSearchParams(location.hash.slice(1)).get("world") ||
      "0:0:0",
  });
  if (view) params.set("view", view);
  return "/clients.html?" + params.toString();
};
export const loginUrl = (worldId) => accountUrl(worldId);
export const registerUrl = (worldId) => accountUrl(worldId, "register");
