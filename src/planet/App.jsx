import React, { useEffect, useRef, useState } from "react";
import PlanetView from "./PlanetView";
import UniverseView from "./UniverseView";
import { defaultMapState, worldFromId } from "./worlds";

const fromHash = () =>
  worldFromId(new URLSearchParams(location.hash.slice(1)).get("world"));
export default function App() {
  const [world, setWorld] = useState(fromHash),
    memory = useRef(world ? defaultMapState(world) : null);
  useEffect(() => {
    const back = () => setWorld(fromHash());
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);
  function visit(next) {
    if (!next) return;
    const method = world ? "replaceState" : "pushState";
    history[method](
      {
        parcharWorld: next.id,
        fromUniverse: world ? !!history.state?.fromUniverse : true,
      },
      "",
      `${location.pathname}${location.search}#world=${encodeURIComponent(next.id)}`,
    );
    setWorld(next);
  }
  function leave() {
    if (history.state?.parcharWorld === world.id && history.state?.fromUniverse)
      history.back();
    else {
      history.replaceState(null, "", `${location.pathname}${location.search}`);
      setWorld(null);
    }
  }
  return world ? (
    <PlanetView
      key={world.id}
      world={world}
      onExit={leave}
      onNavigate={(id) => visit(worldFromId(id))}
    />
  ) : (
    <UniverseView memory={memory} onVisit={visit} />
  );
}
