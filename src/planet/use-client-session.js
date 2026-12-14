/* Copyright (c) JOSIDIA. Parchar source attribution. */
import { useEffect, useState } from "react";
import { CLIENT_SESSION_EVENT, session } from "./community-api";

const SESSION_KEY = "parchar_client_session";

export default function useClientSession() {
  const [current, setCurrent] = useState(session);

  useEffect(() => {
    const sync = (event) => {
      if (
        event.type === "storage" &&
        event.key &&
        event.key !== SESSION_KEY
      )
        return;
      const next = session();
      setCurrent((previous) =>
        previous.token === next.token &&
        previous.client?.id === next.client?.id &&
        previous.client?.fullName === next.client?.fullName
          ? previous
          : next,
      );
    };
    window.addEventListener("storage", sync);
    window.addEventListener("pageshow", sync);
    window.addEventListener("focus", sync);
    window.addEventListener(CLIENT_SESSION_EVENT, sync);
    sync({ type: "initial" });
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener("pageshow", sync);
      window.removeEventListener("focus", sync);
      window.removeEventListener(CLIENT_SESSION_EVENT, sync);
    };
  }, []);

  return current;
}
