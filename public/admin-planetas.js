/* Copyright (c) JOSIDIA. Parchar source attribution. */
(() => {
  const form = document.querySelector("#planet-admin-form"),
    fields = document.querySelector("#planet-admin-fields"),
    from = document.querySelector("#planet-admin-from"),
    to = document.querySelector("#planet-admin-to"),
    preview = document.querySelector("#planet-admin-preview"),
    confirm = document.querySelector("#planet-admin-confirm"),
    status = document.querySelector("#planet-admin-status"),
    result = document.querySelector("#planet-admin-result");
  let session = {},
    checked = null,
    busy = false;
  try {
    session = JSON.parse(localStorage.getItem("parchar_staff_session") || "{}");
  } catch {}
  const params = new URLSearchParams(location.search);
  from.value = (params.get("from") || "").slice(0, 28);
  to.value = (params.get("to") || "").slice(0, 28);
  function message(text, error = false) {
    status.textContent = text;
    status.dataset.error = String(error);
  }
  function working(value) {
    busy = value;
    fields.disabled = value;
    confirm.disabled = value;
  }
  async function api(path, options = {}) {
    const response = await fetch(path, {
      ...options,
      cache: "no-store",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session.token}`,
      },
    });
    const data = await response.json();
    if (!response.ok)
      throw new Error(data.error || "No se pudo completar la operacion.");
    return data;
  }
  function reset() {
    checked = null;
    preview.hidden = true;
    result.hidden = true;
  }
  form.addEventListener("input", reset);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (busy) return;
    reset();
    working(true);
    message("Comprobando propietario y destino...");
    try {
      const data = await api(
        `/api/admin/planets/${encodeURIComponent(from.value.trim())}?destination=${encodeURIComponent(to.value.trim())}`,
      );
      if (data.to.claimed)
        throw new Error(
          `${data.to.name} ya pertenece a ${data.to.ownerAlias}. No se aplicaron cambios.`,
        );
      checked = data;
      document.querySelector("#planet-admin-title").textContent =
        `${data.from.name} a ${data.to.name}`;
      const summary = document.querySelector("#planet-admin-summary");
      summary.replaceChildren();
      for (const [label, value] of [
        ["Propietario", data.from.ownerAlias],
        ["Origen", data.from.planetId],
        ["Destino", data.to.planetId],
        ["Publicaciones y comentarios", data.from.posts],
        ["Siembras y construcciones", data.from.objects],
      ]) {
        const dt = document.createElement("dt"),
          dd = document.createElement("dd");
        dt.textContent = label;
        dd.textContent = value;
        summary.append(dt, dd);
      }
      confirm.textContent = `Trasladar a ${data.to.name}`;
      preview.hidden = false;
      message(
        "Destino disponible. Comprueba el propietario antes de confirmar.",
      );
    } catch (e) {
      message(e.message, true);
    } finally {
      working(false);
    }
  });
  confirm.addEventListener("click", async () => {
    if (busy || !checked) return;
    const data = checked;
    working(true);
    message("Trasladando planeta...");
    try {
      await api(
        `/api/admin/planets/${encodeURIComponent(data.from.planetId)}/relocate`,
        {
          method: "POST",
          body: JSON.stringify({
            toPlanetId: data.to.planetId,
            expectedOwnerId: data.from.ownerId,
            expectedAlias: data.from.ownerAlias,
            confirmed: true,
          }),
        },
      );
      const saved = await api(
        `/api/admin/planets/${encodeURIComponent(data.to.planetId)}?destination=${encodeURIComponent(data.from.planetId)}`,
      );
      if (
        saved.from.ownerId !== data.from.ownerId ||
        saved.from.posts !== data.from.posts ||
        saved.from.objects !== data.from.objects ||
        saved.to.claimed
      )
        throw new Error(
          "El servicio respondio al traslado, pero hay que comprobar su resultado antes de repetirlo.",
        );
      preview.hidden = true;
      checked = null;
      result.href =
        "/creative.html#world=" + encodeURIComponent(data.to.planetId);
      result.hidden = false;
      message(
        `Traslado completado. ${data.to.name} pertenece a ${saved.from.ownerAlias}.\nPublicaciones y comentarios: ${saved.from.posts}. Siembras y construcciones: ${saved.from.objects}.`,
      );
    } catch (e) {
      reset();
      message(e.message, true);
    } finally {
      working(false);
    }
  });
  (async () => {
    try {
      if (!session.token)
        throw new Error("Inicia sesion en Admin para gestionar planetas.");
      const auth = await api("/api/staff/me");
      if (auth.staff?.role !== "admin")
        throw new Error("Solo un administrador puede trasladar planetas.");
      form.hidden = false;
      message("Acceso de administrador verificado.");
    } catch (e) {
      message(e.message, true);
      document.querySelector("#planet-admin-login").hidden = false;
    }
  })();
})();
