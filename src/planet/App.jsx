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
    history.pushState(
      { parcharWorld: next.id },
      "",
      `${location.pathname}${location.search}#world=${encodeURIComponent(next.id)}`,
    );
    setWorld(next);
  }
  function leave() {
    if (history.state?.parcharWorld === world.id) history.back();
    else {
      history.replaceState(null, "", `${location.pathname}${location.search}`);
      setWorld(null);
    }
  }
  return world ? (
    <PlanetView key={world.id} world={world} onExit={leave} />
  ) : (
    <UniverseView memory={memory} onVisit={visit} />
  );
}
