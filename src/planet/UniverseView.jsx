/* Copyright (c) JOSIDIA. Parchar source attribution. */
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Globe2,
  LocateFixed,
  Plus,
  Minus,
  RotateCcw,
  UserRound,
  SkipForward,
  Info,
  Search,
  Move3D,
  Rotate3D,
} from "lucide-react";
import { BIOMES, systemForWorld, worldAt, worldFromId } from "./worlds";
import { GALAXIES } from "./astronomy";
import SocialPanel from "./SocialPanel";
import { loginUrl, planetApi, session } from "./community-api";
import { useTravelFeed } from "./travel-api";
import Modal from "../spatial-wall/Modal";
import PlanetSearch from "./PlanetSearch";
import { useGuide, GuideTour, GuideReplay } from "./Guide";
import useClientSession from "./use-client-session";
import { graphicsErrorMessage, GraphicsUnavailableError } from "./renderer";

export default function UniverseView({
  memory,
  onVisit,
  journey,
  onJourneyStart,
  onArrival,
  onCancelJourney,
  sharingFailed,
}) {
  const guide = useGuide();
  const authSession = useClientSession();
  const visit = (next) => {
    guide?.completeScope("universe");
    onVisit(next, graphicsFallback);
  };
  const host = useRef(null),
    engine = useRef(null),
    [ready, setReady] = useState(false),
    [graphicsFallback, setGraphicsFallback] = useState(false),
    [error, setError] = useState(""),
    [selected, setSelected] = useState(null),
    [worlds, setWorlds] = useState([]),
    [availability, setAvailability] = useState(null),
    [spatialAd, setSpatialAd] = useState(null),
    [spatialAdOpen, setSpatialAdOpen] = useState(false),
    [mine, setMine] = useState(null),
    [mineLoaded, setMineLoaded] = useState(false),
    [myPlanetNotice, setMyPlanetNotice] = useState(""),
    [manage, setManage] = useState(false),
    [revision, setRevision] = useState(0),
    [skyInfo, setSkyInfo] = useState(false),
    [searching, setSearching] = useState(false),
    [navigation, setNavigation] = useState(
      memory.current?.navigation || "move",
    ),
    progress = useRef(null),
    journeyRef = useRef(journey);
  journeyRef.current = journey;
  useTravelFeed(engine, ready, manage);
  useLayoutEffect(() => {
    if (journey) {
      delete document.body.dataset.spatialAd;
      window.refreshParcharAds?.();
    } else {
      document.body.dataset.spatialAd = "true";
      document.querySelector(".planet-body > .ad-banner video")?.pause();
    }
    return () => {
      delete document.body.dataset.spatialAd;
    };
  }, [!!journey]);
  useLayoutEffect(() => () => window.refreshParcharAds?.(), []);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/public/feature?slot=universe", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => setSpatialAd(data?.banner?.enabled ? data.banner : null))
      .catch((error) => {
        if (error.name !== "AbortError") setSpatialAd(null);
      });
    return () => controller.abort();
  }, []);
  const ids = worlds.map((w) => w.id).join(",");
  useEffect(() => {
    if (!ids || journey) return;
    const controller = new AbortController();
    planetApi("?ids=" + encodeURIComponent(ids), { signal: controller.signal })
      .then((r) =>
        setAvailability(
          Object.fromEntries(r.items.map((p) => [p.planetId, p])),
        ),
      )
      .catch((e) => {
        if (e.name !== "AbortError") setAvailability(null);
      });
    return () => controller.abort();
  }, [ids, revision, !!journey]);
  useEffect(() => {
    const controller = new AbortController();
    if (!authSession.token) {
      setMine(null);
      setMineLoaded(true);
      return () => controller.abort();
    }
    setMineLoaded(false);
    const requestToken = authSession.token;
    planetApi("/me", { signal: controller.signal })
      .then((result) => {
        if (session().token !== requestToken) return;
        setMine(result);
        setMineLoaded(true);
      })
      .catch((error) => {
        if (error.name !== "AbortError") {
          setMine(null);
          setMineLoaded(true);
        }
      });
    return () => controller.abort();
  }, [revision, authSession.token, authSession.client?.id]);
  useEffect(() => {
    if (!ready) return;
    if (!journey) {
      engine.current.cancelJourney();
      return;
    }
    engine.current.startJourney(journey, {
      onStart: () => onJourneyStart(journey),
      onFinish: () => onArrival(journey.id),
      onProgress: (value) => {
        if (progress.current) progress.current.value = value * 100;
      },
    });
  }, [ready, journey?.id]);
  useEffect(
    () => engine.current?.setPaused(manage || skyInfo || searching),
    [manage, skyInfo, searching],
  );
  useEffect(() => {
    if (ready && availability)
      engine.current?.setConditions(Object.values(availability));
  }, [ready, availability]);
  useEffect(() => {
    if (!ready) return;
    engine.current?.setAdvertisement(spatialAd);
  }, [ready, spatialAd]);
  useEffect(() => {
    let alive = true;
    import("./universe-scene")
      .then(({ createUniverse }) => {
        if (!alive) return;
        try {
          engine.current = createUniverse(host.current, {
            state: memory.current,
            onReady: () => {
              if (alive) setReady(true);
            },
            onError: (e) => {
              if (alive) setError(e);
            },
            onSelect: (w) => {
              if (alive) setSelected(w);
            },
            onOpenActivity: (id) => {
              if (!alive) return;
              engine.current?.selectWorld(id);
              setManage(true);
            },
            onCatalog: (w) => {
              if (alive && !journeyRef.current) setWorlds(w);
            },
            onSave: (s) => {
              memory.current = s;
            },
            onVisit: visit,
            onAdvertisement: () => {
              if (alive) setSpatialAdOpen(true);
            },
          });
        } catch (e) {
          if (e instanceof GraphicsUnavailableError) {
            setGraphicsFallback(true);
            return;
          }
          console.error(e);
          setError(graphicsErrorMessage(e, "el universo"));
        }
      })
      .catch(() => {
        if (alive)
          setError(
            "No pudimos abrir el universo. Revisa tu conexion e intentalo de nuevo.",
          );
      });
    return () => {
      alive = false;
      engine.current?.dispose();
    };
  }, []);
  const systems = [
      ...new Map(worlds.map((w) => [w.systemId, systemForWorld(w)])).values(),
    ],
    active = selected ? systemForWorld(selected) : null;
  function visitMyPlanet() {
    const next = mine?.planetId && worldFromId(mine.planetId);
    if (!next) {
      setMyPlanetNotice(
        authSession.token
          ? "Esta cuenta todavía no tiene un planeta propio asignado."
          : "Inicia sesión o crea tu cuenta para consultar tu planeta.",
      );
      return;
    }
    if (journey) {
      engine.current?.cancelJourney();
      onCancelJourney?.(journey.id);
    }
    setMyPlanetNotice("");
    visit(next);
  }
  return (
    <div className="pl-app pl-universe">
      <main
        ref={host}
        id="universe-scene"
        className="pl-scene"
        aria-label="Universo 3D"
      >
        {!ready && !error && !graphicsFallback && (
          <div className="pl-loading">
            <img src="/assets/parchar-logo-home.png" alt="Parchar" />
          </div>
        )}
      </main>
      <header className="pl-header">
        <a
          href="/"
          className="pl-icon"
          title="Volver a Parchar"
          aria-label="Volver a Parchar"
        >
          <ArrowLeft size={22} />
        </a>
        <div className="pl-brand">
          <img src="/assets/parchar-logo-home.png" alt="Parchar" />
          <div>
            <h1>Universo Parchar</h1>
            {ready && !error && !journey ? (
              <select
                className="pl-system-picker"
                aria-label="Sistemas cercanos"
                disabled={!!journey}
                value={active?.id || ""}
                onChange={(e) =>
                  e.target.value.startsWith("galaxy:")
                    ? engine.current.focusGalaxy(e.target.value.slice(7))
                    : engine.current.focusSystem(e.target.value)
                }
              >
                {!active && <option value="">Elegir sistema</option>}
                <optgroup
                  label={`${active?.galaxy.name || "Sistemas"} · recreacion`}
                >
                  {systems.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Explorar galaxias · recreacion">
                  {GALAXIES.map((g) => (
                    <option key={g.id} value={`galaxy:${g.id}`}>
                      {g.name}
                    </option>
                  ))}
                </optgroup>
              </select>
            ) : (
              <span>{journey ? "En viaje" : "Mundos"}</span>
            )}
          </div>
        </div>
        {!journey && !error && (
          <button
            className="pl-icon"
            title="Buscar planeta"
            aria-label="Buscar planeta"
            disabled={!ready && !graphicsFallback}
            onClick={() => setSearching(true)}
          >
            <Search size={22} />
          </button>
        )}
        <button
          className="pl-icon pl-home-world"
          title="Mi planeta"
          aria-label="Mi planeta"
          disabled={(!ready && !graphicsFallback) || !mineLoaded}
          onClick={visitMyPlanet}
        >
          <UserRound size={20} />
          <span>Mi planeta</span>
        </button>
      </header>
      {searching && (
        <PlanetSearch
          onClose={() => setSearching(false)}
          onChoose={(id) => {
            const next = worldFromId(id);
            if (next) {
              setSearching(false);
              visit(next);
            }
          }}
        />
      )}
      {graphicsFallback && !error && (
        <section className="pl-compat-catalog" aria-label="Planetas en modo compatible">
          <h2>Explorar planetas</h2>
          <p>Modo compatible sin WebGL 2. Elige un planeta o busca por nombre.</p>
          <ul>
            {Array.from({ length: 12 }, (_, i) => worldAt(Math.floor(i / 4), 0, i % 4))
              .filter(Boolean).map((w) => (
                <li key={w.id}>
                  <button type="button" onClick={() => visit(w)}>
                    <strong>{w.name}</strong><span>{BIOMES[w.biome].label} · {w.id}</span>
                  </button>
                </li>
              ))}
          </ul>
          <button type="button" onClick={() => location.reload()}><RotateCcw size={16} /> Reintentar 3D</button>
        </section>
      )}
      {spatialAdOpen && spatialAd && (
        <Modal
          title={`${spatialAd.advertiserName || spatialAd.title || "Pauta"} en el universo`}
          onClose={() => setSpatialAdOpen(false)}
        >
          <p>{spatialAd.message || "Conoce esta pauta de Parchar."}</p>
          <p>La pauta se abre primero en la vista segura de Parchar.</p>
          {spatialAd.targetUrl && (
            <button
              type="button"
              className="pl-enter"
              onClick={() => {
                setSpatialAdOpen(false);
                window.openParcharAdPreview?.(spatialAd.targetUrl, spatialAd);
              }}
            >
              Ver pauta
              <ArrowRight size={18} />
            </button>
          )}
        </Modal>
      )}
      {myPlanetNotice && (
        <Modal
          title="Mi planeta"
          onClose={() => setMyPlanetNotice("")}
        >
          <p>{myPlanetNotice}</p>
          {!authSession.token && (
            <a className="pl-enter" href={loginUrl()}>
              Iniciar sesión o crear cuenta
              <ArrowRight size={18} />
            </a>
          )}
        </Modal>
      )}
      {skyInfo && (
        <Modal title="Cielo del universo" onClose={() => setSkyInfo(false)}>
          <GuideReplay scope="universe" onOpen={() => setSkyInfo(false)} />
          <p>
            Representacion artistica del espacio, no una carta astronomica. El
            cielo nocturno de los planetas conserva su mapa de NASA/Goddard SVS
            con datos ESA/Gaia/DPAC.
          </p>
          <a
            href="https://svs.gsfc.nasa.gov/4851/"
            target="_blank"
            rel="noopener noreferrer"
          >
            Fuente y creditos
          </a>
          <p>
            Los nombres son referencias astronomicas y de ficcion. Los mini
            planetas, sus posiciones y sus sistemas son una recreacion de
            Parchar, no una representacion cientifica ni mundos oficiales de
            Marvel. Parchar no esta afiliado con Marvel ni con la IAU. La lista
            aportada tambien incluye referencias no oficiales, como Regulus b;
            no se presentan como denominaciones aprobadas por la IAU.
          </p>
          <p>
            <a
              href="https://nameexoworlds.iau.org/"
              target="_blank"
              rel="noopener noreferrer"
            >
              Referencias astronomicas: IAU NameExoWorlds
            </a>
          </p>
          <p>
            <a
              href="https://www.marvel.com/articles/comics/a-complete-guide-to-marvel-s-galactic-empires"
              target="_blank"
              rel="noopener noreferrer"
            >
              Referencias de ficcion: Marvel
            </a>
          </p>
        </Modal>
      )}
      {ready && !error && !journey && (
        <>
          <div
            className="pl-modes pl-navigation-modes"
            data-guide="universe-move"
            role="group"
            aria-label="Navegacion del universo"
          >
            {[
              ["move", "Desplazarse", Move3D],
              ["rotate", "Girar vista", Rotate3D],
            ].map(([mode, label, Icon]) => (
              <button
                key={mode}
                type="button"
                title={label}
                aria-label={label}
                aria-pressed={navigation === mode}
                onClick={() => {
                  engine.current.setNavigation(mode);
                  setNavigation(mode);
                  guide?.complete("universe.move");
                }}
              >
                <Icon size={21} />
                <span>{mode === "move" ? "Mover" : "Girar"}</span>
              </button>
            ))}
          </div>
          <div className="pl-tools">
            <button
              className="pl-icon"
              title="Acercar"
              aria-label="Acercar"
              onClick={() => engine.current.zoom(-1)}
            >
              <Plus size={22} />
            </button>
            <button
              className="pl-icon"
              title="Alejar"
              aria-label="Alejar"
              onClick={() => engine.current.zoom(1)}
            >
              <Minus size={22} />
            </button>
            <button
              className="pl-icon"
              title="Volver al origen"
              aria-label="Volver al origen"
              onClick={() => engine.current.reset()}
            >
              <LocateFixed size={22} />
            </button>
            <button
              className="pl-icon"
              title="Sobre el cielo"
              aria-label="Sobre el cielo"
              onClick={() => setSkyInfo(true)}
            >
              <Info size={20} />
            </button>
          </div>
          <section
            className="pl-world-choice"
            data-guide="universe-choose"
            aria-label="Planeta seleccionado"
          >
            <button
              className="pl-small-icon"
              title={
                availability && selected && !availability[selected.id]
                  ? "Elegir este planeta gratis"
                  : "Muro del planeta"
              }
              aria-label={
                availability && selected && !availability[selected.id]
                  ? "Elegir este planeta gratis"
                  : "Muro del planeta"
              }
              disabled={!selected}
              onClick={() => setManage(true)}
            >
              <Globe2 size={22} />
            </button>
            <div>
              <select
                aria-label="Planetas cercanos"
                value={selected?.id || ""}
                onChange={(e) => {
                  engine.current.selectWorld(e.target.value, true);
                  guide?.complete("universe.choose");
                }}
              >
                {!selected && <option value="">Elegir planeta</option>}
                {worlds
                  .filter((w) => !active || w.systemId === active.id)
                  .map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
              </select>
              <span>
                {selected
                  ? `${active.galaxy.name} · ${active.star.label} · recreacion`
                  : "12 planetas por sistema"}
              </span>
              <small className="pl-world-owner">
                {selected && availability
                  ? availability[selected.id]
                    ? `${availability[selected.id].alias}${availability[selected.id].publications ? ` · ${availability[selected.id].publications} publicaciones · toca su luna para verlas` : ""}`
                    : "Disponible"
                  : "Disponibilidad por consultar"}
              </small>
            </div>
            <button
              data-guide="universe-enter"
              aria-label="Visitar planeta"
              title="Visitar planeta"
              onClick={() => engine.current.visit()}
              disabled={!selected}
              className="pl-enter"
            >
              Visitar
              <ArrowRight size={18} />
            </button>
          </section>
        </>
      )}
      {ready && journey && !error && (
        <section className="pl-travel-status" aria-label="Viaje entre planetas">
          <div>
            <strong>{journey.to.name}</strong>
            <progress
              ref={progress}
              value={0}
              max={100}
              aria-label={`Viaje a ${journey.to.name}`}
            />
            {sharingFailed && (
              <small role="status">No se pudo compartir este viaje.</small>
            )}
          </div>
          <button
            className="pl-icon"
            aria-label="Llegar ahora"
            title="Llegar ahora"
            onClick={() => onArrival(journey.id)}
          >
            <SkipForward size={22} />
          </button>
        </section>
      )}
      {error && (
        <section className="pl-error" role="alert">
          <h2>El universo no pudo abrirse</h2>
          <p>{error}</p>
          <button onClick={() => location.reload()}>
            <RotateCcw size={18} />
            Reintentar
          </button>
          <a href="/">Volver a Parchar</a>
        </section>
      )}
      {manage && selected && (
        <SocialPanel
          world={selected}
          snapshot={null}
          onClose={() => {
            setManage(false);
            setRevision((v) => v + 1);
          }}
          onChanged={() => setRevision((v) => v + 1)}
          getPosition={() => [0, 1, 0]}
          onLocate={() => {
            setManage(false);
            visit(selected);
          }}
          onNavigate={(id) => {
            setManage(false);
            visit(worldFromId(id));
          }}
        />
      )}
      <GuideTour
        scope="universe"
        rootRef={host}
        ready={ready && !!selected && !error}
        blocked={manage || skyInfo || searching || !!journey}
      />
    </div>
  );
}
