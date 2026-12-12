/* Copyright (c) JOSIDIA. Parchar source attribution. */
import { session } from "../spatial-wall/domain";
export { session };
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
    const e = new Error(data.error || "No pudimos completar la operacion.");
    e.status = response.status;
    throw e;
  }
  return data;
}
export const planetPath = (id) => "/" + encodeURIComponent(id);
export const loginUrl = (worldId) =>
  "/clients.html?next=planet&world=" +
  encodeURIComponent(
    worldId || new URLSearchParams(location.hash.slice(1)).get("world") || "0:0:0",
  );
