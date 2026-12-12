/* Copyright (c) JOSIDIA. Parchar source attribution. */
import React from "react";
import { SlidersHorizontal } from "lucide-react";
import { CITIES } from "./domain";
import Modal from "./Modal";
export default function AlgorithmTuner({
  filters,
  onChange,
  open,
  setOpen,
  period,
  setPeriod,
  children,
}) {
  return (
    <div className="sw-tuner">
      <button
        type="button"
        className={`sw-icon ${open ? "is-active" : ""}`}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label="Ajustar cercanía y profundidad"
        title="Tu muro"
        onClick={() => setOpen(!open)}
      >
        <SlidersHorizontal size={21} />
      </button>
      {open && (
        <Modal title="Tu muro" onClose={() => setOpen(false)}>
          <div id="sw-filters" className="sw-settings">
            <fieldset>
              <legend>Edición</legend>
              <div
                className="sw-editions"
                role="group"
                aria-label="Edición del muro"
              >
                {[
                  ["morning", "Mañana"],
                  ["night", "Noche"],
                  ["archive", "Joyas"],
                ].map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={period === id}
                    onClick={() => setPeriod(id)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </fieldset>
            <label>
              Municipio
              <select
                aria-label="Municipio"
                value={filters.city}
                onChange={(e) => onChange({ ...filters, city: e.target.value })}
              >
                <option value="">Toda la comunidad</option>
                {CITIES.map((city) => (
                  <option key={city}>{city}</option>
                ))}
              </select>
            </label>
            <label>
              Cercanía{" "}
              <output>
                {!filters.city
                  ? "Comunidad"
                  : filters.reach === 0
                    ? "Mi municipio"
                    : filters.reach === 50
                      ? "Área metropolitana"
                      : "Comunidad"}
              </output>
              <input
                aria-label="Cercanía"
                type="range"
                min="0"
                max="100"
                step="50"
                value={filters.reach}
                disabled={!filters.city}
                onChange={(e) =>
                  onChange({ ...filters, reach: Number(e.target.value) })
                }
              />
            </label>
            <label>
              Profundidad mínima{" "}
              <output>
                {filters.depth === 0 ? "Todas" : `${filters.depth} / 100`}
              </output>
              <input
                aria-label="Profundidad mínima"
                type="range"
                min="0"
                max="100"
                step="25"
                value={filters.depth}
                onChange={(e) =>
                  onChange({ ...filters, depth: Number(e.target.value) })
                }
              />
            </label>
            <button
              type="button"
              className="sw-text-button"
              onClick={() => onChange({ city: "", reach: 100, depth: 0 })}
            >
              Restablecer ajustes
            </button>
            {children}
          </div>
        </Modal>
      )}
    </div>
  );
}
