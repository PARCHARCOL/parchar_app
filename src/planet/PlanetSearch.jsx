/* Copyright (c) JOSIDIA. Parchar source attribution. */
import React, { useEffect, useState } from "react";
import { ArrowRight, Search } from "lucide-react";
import Modal from "../spatial-wall/Modal";
import { planetApi } from "./community-api";

export default function PlanetSearch({ onClose, onChoose }) {
  const [query, setQuery] = useState(""),
    [result, setResult] = useState(null),
    [pending, setPending] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    setResult(null);
    setError("");
    const text = query.trim();
    setPending(text.length >= 2);
    if (text.length < 2) return;
    const controller = new AbortController();
    let active = true;
    const timer = setTimeout(() => {
      planetApi("/search?q=" + encodeURIComponent(text), {
        signal: controller.signal,
      })
        .then((data) => {
          if (active) setResult(data);
        })
        .catch((e) => {
          if (active && e.name !== "AbortError") setError(e.message);
        })
        .finally(() => {
          if (active) setPending(false);
        });
    }, 350);
    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);
  return (
    <Modal title="Buscar planeta" onClose={onClose}>
      <form
        className="pl-planet-search"
        role="search"
        onSubmit={(e) => e.preventDefault()}
      >
        <label htmlFor="planet-search-query">
          Planeta o nombre publico del dueno
        </label>
        <div>
          <Search size={20} aria-hidden="true" />
          <input
            id="planet-search-query"
            type="search"
            autoFocus
            autoComplete="off"
            placeholder="Nombre o codigo del planeta"
            maxLength={80}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-controls="planet-search-results"
          />
        </div>
      </form>
      <div className="pl-search-status" role="status" aria-live="polite">
        {pending
          ? "Buscando..."
          : result?.items.length === 0
            ? "No encontramos planetas con ese nombre o dueno."
            : result
              ? `${result.items.length} ${result.items.length === 1 ? "planeta encontrado" : "planetas encontrados"}${result.more ? ". Hay mas coincidencias." : "."}`
              : ""}
      </div>
      {error && (
        <p role="alert" className="pl-social-error">
          {error}
        </p>
      )}
      <ul
        id="planet-search-results"
        className="pl-search-results"
        aria-busy={pending}
      >
        {result?.items.map((item) => (
          <li key={item.planetId}>
            <button type="button" onClick={() => onChoose(item.planetId)}>
              <span>
                <strong>{item.name}</strong>
                <small>
                  {item.claimed ? `De ${item.ownerAlias}` : "Disponible"}
                </small>
                <code>{item.planetId}</code>
              </span>
              <ArrowRight size={20} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
