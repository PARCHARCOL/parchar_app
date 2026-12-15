/* Copyright (c) JOSIDIA. Parchar source attribution. */
import React, { useEffect, useRef, useState } from "react";
import PlanetView from "./PlanetView";
import UniverseView from "./UniverseView";
import { defaultMapState, worldFromId } from "./worlds";
import { announceJourney } from "./travel-api";
import rules from "../../lib/planet-travel-rules";
import { bindPlanetViewport } from "./viewport";

const fromHash = () =>
  worldFromId(new URLSearchParams(location.hash.slice(1)).get("world"));
export default function App() {
  const [world, setWorld] = useState(fromHash),
    [journey, setJourney] = useState(null),
    [landedWorldId, setLandedWorldId] = useState(() => fromHash()?.id || null),
    [sharingFailed, setSharingFailed] = useState(false),
    lastWorld = useRef(world),
    activeJourney = useRef(null),
    report = useRef(null),
    memory = useRef(world ? defaultMapState(world) : null);
  useEffect(() => bindPlanetViewport(document.body, window), []);
  useEffect(() => {
    const back = () => {
      report.current?.();
      report.current = null;
      activeJourney.current = null;
      setJourney(null);
      const next = fromHash();
      if (next) lastWorld.current = next;
      setLandedWorldId(next?.id || null);
      setWorld(next);
    };
    window.addEventListener("popstate", back);
    return () => {
      window.removeEventListener("popstate", back);
      report.current?.();
    };
  }, []);
  function commit(next, route) {
    history[route.method](
      {
        parcharWorld: next.id,
        fromUniverse: route.fromUniverse,
      },
      "",
      `${location.pathname}${location.search}#world=${encodeURIComponent(next.id)}`,
    );
    lastWorld.current = next;
    setLandedWorldId(next.id);
    setWorld(next);
  }
  function visit(next, direct = false) {
    if (!next || activeJourney.current) return;
    const route = {
      method: world ? "replaceState" : "pushState",
      fromUniverse: world ? !!history.state?.fromUniverse : true,
    };
    const from = world || lastWorld.current;
    if (direct || !from || from.id === next.id) return commit(next, route);
    const trip = {
      id: crypto.randomUUID(),
      from,
      to: next,
      route,
      duration: rules.travelDuration(
        Math.hypot(next.x - from.x, next.z - from.z),
        matchMedia("(prefers-reduced-motion: reduce)").matches,
      ),
    };
    activeJourney.current = trip;
    setSharingFailed(false);
    setJourney(trip);
    setWorld(null);
  }
  function started(trip) {
    if (activeJourney.current?.id !== trip.id || report.current) return;
    report.current = announceJourney(trip, () => {
      if (activeJourney.current?.id === trip.id) setSharingFailed(true);
    });
  }
  function arrive(id) {
    const trip = activeJourney.current;
    if (trip?.id !== id) return;
    report.current?.();
    report.current = null;
    activeJourney.current = null;
    setJourney(null);
    commit(trip.to, trip.route);
  }
  function cancelJourney(id) {
    if (activeJourney.current?.id !== id) return;
    report.current?.();
    report.current = null;
    activeJourney.current = null;
    setJourney(null);
    setSharingFailed(false);
  }
  function leave() {
    lastWorld.current = world;
    if (history.state?.parcharWorld === world.id && history.state?.fromUniverse)
      history.back();
    else {
      history.replaceState(null, "", `${location.pathname}${location.search}`);
      setLandedWorldId(null);
      setWorld(null);
    }
  }
  return world ? (
    <PlanetView
      key={world.id}
      world={world}
      landed={landedWorldId === world.id}
      onExit={leave}
      onNavigate={(id) => visit(worldFromId(id))}
    />
  ) : (
    <UniverseView
      memory={memory}
      onVisit={visit}
      journey={journey}
      onJourneyStart={started}
      onArrival={arrive}
      onCancelJourney={cancelJourney}
      sharingFailed={sharingFailed}
    />
  );
}
