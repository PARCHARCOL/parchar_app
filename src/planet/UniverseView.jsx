import React, { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Globe2,
  LocateFixed,
  Plus,
  Minus,
  RotateCcw,
} from "lucide-react";
import { BIOMES } from "./worlds";

export default function UniverseView({ memory, onVisit }) {
  const host = useRef(null),
    engine = useRef(null),
    [ready, setReady] = useState(false),
    [error, setError] = useState(""),
    [selected, setSelected] = useState(null),
    [worlds, setWorlds] = useState([]);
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
            onCatalog: (w) => {
              if (alive) setWorlds(w);
            },
            onSave: (s) => {
              memory.current = s;
            },
            onVisit,
          });
        } catch (e) {
          console.error(e);
          setError("No pudimos activar el 3D en este navegador.");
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
  return (
    <div className="pl-app pl-universe">
      <main
        ref={host}
        id="universe-scene"
        className="pl-scene"
        aria-label="Universo 3D"
      >
        {!ready && !error && (
          <div className="pl-loading">
            <img src="/assets/parchar-logo-home.png" alt="Parchar" />
          </div>
        )}
      </main>
      <header className="pl-header">
        <a
          href="/creative.html"
          className="pl-icon"
          title="Volver al Muro"
          aria-label="Volver al Muro"
        >
          <ArrowLeft size={22} />
        </a>
        <div className="pl-brand">
          <img src="/assets/parchar-logo-home.png" alt="Parchar" />
          <div>
            <h1>Universo Parchar</h1>
            <span>{selected ? BIOMES[selected.biome].label : "Mundos"}</span>
          </div>
        </div>
      </header>
      {ready && !error && (
        <>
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
          </div>
          <section
            className="pl-world-choice"
            aria-label="Planeta seleccionado"
          >
            <Globe2 size={25} aria-hidden="true" />
            <div>
              <select
                aria-label="Planetas cercanos"
                value={selected?.id || ""}
                onChange={(e) =>
                  engine.current.selectWorld(e.target.value, true)
                }
              >
                {!selected && <option value="">Elegir planeta</option>}
                {worlds.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
              <span>
                {selected
                  ? BIOMES[selected.biome].label
                  : `${worlds.length} mundos cercanos`}
              </span>
            </div>
            <button
              onClick={() => engine.current.visit()}
              disabled={!selected}
              className="pl-enter"
            >
              Entrar
              <ArrowRight size={18} />
            </button>
          </section>
        </>
      )}
      {error && (
        <section className="pl-error" role="alert">
          <h2>El universo no pudo abrirse</h2>
          <p>{error}</p>
          <button onClick={() => location.reload()}>
            <RotateCcw size={18} />
            Reintentar
          </button>
          <a href="/creative.html">Volver al Muro</a>
        </section>
      )}
    </div>
  );
}
