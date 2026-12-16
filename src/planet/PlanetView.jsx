/* Copyright (c) JOSIDIA. Parchar source attribution. */
import React, { useState, useEffect, useRef, lazy, Suspense } from "react";
import { graphicsErrorMessage, GraphicsContextLostError, GraphicsUnavailableError } from "./renderer";
import {
  ArrowLeft,
  Footprints,
  Globe2,
  Settings2,
  Plus,
  Minus,
  LocateFixed,
  RotateCcw,
  MapPin,
  Rocket,
  ChevronUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  MessageCircle,
  Backpack,
  Cat,
  Dog,
  X,
  Box,
  ScanFace,
  UserRound,
  PersonStanding,
} from "lucide-react";
import Modal from "../spatial-wall/Modal";
import { BIOMES } from "./worlds";
import SocialPanel from "./SocialPanel";
import { planetApi, planetPath, session } from "./community-api";
import { CARE_TASKS } from "./care-actions";
import BackpackPanel from "./BackpackPanel";
import catalog from "../../lib/planet-works";
import AvatarConversation from "./AvatarConversation";
import { useGuide, GuideTour, GuideReplay } from "./Guide";
import useClientSession from "./use-client-session";
const ShipPreview = lazy(() => import("./ShipPreview"));
const PLACES = {
  casa: "Una casa junto al sendero del jardín.",
  fuente: "Agua y piedra en un rincón del planeta.",
  jardin: "Flores, sombra y un lugar para detenerse.",
  mirador: "Un mirador al otro lado del pequeño mundo.",
};
const AVATAR_OPTIONS = ["man", "woman", "classic"];
function savedAvatarKind() {
  try {
    const saved = localStorage.getItem("parchar-planet-avatar");
    return AVATAR_OPTIONS.includes(saved) ? saved : "man";
  } catch {
    return "man";
  }
}
export default function PlanetView({ world, landed = false, onExit, onNavigate }) {
  const guide = useGuide();
  const authSession = useClientSession();
  const host = useRef(null),
    engine = useRef(null),
    stick = useRef(null),
    [ready, setReady] = useState(false),
    [graphicsAttempt, setGraphicsAttempt] = useState(0),
    [graphicsFallback, setGraphicsFallback] = useState(false),
    [error, setError] = useState(""),
    [mode, setMode] = useState(landed ? "walk" : "orbit"),
    [frontView, setFrontView] = useState(false),
    [settings, setSettings] = useState(false),
    [palette, setPalette] = useState(BIOMES[world.biome].palette),
    [quality, setQuality] = useState("auto"),
    [near, setNear] = useState(null),
    [place, setPlace] = useState(null),
    [community, setCommunity] = useState(null),
    [social, setSocial] = useState(false),
    [socialPost, setSocialPost] = useState(null);
  const [bag, setBag] = useState(false),
    [inventory, setInventory] = useState(null),
    [task, setTask] = useState(null),
    [taskMessage, setTaskMessage] = useState(""),
    [locatedPost, setLocatedPost] = useState(null);
  const [pet, setPet] = useState("dog"),
    [petSaving, setPetSaving] = useState(false),
    [petError, setPetError] = useState("");
  const [avatarKind, setAvatarKind] = useState(savedAvatarKind),
    [avatarSaving, setAvatarSaving] = useState(false),
    [avatarError, setAvatarError] = useState("");
  const [aboard, setAboard] = useState(false),
    [shipMotion, setShipMotion] = useState(false),
    [shipPreview, setShipPreview] = useState(false),
    [shipNotice, setShipNotice] = useState(""),
    [departing, setDeparting] = useState(false);
  const [appUpdate, setAppUpdate] = useState("");
  async function updateParchar() {
    if (appUpdate === "Actualizando...") return;
    setAppUpdate("Actualizando...");
    try {
      if (!window.parcharUpdateNow) throw new Error("No se pudo iniciar la actualizacion. Reabre Parchar e intenta de nuevo.");
      await window.parcharUpdateNow();
    } catch (error) {
      setAppUpdate(error.message || "No se pudo actualizar. Intenta de nuevo.");
    }
  }
  const [avatarChat, setAvatarChat] = useState(null),
    [dialogueContext, setDialogueContext] = useState(null),
    bubbleRef = useRef(null);
  const authToken = authSession.token;
  useEffect(() => {
    if (ready) engine.current?.setChatAnchor(bubbleRef.current);
    return () => engine.current?.setChatAnchor(null);
  }, [avatarChat, ready]);
  useEffect(() => {
    if (!authToken) {
      setInventory(null);
      setPet("dog");
      setAvatarKind(savedAvatarKind());
      return;
    }
    let active = true;
    const requestToken = authToken;
    planetApi("/me")
      .then((data) => {
        if (active && session().token === requestToken) {
          setInventory(data);
          setPet(data.profile?.pet || "dog");
          setAvatarKind(
            AVATAR_OPTIONS.includes(data.profile?.avatar)
              ? data.profile.avatar
              : "man",
          );
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [authToken]);
  useEffect(() => {
    if (ready) engine.current?.setPet(pet);
  }, [ready, pet]);
  useEffect(() => {
    if (ready) engine.current?.setAvatarKind?.(avatarKind);
  }, [ready, avatarKind]);
  async function choosePet(kind) {
    if (petSaving) return;
    setPetSaving(true);
    setPetError("");
    try {
      const data = await planetApi("/me/profile", {
        method: "POST",
        body: JSON.stringify({ pet: kind }),
      });
      setPet(data.profile.pet);
    } catch (e) {
      setPetError(e.message);
    } finally {
      setPetSaving(false);
    }
  }
  async function chooseAvatar(kind) {
    if (!AVATAR_OPTIONS.includes(kind) || avatarSaving) return;
    setAvatarKind(kind);
    setAvatarError("");
    if (!authToken) {
      try {
        localStorage.setItem("parchar-planet-avatar", kind);
      } catch {}
      return;
    }
    setAvatarSaving(true);
    try {
      const data = await planetApi("/me/profile", {
        method: "POST",
        body: JSON.stringify({ avatar: kind }),
      });
      setAvatarKind(
        AVATAR_OPTIONS.includes(data.profile?.avatar)
          ? data.profile.avatar
          : kind,
      );
      try {
        localStorage.removeItem("parchar-planet-avatar");
      } catch {}
    } catch (e) {
      setAvatarKind(avatarKind);
      setAvatarError(e.message);
    } finally {
      setAvatarSaving(false);
    }
  }
  const taskLock = useRef(false),
    alive = useRef(true);
  useEffect(
    () => () => {
      alive.current = false;
    },
    [],
  );
  async function openBag() {
    if (!bag) guide?.complete("planet.bag");
    setAvatarChat(null);
    setBag((value) => !value);
    try {
      const [supplies, current] = await Promise.all([
        planetApi("/me"),
        planetApi(planetPath(world.id)),
      ]);
      if (alive.current) {
        setInventory(supplies);
        setCommunity(current);
      }
    } catch {
      setTaskMessage("Inicia sesion y elige tu planeta para usar la mochila.");
    }
  }
  async function performCare(kind, type = null) {
    if (
      taskLock.current ||
      !engine.current ||
      !(kind === "build"
        ? community?.capabilities.build
        : community?.capabilities.care)
    )
      return;
    taskLock.current = true;
    setBag(false);
    setSocial(false);
    setAvatarChat(null);
    setTaskMessage("");
    setTask({ kind, type, progress: 0 });
    release();
    try {
      const action = await engine.current.performCare(kind, (progress) => {
        if (alive.current) setTask({ kind, type, progress });
      });
      if (!alive.current) return;
      if (!action) {
        setTaskMessage("Labor cancelada. No se consumieron insumos.");
        return;
      }
      const result = await planetApi(
        planetPath(world.id) + (type ? "/works" : "/care"),
        {
          method: "POST",
          body: JSON.stringify({
            kind,
            ...(type ? { type, requestId: crypto.randomUUID() } : {}),
            normal: engine.current.getWorkPosition(),
          }),
        },
      );
      const next = await planetApi(planetPath(world.id)),
        supplies = await planetApi("/me");
      if (!alive.current) return;
      setCommunity(next);
      setInventory(supplies);
      setTaskMessage(
        result.replayed
          ? "Esta labor ya estaba registrada. No se duplicaron insumos ni plantas."
          : result.status === "pending"
            ? "Ayuda enviada. El propietario debe confirmarla; tus insumos aun no se han descontado."
            : "Labor guardada. Mochila y planeta actualizados.",
      );
    } catch (e) {
      if (alive.current) setTaskMessage(e.message);
    } finally {
      taskLock.current = false;
      if (alive.current) setTask(null);
    }
  }
  useEffect(() => {
    let active = true;
    planetApi(planetPath(world.id))
      .then((data) => {
        if (active && data.planetId === world.id) setCommunity(data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [world.id]);
  useEffect(() => {
    const nextExpiry = (community?.items || [])
      .filter((post) => post.kind === "story" && post.expiresAt)
      .map((post) => Date.parse(post.expiresAt))
      .filter(Number.isFinite)
      .sort((a, b) => a - b)[0];
    if (!nextExpiry) return undefined;
    let active = true;
    const timer = window.setTimeout(
      () => {
        planetApi(planetPath(world.id))
          .then((data) => {
            if (active && data.planetId === world.id) setCommunity(data);
          })
          .catch(() => {});
      },
      Math.min(2147483000, Math.max(0, nextExpiry - Date.now() + 250)),
    );
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [world.id, community?.items]);
  useEffect(() => {
    if (ready && community) {
      engine.current?.setEcology(community.health, community.trees);
      engine.current?.setPosts(community.items);
      engine.current?.setWorkSites(
        community.workSites || [],
        community.objects || [],
      );
    }
  }, [ready, community]);
  useEffect(() => {
    if (!ready || !authToken || mode !== "walk" || aboard) {
      engine.current?.setVisitors([], null);
      return undefined;
    }
    let active = true,
      timer,
      controller;
    const path = planetPath(world.id) + "/presence";
    async function sync() {
      if (!active) return;
      if (document.hidden) {
        timer = window.setTimeout(sync, 7000);
        return;
      }
      const pose = engine.current?.getPose();
      if (!pose) {
        timer = window.setTimeout(sync, 1800);
        return;
      }
      controller = new AbortController();
      let delay = 2400 + Math.random() * 400;
      try {
        const data = await planetApi(path, {
          method: "POST",
          body: JSON.stringify({ mode: "walk", ...pose }),
          signal: controller.signal,
        });
        if (active) engine.current?.setVisitors(data.items, data.selfId);
      } catch (error) {
        if (error.name !== "AbortError") delay = 6000;
      } finally {
        if (active && !document.hidden) timer = window.setTimeout(sync, delay);
      }
    }
    const visibility = () => {
      window.clearTimeout(timer);
      controller?.abort();
      if (!document.hidden) sync();
    };
    sync();
    document.addEventListener("visibilitychange", visibility);
    return () => {
      active = false;
      window.clearTimeout(timer);
      controller?.abort();
      engine.current?.setVisitors([], null);
      fetch("/api/planets" + path, {
        method: "DELETE",
        keepalive: true,
        headers: { Authorization: `Bearer ${authToken}` },
      }).catch(() => {});
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [world.id, ready, mode, authToken, aboard]);
  useEffect(() => {
    let alive = true;
    let instance = null;
    const recoverGraphics = () => {
      if (!alive) return;
      setReady(false);
      if (graphicsAttempt < 2) {
        setError("");
        setGraphicsAttempt(graphicsAttempt + 1);
      } else {
        setError("El navegador interrumpio el 3D incluso en modo ligero. Abre Parchar en Chrome o Firefox actualizado e intenta de nuevo.");
      }
    };
    (graphicsAttempt === 2 ? import("./canvas-planet") : import("./scene"))
      .then(async (module) => {
        if (!alive) return;
        try {
          const createPlanet = graphicsAttempt === 2 ? module.createCanvasPlanet : module.createPlanet;
          instance = await createPlanet(host.current, {
            world,
            landed,
            avatarKind,
            safeGraphics: graphicsAttempt > 0,
            onReady: () => {},
            onError: (message) => { if (alive) setError(message); },
            onContextLost: recoverGraphics,
            onMode: (next) => {
              setMode(next);
              if (next !== "walk") setFrontView(false);
            },
            onAvatarView: setFrontView,
            onNear: setNear,
            onShipPhase: (phase) => {
              setShipMotion(["approaching", "boarding", "disembarking"].includes(phase));
              setAboard(phase === "aboard");
              setShipNotice(
                phase === "approaching"
                  ? "Caminando hacia la nave..."
                  : phase === "boarding" ? "Abriendo compuerta y subiendo..."
                  : phase === "disembarking" ? "Bajando por la rampa..."
                  : "",
              );
            },
            onQuality: () => {},
            onPostSelect: (id) => {
              guide?.complete("planet.wall");
              setAvatarChat(null);
              setDialogueContext(null);
              setSocialPost(id);
              setSocial(true);
            },
          });
          if (!alive) {
            instance.dispose();
            return;
          }
          engine.current = instance;
          setGraphicsFallback(graphicsAttempt === 2);
          setReady(true);
        } catch (e) {
          if (!alive) return;
          if (e instanceof GraphicsContextLostError || e instanceof GraphicsUnavailableError) {
            recoverGraphics();
            return;
          }
          console.error(e);
          setError(graphicsErrorMessage(e, "el planeta"));
        }
      })
      .catch(() => {
        if (alive) setError(
          "No pudimos abrir el planeta. Revisa tu conexión e inténtalo de nuevo.",
        );
      });
    return () => {
      alive = false;
      if (instance) {
        instance.dispose();
        if (engine.current === instance) engine.current = null;
      }
    };
  }, [graphicsAttempt]);
  useEffect(() => {
    if (ready && landed) engine.current?.setMode("walk");
  }, [ready, landed]);
  useEffect(
    () => engine.current?.setPaused(settings || social || !!place || !!error),
    [settings, social, place, error],
  );
  const release = () => {
    engine.current?.setInput(0, 0);
    if (stick.current) {
      stick.current.style.setProperty("--jx", "0px");
      stick.current.style.setProperty("--jy", "0px");
    }
  };
  const boardShip = () => {
    release();
    if (!engine.current?.boardShip()) setShipNotice("No pudimos iniciar el embarque. Acércate a la nave e intenta de nuevo.");
  };
  const takeOff = () => {
    setDeparting(true);
    setShipNotice("Despegando...");
    release();
    if (!engine.current?.departShip(onExit)) onExit();
  };
  const onBubbleMessage = (message) =>
    engine.current?.showChatMessage(message?.presenceId, message?.text);
  const joystick = (e) => {
    const rect = stick.current.getBoundingClientRect(),
      dx = e.clientX - rect.left - rect.width / 2,
      dy = e.clientY - rect.top - rect.height / 2,
      r = 34,
      l = Math.max(r, Math.hypot(dx, dy)),
      x = dx / l,
      y = dy / l;
    stick.current.style.setProperty("--jx", `${x * r}px`);
    stick.current.style.setProperty("--jy", `${y * r}px`);
    engine.current?.setInput(x, -y);
  };
  return (
    <div className={"pl-app" + (avatarChat ? " has-avatar-chat" : "")}>
      <main
        ref={host}
        id="planet-scene"
        className="pl-scene"
        aria-label="Planeta 3D"
        data-world-id={world.id}
        data-biome={world.biome}
      >
        {!ready && !error && (
          <div className="pl-loading">
            <img src="/assets/parchar-logo-home.png" alt="Parchar" />
          </div>
        )}
      </main>
      <header className="pl-header">
        <button
          type="button"
          data-guide="planet-universe"
          disabled={aboard || departing}
          onClick={() => {
            guide?.complete("planet.visit");
            onExit();
          }}
          className="pl-icon"
          title="Volver al universo"
          aria-label="Volver al universo"
        >
          <ArrowLeft size={22} />
        </button>
        <div className="pl-brand">
          <img src="/assets/parchar-logo-home.png" alt="Parchar" />
          <div>
            <h1>{world.name}</h1>
            <span>{BIOMES[world.biome].label}</span>
          </div>
        </div>
        {landed && !settings && !social && !bag && !task && !avatarChat && !place && (
          <div className="pl-header-ship-actions" role="group" aria-label="Acciones de nave">
            <button className="pl-icon" type="button" title="Ver nave" aria-label="Ver nave" onClick={() => setShipPreview(true)}>
              <Box size={19} />
            </button>
            {!aboard ? (
              <button
                className="pl-ship-command"
                type="button"
                title="Subir a la nave"
                aria-label="Subir a la nave"
                disabled={shipMotion}
                onClick={boardShip}
              >
                <Rocket size={17} />
                Subir
              </button>
            ) : (
              <>
                <button
                  className="pl-icon"
                  type="button"
                  title="Bajar de la nave"
                  aria-label="Bajar de la nave"
                  disabled={shipMotion || departing}
                  onClick={() => {
                    engine.current?.disembarkShip();
                  }}
                >
                  <Footprints size={20} />
                </button>
                <button
                  className="pl-icon"
                  type="button"
                  title="Despegar"
                  aria-label="Despegar"
                  disabled={departing || shipMotion}
                  onClick={takeOff}
                >
                  <Rocket size={20} />
                </button>
              </>
            )}
          </div>
        )}
        <button
          className="pl-icon"
          data-guide="planet-wall"
          title="Muro del planeta"
          aria-label="Muro del planeta"
          disabled={!ready || !!error || !!task || aboard || departing}
          onClick={() => {
            guide?.complete("planet.wall");
            setAvatarChat(null);
            setDialogueContext(null);
            setSocialPost(null);
            setSocial(true);
          }}
        >
          <MessageCircle size={22} />
        </button>
        <button
          className="pl-icon"
          title="Ajustes del planeta"
          aria-label="Ajustes del planeta"
          onClick={() => {
            setAvatarChat(null);
            setSettings(true);
          }}
          disabled={!ready || !!error || !!task || aboard || departing}
        >
          <Settings2 size={22} />
        </button>
      </header>
      {shipPreview && <Suspense fallback={null}><ShipPreview onClose={() => setShipPreview(false)} /></Suspense>}
      {landed && shipNotice && !settings && !social && !bag && !task && !avatarChat && !place && (
        <div className="pl-ship-status" role="status">{shipNotice}</div>
      )}
      {ready && !error && (
        <>
          <div
            className="pl-modes"
            data-guide="planet-walk"
            role="group"
            aria-label="Vista del planeta"
          >
            <button
              aria-pressed={mode === "orbit"}
              disabled={!!task || aboard || departing}
              onClick={() => {
                release();
                setFrontView(false);
                engine.current.setFrontView(false);
                engine.current.setMode("orbit");
              }}
            >
              <Globe2 size={19} />
              Órbita
            </button>
            <button
              aria-pressed={mode === "walk"}
              disabled={!!task || aboard || departing}
              onClick={() => {
                engine.current.setMode("walk");
                guide?.complete("planet.walk");
              }}
            >
              <Footprints size={19} />
              Recorrer
            </button>
          </div>
          <div className="pl-tools">
            {mode === "walk" && !aboard && !departing && (
              <button
                className="pl-icon pl-avatar-view"
                aria-label="Vista frontal del astronauta"
                title={frontView ? "Ver espalda del astronauta" : "Ver frente del astronauta"}
                aria-pressed={frontView}
                disabled={!!task || shipMotion}
                onClick={() => {
                  const next = !frontView;
                  setFrontView(next);
                  engine.current.setFrontView(next);
                }}
              >
                <ScanFace size={21} />
                <span>{frontView ? "Espalda" : "Frente"}</span>
              </button>
            )}
            <button
              className="pl-icon"
              data-guide="planet-bag"
              aria-label="Mochila"
              title="Mochila y labores"
              aria-expanded={bag}
              disabled={!!task || aboard || departing}
              onClick={openBag}
            >
              <Backpack size={22} />
            </button>
            <button
              className="pl-icon"
              aria-label="Acercar"
              title="Acercar"
              disabled={aboard || departing}
              onClick={() => engine.current.zoom(-0.6)}
            >
              <Plus size={22} />
            </button>
            <button
              className="pl-icon"
              aria-label="Alejar"
              title="Alejar"
              disabled={aboard || departing}
              onClick={() => engine.current.zoom(0.6)}
            >
              <Minus size={22} />
            </button>
            <button
              className="pl-icon"
              aria-label="Volver al inicio"
              title="Volver al inicio"
              disabled={aboard || departing}
              onClick={() => {
                release();
                engine.current.cancelCare();
                engine.current.reset();
              }}
            >
              <LocateFixed size={21} />
            </button>
          </div>
          {bag && (
            <BackpackPanel
              inventory={inventory}
              community={community}
              onClose={() => setBag(false)}
              onCare={performCare}
              onWork={(type) =>
                performCare(
                  catalog.WORKS[type].group === "build"
                    ? "build"
                    : type === "restore"
                      ? "restore"
                      : "plant",
                  type,
                )
              }
              onPermissions={() => {
                setBag(false);
                setSocial(true);
              }}
              onFocus={(normal) => {
                setBag(false);
                engine.current?.focusObject(normal);
              }}
            />
          )}
          {task && (
            <section className="pl-task-progress" role="status">
              <strong>
                {task.type
                  ? catalog.WORKS[task.type].label
                  : CARE_TASKS[task.kind].label}
              </strong>
              <progress
                max="1"
                value={task.progress}
                aria-label="Progreso de la labor"
              />
              {task.progress < 1 && (
                <button
                  className="pl-small-icon"
                  title="Cancelar labor"
                  aria-label="Cancelar labor"
                  onClick={() => engine.current.cancelCare()}
                >
                  <X size={18} />
                </button>
              )}
            </section>
          )}
          {!task && taskMessage && (
            <div className="pl-task-result" role="status">
              <span>{taskMessage}</span>
              <button
                className="pl-small-icon"
                aria-label="Cerrar aviso de labor"
                onClick={() => setTaskMessage("")}
              >
                <X size={18} />
              </button>
            </div>
          )}
          {mode === "walk" && (
            <button
              ref={stick}
              className="pl-joystick"
              aria-label="Control de movimiento"
              title="Avanzar, retroceder y girar"
              disabled={aboard || departing}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                joystick(e);
              }}
              onPointerMove={(e) => {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) joystick(e);
              }}
              onPointerUp={release}
              onPointerCancel={release}
              onLostPointerCapture={release}
            >
              <span />
              <Footprints className="pl-stick-mark" size={20} />
              <ChevronUp
                className="pl-stick-direction pl-stick-up"
                size={16}
                aria-hidden="true"
              />
              <ChevronDown
                className="pl-stick-direction pl-stick-down"
                size={16}
                aria-hidden="true"
              />
              <ChevronLeft
                className="pl-stick-direction pl-stick-left"
                size={16}
                aria-hidden="true"
              />
              <ChevronRight
                className="pl-stick-direction pl-stick-right"
                size={16}
                aria-hidden="true"
              />
            </button>
          )}
          {mode === "walk" && near && !task && !bag && !aboard && !departing && (
            <button className="pl-near" onClick={() => setPlace(near)}>
              <MapPin size={17} />
              {near.name}
            </button>
          )}
          {locatedPost && !task && !bag && (
            <section
              className="pl-post-locate"
              aria-label="Mensaje en el paisaje"
            >
              <button
                onClick={() => {
                  setSocialPost(locatedPost.id);
                  setSocial(true);
                }}
              >
                Leer: {locatedPost.title}
              </button>
              <button
                className="pl-small-icon"
                aria-label="Cerrar mensaje localizado"
                onClick={() => setLocatedPost(null)}
              >
                <X size={18} />
              </button>
            </section>
          )}
        </>
      )}
      {error && (
        <section className="pl-error" role="alert">
          <h2>El planeta no pudo abrirse</h2>
          <p>{error}</p>
          <button onClick={() => location.reload()}>
            <RotateCcw size={18} />
            Reintentar
          </button>
          <button onClick={onExit}>Volver al universo</button>
        </section>
      )}
      {settings && (
        <Modal title="Ajustes del planeta" onClose={() => setSettings(false)}>
          {graphicsFallback && (
            <section className="pl-compat-settings" aria-label="Modo grafico">
              <p>Modo compatible: vista simplificada sin WebGL 2.</p>
              <button type="button" onClick={() => {
                setSettings(false);
                setReady(false);
                setGraphicsFallback(false);
                setGraphicsAttempt(0);
              }}><RotateCcw size={16} /> Reintentar 3D</button>
            </section>
          )}
          <GuideReplay scope="planet" onOpen={() => setSettings(false)} />
          <fieldset className="pl-avatar-choice">
            <legend>Mi avatar</legend>
            <div role="group" aria-label="Elegir avatar">
              {[
                ["man", "Astronauta hombre", UserRound],
                ["woman", "Astronauta mujer", UserRound],
                ["classic", "Avatar original", PersonStanding],
              ].map(([kind, label, Icon]) => (
                <button
                  key={kind}
                  type="button"
                  aria-pressed={avatarKind === kind}
                  disabled={avatarSaving}
                  onClick={() => chooseAvatar(kind)}
                >
                  <Icon size={23} aria-hidden="true" />
                  <span>{label}</span>
                </button>
              ))}
            </div>
            {avatarError && <p role="alert">{avatarError}</p>}
          </fieldset>
          <fieldset className="pl-pet-choice">
            <legend>Mi mascota</legend>
            <div role="group" aria-label="Elegir mascota">
              {[
                ["dog", "Perro", Dog],
                ["cat", "Gato", Cat],
              ].map(([kind, label, Icon]) => (
                <button
                  key={kind}
                  aria-pressed={pet === kind}
                  disabled={petSaving || !authToken}
                  onClick={() => choosePet(kind)}
                >
                  <Icon size={28} />
                  {label}
                </button>
              ))}
            </div>
            {!authToken && (
              <small>Inicia sesion para guardar tu mascota.</small>
            )}
            {petError && <p role="alert">{petError}</p>}
          </fieldset>
          <fieldset className="pl-palette" role="radiogroup">
            <legend>Paisaje</legend>
            {[
              ["jardin", "Jardín", "#5b8f39"],
              ["turquesa", "Turquesa", "#337d70"],
              ["dorado", "Dorado", "#9b9651"],
            ].map(([id, label, color]) => (
              <label
                key={id}
                className={palette === id ? "is-selected" : ""}
                title={label}
                style={{ "--swatch": color }}
              >
                <input
                  type="radio"
                  name="planet-palette"
                  aria-label={label}
                  checked={palette === id}
                  onChange={() => {
                    setPalette(id);
                    engine.current?.setPalette(id);
                  }}
                />
                <span />
                {label}
              </label>
            ))}
          </fieldset>
          <label className="pl-quality">
            Calidad
            <select
              aria-label="Calidad"
              value={quality}
              onChange={(e) => {
                setQuality(e.target.value);
                engine.current?.setQuality(e.target.value);
              }}
            >
              <option value="auto">Automática</option>
              <option value="low">Ligera</option>
              <option value="high">Detalle</option>
            </select>
          </label>
          <button
            className="pl-reset"
            type="button"
            disabled={appUpdate === "Actualizando..."}
            onClick={updateParchar}
          >
            <RotateCcw size={18} />
            {appUpdate === "Actualizando..." ? appUpdate : "Actualizar Parchar"}
          </button>
          {appUpdate && appUpdate !== "Actualizando..." && <p role="alert">{appUpdate}</p>}
          <button
            className="pl-reset"
            onClick={() => {
              release();
              engine.current?.reset();
              setSettings(false);
            }}
          >
            <LocateFixed size={18} />
            Volver al inicio
          </button>
          <small className="pl-sky-credit">
            Mapa estelar:{" "}
            <a
              href="https://svs.gsfc.nasa.gov/4851/"
              target="_blank"
              rel="noopener noreferrer"
            >
              NASA/Goddard SVS
            </a>
            ; datos ESA/Gaia/DPAC.
          </small>
        </Modal>
      )}
      {place && (
        <Modal title={place.name} onClose={() => setPlace(null)}>
          <p className="pl-place-copy">{PLACES[place.id]}</p>
        </Modal>
      )}
      {social && (
        <SocialPanel
          initialDialogue={dialogueContext}
          onBubbleMessage={onBubbleMessage}
          onAvatarChat={(context) => {
            setSocial(false);
            setBag(false);
            setAvatarChat(context);
            engine.current?.setMode("walk");
          }}
          world={world}
          snapshot={community}
          initialPostId={socialPost}
          onClose={() => setSocial(false)}
          onChanged={setCommunity}
          onCare={performCare}
          onFocusPost={(post) => {
            setSocial(false);
            setLocatedPost(post);
            engine.current?.focusObject(post.normal);
          }}
          getPosition={() => engine.current?.getPosition() || [0, 1, 0]}
          onLocate={() => {
            setSocial(false);
            engine.current?.setMode("walk");
          }}
          onNavigate={(id) => {
            setSocial(false);
            onNavigate(id);
          }}
        />
      )}
      <GuideTour
        scope="planet"
        rootRef={host}
        ready={ready && !error}
        blocked={settings || social || !!place || bag || !!task || !!avatarChat || aboard || frontView}
      />
      {avatarChat && (
        <AvatarConversation
          bubbleRef={bubbleRef}
          world={world}
          context={avatarChat}
          onBubbleMessage={onBubbleMessage}
          canTalk={
            !!community?.capabilities.owner ||
            community?.capabilities.request === "approved"
          }
          onClose={() => setAvatarChat(null)}
          onExpand={(context) => {
            setAvatarChat(null);
            setDialogueContext(context);
            setSocialPost(null);
            setSocial(true);
          }}
        />
      )}
    </div>
  );
}
