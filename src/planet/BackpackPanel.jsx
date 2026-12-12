/* Copyright (c) JOSIDIA. Parchar source attribution. */
import React, { useState } from "react";
import {
  X,
  Droplets,
  Sprout,
  BrushCleaning,
  Hammer,
  MapPin,
  Flower2,
  TreePine,
  Leaf,
  Apple,
  Lamp,
  Armchair,
  House,
  Shovel,
} from "lucide-react";
import catalog from "../../lib/planet-works";
const { WORKS } = catalog;
const ICONS = {
  tree: TreePine,
  grass: Leaf,
  flowers: Flower2,
  fruit: Apple,
  bench: Armchair,
  lantern: Lamp,
  shelter: House,
  restore: Shovel,
};
export default function BackpackPanel({
  inventory,
  community,
  onClose,
  onCare,
  onWork,
  onPermissions,
  onFocus,
}) {
  const [tab, setTab] = useState("care");
  const bag = inventory?.inventory,
    caps = community?.capabilities || {};
  const sites = [
    ...(community?.workSites || []).map((o, i) => ({
      ...o,
      id: "legacy:" + i,
      type: o.kind === "cultivate" ? "flowers" : "tree",
    })),
    ...(community?.objects || []),
  ];
  const afford = (spec) =>
    bag &&
    inventory.planetId &&
    ["water", "seeds", "materials"].every((k) => bag[k] >= (spec[k] || 0));
  return (
    <section className="pl-care-tray" aria-label="Mochila y labores">
      <header>
        <strong>Mochila</strong>
        <button
          className="pl-small-icon"
          aria-label="Cerrar mochila"
          onClick={onClose}
        >
          <X size={18} />
        </button>
      </header>
      {bag && (
        <>
          <p>
            {bag.water} agua · {bag.seeds} semillas · {bag.materials} materiales
          </p>
          <small>
            Cada día recibes 8 de agua, 6 semillas y 1 material. Las
            recompensas por ayudar se suman.
          </small>
        </>
      )}
      <nav className="pl-bag-tabs" aria-label="Contenido de la mochila">
        {[
          ["care", "Labores"],
          ["seed", "Semillas"],
          ["build", "Construir"],
          ["sites", "En el planeta"],
        ].map(([id, label]) => (
          <button key={id} aria-pressed={tab === id} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </nav>
      {tab === "care" ? (
        <div className="pl-bag-catalog">
          {[
            ["water", "Regar", Droplets, { water: 1 }],
            ["clean", "Limpiar", BrushCleaning, {}],
          ].map(([id, label, Icon, cost]) => (
            <button
              key={id}
              disabled={!caps.care || !afford(cost)}
              aria-label={label}
              onClick={() => onCare(id)}
            >
              <Icon size={24} />
              <strong>{label}</strong>
              <small>{cost.water || 0} agua</small>
            </button>
          ))}
          <button
            disabled={
              !caps.care || community.health >= 100 || !afford(WORKS.restore)
            }
            onClick={() => onWork("restore")}
          >
            <Shovel size={24} />
            <strong>Recuperar suelo</strong>
            <small>2 agua · +25 vitalidad</small>
          </button>
          <label className="pl-bag-vitality">
            Vitalidad {community?.health ?? 100}%
            <meter min="0" max="100" value={community?.health ?? 100} />
          </label>
        </div>
      ) : tab === "sites" ? (
        <ul className="pl-bag-sites">
          {!sites.length && <li>Aun no hay siembras ni construcciones.</li>}
          {sites.map((site, i) => {
            const Icon = ICONS[site.type] || Sprout;
            return (
              <li key={site.id}>
                <Icon size={20} />
                <span>
                  {WORKS[site.type]?.label || "Siembra"} {i + 1}
                </span>
                <button
                  className="pl-small-icon"
                  title="Ver en el planeta"
                  aria-label={`Localizar ${WORKS[site.type]?.label || "siembra"} ${i + 1}`}
                  onClick={() => onFocus(site.normal)}
                >
                  <MapPin size={20} />
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="pl-bag-catalog">
          {Object.entries(WORKS)
            .filter(([, s]) => s.group === tab)
            .map(([type, spec]) => {
              const Icon = ICONS[type] || Hammer;
              return (
                <button
                  key={type}
                  aria-label={spec.label}
                  disabled={
                    !(tab === "build" ? caps.build : caps.care) || !afford(spec)
                  }
                  onClick={() => onWork(type)}
                  title={`${spec.label}: ${spec.water} agua, ${spec.seeds} semillas, ${spec.materials} materiales`}
                >
                  <Icon size={26} />
                  <strong>{spec.label}</strong>
                  <small>
                    {tab === "seed"
                      ? "1 semilla · 1 agua"
                      : `${spec.materials} material${spec.materials > 1 ? "es" : ""}`}
                  </small>
                </button>
              );
            })}
        </div>
      )}
      {!(tab === "build" ? caps.build : caps.care) && (
        <button className="pl-text-command" onClick={onPermissions}>
          Ver permisos del planeta
        </button>
      )}
    </section>
  );
}
