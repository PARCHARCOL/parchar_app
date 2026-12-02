import React, { useState, useEffect, useRef } from "react";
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
  ChevronUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  MessageCircle,
} from "lucide-react";
import Modal from "../spatial-wall/Modal";
import { BIOMES } from "./worlds";
import SocialPanel from "./SocialPanel";
import { planetApi, planetPath } from "./community-api";
const PLACES = {
  casa: "Una casa junto al sendero del jardín.",
  fuente: "Agua y piedra en un rincón del planeta.",
  jardin: "Flores, sombra y un lugar para detenerse.",
  mirador: "Un mirador al otro lado del pequeño mundo.",
};
export default function PlanetView({ world, onExit, onNavigate }) {
  const host = useRef(null),
    engine = useRef(null),
    stick = useRef(null),
    [ready, setReady] = useState(false),
    [error, setError] = useState(""),
    [mode, setMode] = useState("orbit"),
    [settings, setSettings] = useState(false),
    [palette, setPalette] = useState(BIOMES[world.biome].palette),
    [quality, setQuality] = useState("auto"),
    [near, setNear] = useState(null),
    [place, setPlace] = useState(null),
    [community, setCommunity] = useState(null),
    [social, setSocial] = useState(false),
    [socialPost, setSocialPost] = useState(null);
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
    if (ready && community) {
      engine.current?.setEcology(community.health, community.trees);
      engine.current?.setPosts(community.items);
    }
  }, [ready, community]);
  useEffect(() => {
    let alive = true;
    import("./scene")
      .then(({ createPlanet }) => {
        if (!alive) return;
        try {
          engine.current = createPlanet(host.current, {
            world,
            onReady: () => setReady(true),
            onError: setError,
            onMode: setMode,
            onNear: setNear,
            onQuality: () => {},
            onPostSelect: (id) => {
              setSocialPost(id);
              setSocial(true);
            },
          });
        } catch (e) {
          console.error(e);
          setError("No pudimos activar el 3D en este navegador.");
        }
      })
      .catch(() =>
        setError(
          "No pudimos abrir el planeta. Revisa tu conexión e inténtalo de nuevo.",
        ),
      );
    return () => {
      alive = false;
      engine.current?.dispose();
    };
  }, []);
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
    <div className="pl-app">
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
          onClick={onExit}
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
        <button
          className="pl-icon"
          title="Muro del planeta"
          aria-label="Muro del planeta"
          disabled={!ready || !!error}
          onClick={() => {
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
          onClick={() => setSettings(true)}
          disabled={!ready || !!error}
        >
          <Settings2 size={22} />
        </button>
      </header>
      {ready && !error && (
        <>
          <div className="pl-modes" role="group" aria-label="Vista del planeta">
            <button
              aria-pressed={mode === "orbit"}
              onClick={() => {
                release();
                engine.current.setMode("orbit");
              }}
            >
              <Globe2 size={19} />
              Órbita
            </button>
            <button
              aria-pressed={mode === "walk"}
              onClick={() => engine.current.setMode("walk")}
            >
              <Footprints size={19} />
              Recorrer
            </button>
          </div>
          <div className="pl-tools">
            <button
              className="pl-icon"
              aria-label="Acercar"
              title="Acercar"
              onClick={() => engine.current.zoom(-0.6)}
            >
              <Plus size={22} />
            </button>
            <button
              className="pl-icon"
              aria-label="Alejar"
              title="Alejar"
              onClick={() => engine.current.zoom(0.6)}
            >
              <Minus size={22} />
            </button>
            <button
              className="pl-icon"
              aria-label="Volver al inicio"
              title="Volver al inicio"
              onClick={() => {
                release();
                engine.current.reset();
              }}
            >
              <LocateFixed size={21} />
            </button>
          </div>
          {mode === "walk" && (
            <button
              ref={stick}
              className="pl-joystick"
              aria-label="Control de movimiento"
              title="Avanzar, retroceder y girar"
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
          {mode === "walk" && near && (
            <button className="pl-near" onClick={() => setPlace(near)}>
              <MapPin size={17} />
              {near.name}
            </button>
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
            onClick={() => {
              release();
              engine.current?.reset();
              setSettings(false);
            }}
          >
            <LocateFixed size={18} />
            Volver al inicio
          </button>
        </Modal>
      )}
      {place && (
        <Modal title={place.name} onClose={() => setPlace(null)}>
          <p className="pl-place-copy">{PLACES[place.id]}</p>
        </Modal>
      )}
      {social && (
        <SocialPanel
          world={world}
          snapshot={community}
          initialPostId={socialPost}
          onClose={() => setSocial(false)}
          onChanged={setCommunity}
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
    </div>
  );
}
