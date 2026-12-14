/* Copyright (c) JOSIDIA. Parchar source attribution. */
import React, { useEffect, useState } from "react";
import {
  ArrowLeft,
  Check,
  X,
  ThumbsUp,
  Heart,
  Smile,
  Sprout,
  Droplets,
  Leaf,
  Trash2,
  MessageCircle,
  Send,
  Flag,
  Globe2,
  RefreshCw,
  MapPin,
  ArrowRightLeft,
  ImagePlus,
} from "lucide-react";
import Modal from "../spatial-wall/Modal";
import {
  planetApi,
  planetPath,
  session,
  loginUrl,
  registerUrl,
} from "./community-api";
import catalog from "../../lib/planet-works";
import PrivateChat from "./PrivateChat";
import { useGuide, GuideTour, GuideReplay } from "./Guide";
import useClientSession from "./use-client-session";
const REACTIONS = [
  ["like", "Me gusta", ThumbsUp],
  ["love", "Me encanta", Heart],
  ["wow", "Me sorprende", Smile],
  ["care", "Me inspira", Sprout],
];
const TASKS = [
  ["water", "Regar", Droplets, 1, 0],
  ["plant", "Sembrar arbol", Sprout, 1, 1],
  ["cultivate", "Cultivar", Leaf, 0, 1],
  ["clean", "Limpiar", Trash2, 0, 0],
];
const TASK_NAMES = {
  ...Object.fromEntries(TASKS.map((t) => [t[0], t[1]])),
  ...Object.fromEntries(
    Object.entries(catalog.WORKS).map(([k, s]) => ["work_" + k, s.label]),
  ),
};
export default function SocialPanel({
  world,
  snapshot,
  onClose,
  onChanged,
  getPosition,
  onLocate,
  onNavigate,
  initialPostId,
  onCare,
  onFocusPost,
  onAvatarChat,
  onBubbleMessage,
  initialDialogue,
}) {
  const guide = useGuide();
  const authSession = useClientSession();
  const [data, setData] = useState(snapshot),
    [dashboard, setDashboard] = useState(null),
    [tab, setTab] = useState(initialDialogue ? "dialogue" : "posts"),
    [postId, setPostId] = useState(initialPostId || null),
    [comments, setComments] = useState([]),
    [commentNext, setCommentNext] = useState(null),
    [writing, setWriting] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [confirmMove, setConfirmMove] = useState(false),
    [alias, setAlias] = useState(
      authSession.client?.fullName?.split(" ")[0]?.slice(0, 24) || "",
    ),
    [needLogin, setNeedLogin] = useState(!authSession.token);
  const [moderationChecks, setModerationChecks] = useState(0);
  const [moderationWake, setModerationWake] = useState(0);
  const path = planetPath(world.id),
    post = data?.items?.find((p) => p.id === postId),
    owner = data?.capabilities?.owner;
  async function refresh() {
    const next = await planetApi(path);
    if (next.planetId !== world.id)
      throw new Error("El servicio del planeta aun no esta disponible.");
    setData(next);
    onChanged(next);
    const requestToken = session().token;
    if (requestToken) {
      const dash = await planetApi("/me");
      if (session().token === requestToken) setDashboard(dash);
    } else setDashboard(null);
    return next;
  }
  useEffect(() => {
    let alive = true;
    setNeedLogin(!authSession.token);
    setAlias(
      authSession.client?.fullName?.split(" ")[0]?.slice(0, 24) || "",
    );
    if (!authSession.token) setDashboard(null);
    refresh().catch((e) => {
      if (alive) {
        setError(e.message);
        if (e.status === 401) setNeedLogin(true);
      }
    });
    return () => {
      alive = false;
    };
  }, [world.id, authSession.token, authSession.client?.id]);
  async function run(action, success) {
    if (busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await action();
      await refresh();
      if (postId) {
        try {
          const detail = await planetApi(`${path}/posts/${postId}`);
          setData((d) => ({
            ...d,
            items: [...d.items.filter((p) => p.id !== postId), detail],
          }));
          await loadComments(postId);
        } catch (e) {
          if (e.status === 404) setPostId(null);
          else throw e;
        }
      }
      if (success)
        setMessage(typeof success === "function" ? success(result) : success);
      return result;
    } catch (e) {
      setError(e.message);
      if (e.status === 401) setNeedLogin(true);
    } finally {
      setBusy(false);
    }
  }
  async function loadComments(id, more = false) {
    try {
      const value = await planetApi(
        `${path}/posts/${id}/comments${more && commentNext ? "?before=" + encodeURIComponent(commentNext) : ""}`,
      );
      setComments(value.items);
      setCommentNext(value.next);
    } catch (e) {
      setError(e.message);
    }
  }
  async function olderPosts() {
    if (busy || !data.next) return;
    setBusy(true);
    try {
      const next = await planetApi(
        path + "?before=" + encodeURIComponent(data.next),
      );
      setData(next);
      onChanged(next);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function moreRequests() {
    if (busy || dashboard?.requestsNextPage == null) return;
    setBusy(true);
    try {
      const page = await planetApi(
        `${planetPath(dashboard.planetId)}/access?page=${dashboard.requestsNextPage}`,
      );
      setDashboard((d) => ({
        ...d,
        requests: page.items,
        requestsNextPage: page.nextPage,
      }));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (postId) loadComments(postId);
  }, [postId]);
  const automaticPending = [...(data?.items || []), ...comments].some(
    (p) => p.mine && p.status === "pendiente" && p.moderation === "automatic",
  );
  useEffect(() => {
    if (
      !automaticPending ||
      busy ||
      needLogin ||
      tab !== "posts" ||
      moderationChecks >= 8
    )
      return;
    let alive = true;
    const controller = new AbortController();
    const timer = setTimeout(
      async () => {
        if (document.hidden) return;
        try {
          const next = await planetApi(path, { signal: controller.signal });
          if (!alive) return;
          setData(next);
          onChanged(next);
          if (postId) {
            const detail = await planetApi(`${path}/posts/${postId}/comments`, {
              signal: controller.signal,
            });
            if (alive) {
              setComments(detail.items);
              setCommentNext(detail.next);
            }
          }
        } catch {
          /* The existing refresh button remains available after a connection failure. */
        } finally {
          if (alive) setModerationChecks((value) => value + 1);
        }
      },
      Math.min(15000, 2000 * 2 ** moderationChecks),
    );
    const visible = () => {
      if (!document.hidden && alive) {
        setModerationChecks(0);
        setModerationWake((value) => value + 1);
      }
    };
    document.addEventListener("visibilitychange", visible);
    return () => {
      alive = false;
      clearTimeout(timer);
      controller.abort();
      document.removeEventListener("visibilitychange", visible);
    };
  }, [
    automaticPending,
    busy,
    needLogin,
    tab,
    moderationChecks,
    moderationWake,
    path,
    postId,
  ]);
  const send = (route, body) =>
    planetApi(route, { method: "POST", body: JSON.stringify(body) });
  const publicName = (
    <label>
      Nombre publico
      <input
        value={alias}
        onChange={(e) => setAlias(e.target.value)}
        required
        maxLength={24}
        autoComplete="nickname"
      />
    </label>
  );
  function interactions(p, allowComments = true) {
    return (
      <div className="pl-social-reactions">
        {REACTIONS.map(([id, label, Icon]) => (
          <button
            type="button"
            key={id}
            title={label}
            aria-label={`${label}, ${p.reactions[id] || 0}`}
            aria-pressed={p.myReaction === id}
            disabled={busy || needLogin || p.status !== "activo"}
            onClick={() =>
              run(() =>
                send(`${path}/posts/${p.id}/reaction`, {
                  reaction: p.myReaction === id ? null : id,
                }),
              )
            }
          >
            <Icon size={19} />
            <span>{p.reactions[id] || 0}</span>
          </button>
        ))}
        {allowComments && (
          <button
            type="button"
            aria-label={`Comentarios, ${p.comments}`}
            title="Comentarios"
            onClick={() => {
              setPostId(p.id);
              loadComments(p.id);
            }}
          >
            <MessageCircle size={19} />
            {p.comments}
          </button>
        )}
      </div>
    );
  }
  function postBody(p, detail = false) {
    const postTypeLabel =
      p.kind === "story"
        ? "Estado · 24 h"
        : p.kind === "thought"
          ? "Pensamiento"
          : "Publicacion";
    return (
      <article key={p.id} className={`pl-social-post pl-social-post-${p.kind || "post"}`}>
        <header>
          <strong>{p.alias}</strong>
          <span className="pl-post-heading-meta">
            <span className="pl-post-kind">{postTypeLabel}</span>
            <time dateTime={p.createdAt}>
              {p.kind === "story" && p.timeRemainingMs > 0
                ? ` ${Math.max(1, Math.ceil(p.timeRemainingMs / 3600000))} h`
                : new Date(p.createdAt).toLocaleDateString("es-CO")}
            </time>
          </span>
        </header>
        {p.kind !== "thought" && <h3>{p.title}</h3>}
        {p.mediaUrl && (
          <img className="pl-post-image" src={p.mediaUrl} alt={`Imagen compartida por ${p.alias}`} loading="lazy" />
        )}
        <p>{p.text}</p>
        {p.status === "activo" && onFocusPost && (
          <button className="pl-text-command" onClick={() => onFocusPost(p)}>
            <MapPin size={17} />
            Ver en el planeta
          </button>
        )}
        {p.status === "pendiente" ? (
          <span className="pl-post-state">
            {p.moderation === "automatic"
              ? "Comprobando contenido"
              : "Pendiente de comprobacion"}
          </span>
        ) : (
          interactions(p)
        )}
        {!detail && p.status === "activo" && (
          <button className="pl-text-command" onClick={() => setPostId(p.id)}>
            Abrir conversacion
          </button>
        )}
        {(p.mine || owner) && (
          <button
            className="pl-text-command"
            disabled={busy}
            onClick={() =>
              run(
                () => send(`${path}/posts/${p.id}/delete`, {}),
                "Publicacion retirada.",
              ).then(() => setPostId(null))
            }
          >
            <Trash2 size={16} />
            Retirar
          </button>
        )}
        {p.status === "activo" && (
          <button
            className="pl-text-command"
            disabled={busy || needLogin}
            onClick={() =>
              run(
                () => send(`${path}/posts/${p.id}/report`, { reason: "Otro" }),
                "Reporte enviado a moderacion.",
              )
            }
          >
            <Flag size={16} />
            Reportar
          </button>
        )}
      </article>
    );
  }
  return (
    <div className="pl-social-dialog-host">
      <Modal title={`Muro · ${world.name}`} onClose={onClose} wide>
        <div
          className="pl-social-tabs"
          role="tablist"
          aria-label="Secciones del planeta"
        >
          {[
            ["posts", "Muro"],
            ["care", "Cuidado"],
            ["access", "Permisos"],
            ["favors", "Favores"],
            ["dialogue", "Conversar"],
          ].map(([id, label]) => (
            <button
              key={id}
              role="tab"
              data-guide={`social-${id === "access" ? "permissions" : id}`}
              aria-selected={tab === id}
              onClick={() => {
                guide?.complete(
                  `social.${id === "access" ? "permissions" : id}`,
                );
                setTab(id);
                setPostId(null);
                setWriting(false);
              }}
            >
              {label}
              {id === "access" &&
              owner &&
              dashboard?.requests.some((r) => r.status === "pending") ? (
                <span className="pl-notification">
                  {
                    dashboard.requests.filter((r) => r.status === "pending")
                      .length
                  }
                </span>
              ) : null}
              {id === "favors" && dashboard?.favors.length ? (
                <span className="pl-notification">
                  {dashboard.favors.length}
                </span>
              ) : null}
            </button>
          ))}
        </div>
        <div className="pl-social-status">
          <span>
            {!data
              ? "Consultando planeta"
              : data.claimed
                ? `De ${data.ownerAlias}`
                : "Sin propietario"}
          </span>
          <GuideReplay scope="social" compact />
          <button
            className="pl-small-icon"
            aria-label="Actualizar planeta"
            title="Actualizar"
            disabled={busy}
            onClick={() => run(async () => {})}
          >
            <RefreshCw size={18} />
          </button>
        </div>
        <GuideTour
          scope="social"
          inline
          ready={!!data}
          blocked={busy || writing || !!postId || tab === "dialogue"}
          context={{
            needsAccount: needLogin,
            canClaim: !!data && !data.claimed && !data.myPlanetId,
            claimed: !!data?.claimed,
            owner,
          }}
        />
        {error && (
          <p role="alert" className="pl-social-error">
            {error}
          </p>
        )}
        {message && (
          <p role="status" className="pl-social-message">
            {message}
          </p>
        )}
        {needLogin && (
          <div className="pl-social-auth-actions">
            <p>
              Para elegir este planeta, crea una cuenta gratuita de usuario. No
              necesitas registrar un negocio.
            </p>
            <a
              className="pl-social-primary"
              data-guide="social-account"
              href={registerUrl(world.id)}
            >
              Crear cuenta gratis
            </a>
            <a className="pl-social-auth-login" href={loginUrl(world.id)}>
              Ya tengo cuenta: iniciar sesion
            </a>
          </div>
        )}
        {!data ? (
          <p>Cargando planeta...</p>
        ) : (
          <>
            {!data.claimed && (
              <section
                className="pl-claim"
                data-guide={needLogin ? undefined : "social-account"}
              >
                <h3>Este planeta esta disponible</h3>
                {!needLogin && !data.myPlanetId ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      run(
                        () => send(path + "/claim", { alias }),
                        "Tu planeta ya esta guardado en tu cuenta.",
                      );
                    }}
                  >
                    {publicName}
                    <button
                      className="pl-social-primary"
                      disabled={busy}
                      type="submit"
                    >
                      <Globe2 size={18} />
                      Elegir este planeta gratis
                    </button>
                    <small>1 planeta por cuenta</small>
                  </form>
                ) : data.myPlanetId && !needLogin ? (
                  <>
                    <button
                      className="pl-social-primary"
                      disabled={busy}
                      onClick={() => onNavigate(data.myPlanetId)}
                    >
                      Ir a mi planeta
                    </button>
                    {confirmMove ? (
                      <section aria-label="Confirmar cambio de planeta">
                        <h3>Trasladarte a {world.name}</h3>
                        <p>
                          Conservaras tus publicaciones, reacciones,
                          conversaciones, permisos, construcciones, siembras e
                          inventario. El terreno sera el de este planeta y tu
                          planeta anterior quedara libre. Seguiras teniendo un
                          solo planeta.
                        </p>
                        <button
                          className="pl-social-primary"
                          disabled={busy}
                          onClick={() =>
                            run(
                              () =>
                                send(path + "/relocate", {
                                  fromPlanetId: data.myPlanetId,
                                  confirmed: true,
                                }),
                              `Tu planeta ahora es ${world.name}. Tus publicaciones y avances se conservaron.`,
                            ).then((result) => {
                              if (result?.ok) setConfirmMove(false);
                            })
                          }
                        >
                          <ArrowRightLeft size={18} />
                          Confirmar traslado a {world.name}
                        </button>
                        <button
                          className="pl-text-command"
                          disabled={busy}
                          onClick={() => setConfirmMove(false)}
                        >
                          Cancelar
                        </button>
                      </section>
                    ) : (
                      <button
                        className="pl-text-command"
                        disabled={busy}
                        onClick={() => setConfirmMove(true)}
                      >
                        <ArrowRightLeft size={18} />
                        Cambiar mi planeta por este
                      </button>
                    )}
                  </>
                ) : null}
              </section>
            )}
            {tab === "posts" && (
              <div role="tabpanel" aria-label="Muro del planeta">
                {post ? (
                  <>
                    <button
                      className="pl-text-command"
                      onClick={() => setPostId(null)}
                    >
                      <ArrowLeft size={17} />
                      Publicaciones
                    </button>
                    {postBody(post, true)}
                    <section className="pl-comments">
                      <h3>Comentarios</h3>
                      {comments.map((c) => (
                        <article key={c.id} className="pl-social-comment">
                          <strong>{c.alias}</strong>
                          <p>{c.text}</p>
                          {c.status === "pendiente" ? (
                            <small>
                              {c.moderation === "automatic"
                                ? "Comprobando contenido"
                                : "Pendiente de comprobacion"}
                            </small>
                          ) : (
                            interactions(c, false)
                          )}
                        </article>
                      ))}
                      {commentNext && (
                        <button
                          className="pl-text-command"
                          disabled={busy}
                          onClick={() => loadComments(post.id, true)}
                        >
                          Comentarios anteriores
                        </button>
                      )}
                      {!needLogin && post.status === "activo" && (
                        <MessageForm
                          comment
                          publicName={publicName}
                          busy={busy}
                          onSubmit={async (body) => {
                            const r = await run(
                              () =>
                                send(`${path}/posts/${post.id}/comments`, {
                                  ...body,
                                  alias,
                                  normal: getPosition(),
                                }),
                              (value) =>
                                value.moderation === "automatic"
                                  ? "Comentario recibido. Se publicara al superar los filtros automaticos."
                                  : "Este comentario necesita una comprobacion adicional.",
                            );
                            if (r) {
                              setModerationChecks(0);
                              await loadComments(post.id);
                            }
                            return !!r;
                          }}
                        />
                      )}
                    </section>
                  </>
                ) : (
                  <>
                    {data.capabilities.publish && !needLogin && (
                      <button
                        className="pl-social-primary"
                        onClick={() => setWriting((v) => !v)}
                      >
                        <Send size={18} />
                        {writing ? "Cerrar editor" : "Nueva publicacion"}
                      </button>
                    )}
                    {writing && (
                      <>
                        <button className="pl-text-command" onClick={onLocate}>
                          <MapPin size={17} />
                          Ubicar con el avatar
                        </button>
                        <MessageForm
                          publicName={publicName}
                          busy={busy}
                          maxThoughtLength={180}
                          onSubmit={async (body) => {
                            const r = await run(
                              async () => {
                                let mediaId;
                                if (body.file) {
                                  const form = new FormData();
                                  form.append("file", body.file);
                                  mediaId = (await planetApi(path + "/media", {
                                    method: "POST",
                                    body: form,
                                  })).id;
                                }
                                const { file, ...fields } = body;
                                return send(path + "/posts", {
                                  ...fields,
                                  ...(mediaId ? { mediaId } : {}),
                                  alias,
                                  normal: getPosition(),
                                });
                              },
                              (value) =>
                                value.moderation === "automatic"
                                  ? "Recibido. Se mostrara cuando termine la comprobacion automatica."
                                  : "Este mensaje necesita una comprobacion adicional.",
                            );
                            if (r) {
                              setModerationChecks(0);
                              setWriting(false);
                            }
                            return !!r;
                          }}
                        />
                      </>
                    )}
                    {!data.items.length && (
                      <p>Aun no hay publicaciones en este planeta.</p>
                    )}
                    {data.items.map((p) => postBody(p))}
                    {data.next && (
                      <button
                        className="pl-social-primary"
                        disabled={busy}
                        onClick={olderPosts}
                      >
                        Publicaciones anteriores
                      </button>
                    )}
                  </>
                )}
              </div>
            )}
            {tab === "care" && (
              <div role="tabpanel" aria-label="Cuidado del planeta">
                <h3>Vitalidad: {data.health}%</h3>
                <meter
                  min="0"
                  max="100"
                  value={data.health}
                  aria-label="Vitalidad del planeta"
                />
                {dashboard && <Inventory inventory={dashboard.inventory} />}
                <div className="pl-care-actions">
                  {TASKS.map(([kind, label, Icon, water, seeds]) => (
                    <button
                      key={kind}
                      disabled={
                        busy ||
                        needLogin ||
                        !data.capabilities.care ||
                        !dashboard?.planetId ||
                        dashboard.inventory.water < water ||
                        dashboard.inventory.seeds < seeds
                      }
                      onClick={() => (onCare ? onCare(kind) : onLocate())}
                    >
                      <Icon size={24} />
                      <strong>{label}</strong>
                      <small>
                        {water} agua · {seeds} semillas
                      </small>
                    </button>
                  ))}
                </div>
                {!data.capabilities.care && data.claimed && (
                  <p>
                    Se requiere autorizacion del propietario para realizar
                    labores.
                  </p>
                )}
              </div>
            )}
            {tab === "dialogue" && !needLogin && (
              <PrivateChat
                initialThread={initialDialogue?.threadId}
                initialDraft={initialDialogue?.draft}
                initialConsent={initialDialogue?.consent}
                initialRetry={initialDialogue?.retry}
                onAvatarChat={onAvatarChat}
                onBubbleMessage={onBubbleMessage}
                world={world}
                canTalk={
                  !!data.capabilities.owner ||
                  data.capabilities.request === "approved"
                }
              />
            )}
            {tab === "access" && (
              <div role="tabpanel" aria-label="Permisos del planeta">
                {owner ? (
                  <>
                    <h3>Visitantes</h3>
                    {!dashboard?.requests.length && (
                      <p>No hay solicitudes ni visitantes autorizados.</p>
                    )}
                    {dashboard?.requests.map((r) => (
                      <AccessDecision
                        key={r.id}
                        request={r}
                        busy={busy}
                        onDecision={(body) =>
                          run(
                            () => send(`${path}/access/${r.id}`, body),
                            "Permisos actualizados.",
                          )
                        }
                      />
                    ))}
                    {dashboard?.requestsNextPage != null && (
                      <button
                        className="pl-text-command"
                        disabled={busy}
                        onClick={moreRequests}
                      >
                        Mas visitantes
                      </button>
                    )}
                  </>
                ) : data.claimed && !needLogin ? (
                  <>
                    <p>
                      {data.capabilities.request === "approved"
                        ? "Acceso autorizado"
                        : data.capabilities.request === "pending"
                          ? "Solicitud pendiente de respuesta"
                          : "El propietario decide quienes pueden publicar, cuidar y construir."}
                    </p>
                    {!["pending", "approved"].includes(
                      data.capabilities.request,
                    ) && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          run(
                            () => send(path + "/access", { alias }),
                            "Solicitud enviada al propietario.",
                          );
                        }}
                      >
                        {publicName}
                        <button
                          type="submit"
                          className="pl-social-primary"
                          disabled={busy}
                        >
                          Solicitar autorizacion
                        </button>
                      </form>
                    )}
                  </>
                ) : (
                  <p>
                    Los permisos se habilitan cuando el planeta tiene
                    propietario.
                  </p>
                )}
              </div>
            )}
            {tab === "favors" && (
              <div role="tabpanel" aria-label="Red de favores">
                {dashboard ? (
                  <>
                    <Inventory inventory={dashboard.inventory} />
                    <h3>Mis cadenas de ayuda</h3>
                    {!dashboard.chains.length && (
                      <p>Todavia no tienes cadenas de ayuda.</p>
                    )}
                    {dashboard.chains.map((c) => (
                      <div className="pl-chain" key={c.id}>
                        <span>
                          {c.status === "complete"
                            ? "Cadena completada"
                            : "Cadena en curso"}
                        </span>
                        <progress
                          max="3"
                          value={c.progress}
                          aria-label="Ayudas confirmadas"
                        />
                        <strong>{c.progress} de 3</strong>
                        {c.status === "complete" && (
                          <small>+3 agua · +2 semillas · +1 material</small>
                        )}
                      </div>
                    ))}
                    <p className="pl-favor-rule">
                      Cada cadena se completa con ayudas confirmadas a tres
                      usuarios distintos. No necesitas haber recibido ayuda. Por
                      cada grupo de tres recibes 3 de agua, 2 semillas y 1
                      material. La recompensa es virtual y se entrega una sola
                      vez por grupo.
                    </p>
                    {owner && (
                      <>
                        <h3>Ayudas por confirmar</h3>
                        {!dashboard.favors.length && (
                          <p>No hay ayudas pendientes.</p>
                        )}
                        {dashboard.favors.map((f) => (
                          <div key={f.id} className="pl-access-row">
                            <strong>
                              {f.alias}: {TASK_NAMES[f.kind]}
                            </strong>
                            <div>
                              <button
                                className="pl-social-primary"
                                disabled={busy}
                                onClick={() =>
                                  run(
                                    () =>
                                      send(`${path}/favors/${f.id}`, {
                                        action: "confirm",
                                      }),
                                    "Ayuda confirmada.",
                                  )
                                }
                              >
                                <Check size={17} />
                                Confirmar
                              </button>
                              <button
                                className="pl-text-command"
                                disabled={busy}
                                onClick={() =>
                                  run(
                                    () =>
                                      send(`${path}/favors/${f.id}`, {
                                        action: "reject",
                                      }),
                                    "Ayuda rechazada.",
                                  )
                                }
                              >
                                <X size={17} />
                                Rechazar
                              </button>
                            </div>
                          </div>
                        ))}
                      </>
                    )}
                  </>
                ) : (
                  <p>Inicia sesion para consultar tus favores e insumos.</p>
                )}
              </div>
            )}
          </>
        )}
      </Modal>
    </div>
  );
}
function Inventory({ inventory }) {
  return (
    <dl className="pl-inventory">
      <div>
        <dt>
          <Droplets size={18} />
          Agua
        </dt>
        <dd>{inventory.water}</dd>
      </div>
      <div>
        <dt>
          <Sprout size={18} />
          Semillas
        </dt>
        <dd>{inventory.seeds}</dd>
      </div>
      <div>
        <dt>
          <Globe2 size={18} />
          Materiales
        </dt>
        <dd>{inventory.materials}</dd>
      </div>
    </dl>
  );
}
function AccessDecision({ request: r, busy, onDecision }) {
  const [publish, setPublish] = useState(!!Number(r.can_publish)),
    [care, setCare] = useState(!!Number(r.can_care)),
    [build, setBuild] = useState(!!Number(r.can_build));
  return (
    <div className="pl-access-row">
      <strong>{r.alias}</strong>
      <span>
        {r.status === "approved" ? "Autorizado" : "Solicitud pendiente"}
      </span>
      <label>
        <input
          type="checkbox"
          checked={publish}
          onChange={(e) => setPublish(e.target.checked)}
        />
        Publicar
      </label>
      <label>
        <input
          type="checkbox"
          checked={care}
          onChange={(e) => setCare(e.target.checked)}
        />
        Cuidar
      </label>
      <label>
        <input
          type="checkbox"
          checked={build}
          onChange={(e) => setBuild(e.target.checked)}
        />
        Construir regalos
      </label>
      <div>
        <button
          className="pl-social-primary"
          disabled={busy || (!publish && !care && !build)}
          onClick={() =>
            onDecision({ action: "approve", publish, care, build })
          }
        >
          <Check size={17} />
          {r.status === "approved" ? "Guardar" : "Autorizar"}
        </button>
        <button
          className="pl-text-command"
          disabled={busy}
          onClick={() =>
            onDecision({ action: r.status === "approved" ? "revoke" : "deny" })
          }
        >
          <X size={17} />
          {r.status === "approved" ? "Revocar" : "Rechazar"}
        </button>
      </div>
    </div>
  );
}
function MessageForm({ comment = false, publicName, busy, onSubmit, maxThoughtLength = 180 }) {
  const consentKey = session().client?.id
    ? `parchar_moderation_consent_v2_${session().client.id}`
    : null;
  const [title, setTitle] = useState(""),
    [text, setText] = useState(""),
    [file, setFile] = useState(null),
    [preview, setPreview] = useState(""),
    [kind, setKind] = useState("post"),
    [consent, setConsent] = useState(() => {
      try {
        return !!consentKey && localStorage.getItem(consentKey) === "yes";
      } catch {
        return false;
      }
    });
  useEffect(() => {
    try {
      setConsent(!!consentKey && localStorage.getItem(consentKey) === "yes");
    } catch {
      setConsent(false);
    }
  }, [consentKey]);
  useEffect(() => {
    if (!file) {
      setPreview("");
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return (
    <form
      className="pl-message-form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await onSubmit({ title, text, kind, moderationConsent: consent, ...(!comment && file ? { file } : {}) })) {
          setText("");
          setTitle("");
          setFile(null);
        }
      }}
    >
      {publicName}
      {!comment && (
        <fieldset className="pl-post-kind-picker" aria-label="Tipo de publicacion">
          {[
            ["post", "Publicacion"],
            ["story", "Estado · 24 h"],
            ["thought", "Pensamiento"],
          ].map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={kind === value}
              onClick={() => setKind(value)}
            >
              {label}
            </button>
          ))}
        </fieldset>
      )}
      {!comment && kind !== "thought" && (
        <label>
          {kind === "story" ? "Titulo del estado (opcional)" : "Titulo"}
          <input
            required={kind === "post"}
            maxLength={100}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
      )}
      {preview && <img className="pl-post-image pl-post-image-preview" src={preview} alt="Vista previa de la imagen" />}
      <label>
        {comment ? "Comentario" : kind === "thought" ? "Pensamiento breve" : kind === "story" ? "Estado" : "Texto"}
        <textarea
          required
          maxLength={!comment && kind === "thought" ? maxThoughtLength : 1200}
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={4}
        />
      </label>
      {!comment && kind === "thought" && (
        <small className="pl-thought-count">{text.length}/{maxThoughtLength}</small>
      )}
      {!comment && (
        <label className="pl-image-upload">
          <ImagePlus size={18} />
          {file ? file.name : "Agregar una foto"}
          <input
            key={file?.name || "empty"}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => setFile(e.target.files?.[0] || null)}
            aria-label="Agregar una foto JPG, PNG o WebP"
          />
          <small>JPG, PNG o WebP · maximo 6 MB</small>
        </label>
      )}
      <label className="pl-consent">
        <input
          type="checkbox"
          required
          checked={consent}
          onChange={(e) => {
            const allowed = e.target.checked;
            setConsent(allowed);
            try {
              if (consentKey) {
                if (allowed) localStorage.setItem(consentKey, "yes");
                else localStorage.removeItem(consentKey);
              }
            } catch {}
          }}
        />
        Autorizo enviar el texto, mi nombre publico y la imagen adjunta (si la hay) a OpenAI para moderacion
        automatica. Se recuerda en este dispositivo y puedo desactivarlo aqui.
      </label>
      <button className="pl-social-primary" disabled={busy} type="submit">
        <Send size={18} />
        {comment ? "Enviar comentario" : "Publicar mensaje"}
      </button>
    </form>
  );
}
