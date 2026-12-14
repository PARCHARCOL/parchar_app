/* Copyright (c) JOSIDIA. Parchar source attribution. */
import React, { useEffect, useRef, useState } from "react";
import {
  Mic,
  MicOff,
  Send,
  ArrowLeft,
  LockKeyhole,
  MessageSquare,
  CornerUpLeft,
} from "lucide-react";
import { planetApi, planetPath, session } from "./community-api";

export default function PrivateChat({
  world,
  canTalk,
  initialThread = "",
  initialDraft = "",
  initialConsent = false,
  initialRetry = null,
  compact = false,
  onAvatarChat,
  onBubbleMessage,
  onContext,
}) {
  const [data, setData] = useState(null),
    [thread, setThread] = useState(initialThread || ""),
    [draft, setDraft] = useState(initialDraft),
    [error, setError] = useState(""),
    [sending, setSending] = useState(false),
    [listening, setListening] = useState(false),
    [consent, setConsent] = useState(initialConsent),
    [before, setBefore] = useState(""),
    [contactsBefore, setContactsBefore] = useState(""),
    [sessionChanged, setSessionChanged] = useState(false);
  const [composing, setComposing] = useState(!compact || !!initialDraft);
  const recognition = useRef(null),
    alive = useRef(true),
    drafts = useRef(
      new Map([[String(world.id) + ":" + (initialThread || ""), initialDraft]]),
    ),
    retry = useRef(initialRetry),
    firstKey = useRef(true),
    token = useRef(session().token),
    lastMessage = useRef(null),
    bubbleCallback = useRef(onBubbleMessage);
  bubbleCallback.current = onBubbleMessage;
  function stopMic() {
    const mic = recognition.current;
    recognition.current = null;
    try {
      mic?.abort();
    } catch {}
  }
  function validSession() {
    if (session().token === token.current) return true;
    stopMic();
    drafts.current.clear();
    setData(null);
    setDraft("");
    setSessionChanged(true);
    return false;
  }
  const supported =
    typeof window !== "undefined" &&
    !!(window.SpeechRecognition || window.webkitSpeechRecognition);
  const key = String(world.id) + ":" + thread,
    activeThread = thread || data?.threadId || "",
    path = planetPath(world.id) + "/dialogue";
  useEffect(() => {
    onContext?.({
      threadId: thread || data?.threadId || "",
      draft,
      consent,
      retry: retry.current,
      busy: sending,
    });
  }, [thread, draft, consent, data?.threadId, sending, onContext]);
  useEffect(() => {
    alive.current = true;
    const changed = () => {
      validSession();
    };
    window.addEventListener("storage", changed);
    window.addEventListener("parchar:client-session-change", changed);
    window.addEventListener("pageshow", changed);
    window.addEventListener("focus", changed);
    return () => {
      alive.current = false;
      stopMic();
      window.removeEventListener("storage", changed);
      window.removeEventListener("parchar:client-session-change", changed);
      window.removeEventListener("pageshow", changed);
      window.removeEventListener("focus", changed);
    };
  }, []);
  useEffect(() => {
    if (!canTalk || sessionChanged) return;
    let active = true,
      timer,
      controller,
      generation = 0;
    async function load() {
      if (!active || document.hidden || !validSession()) return;
      const sequence = ++generation;
      controller = new AbortController();
      const query = new URLSearchParams();
      if (activeThread) query.set("thread", activeThread);
      if (before) query.set("before", before);
      if (contactsBefore) query.set("contactsBefore", contactsBefore);
      try {
        const next = await planetApi(path + "?" + query, {
          signal: controller.signal,
        });
        if (active && sequence === generation) {
          if (!validSession()) return;
          const latest = next.items?.slice(-1)[0] || null;
          if (lastMessage.current === null) lastMessage.current = latest?.id || "";
          else if (latest && latest.id !== lastMessage.current && !before) {
            lastMessage.current = latest.id;
            if (!latest.mine)
              bubbleCallback.current?.({
                presenceId: next.counterpartPresenceId,
                text: latest.text,
              });
          }
          setData(next);
          setError("");
        }
      } catch (e) {
        if (active && sequence === generation && e.name !== "AbortError")
          setError(e.message);
      } finally {
        if (
          active &&
          sequence === generation &&
          !document.hidden &&
          !before &&
          !contactsBefore
        )
          timer = setTimeout(
            load,
            activeThread ? 1700 + Math.random() * 350 : 8000 + Math.random() * 1000,
          );
      }
    }
    const visible = () => {
      generation++;
      clearTimeout(timer);
      controller?.abort();
      if (!document.hidden) load();
    };
    load();
    document.addEventListener("visibilitychange", visible);
    return () => {
      active = false;
      clearTimeout(timer);
      controller?.abort();
      document.removeEventListener("visibilitychange", visible);
    };
  }, [path, thread, activeThread, canTalk, before, contactsBefore, sessionChanged]);
  useEffect(() => {
    stopMic();
    setListening(false);
    setDraft(drafts.current.get(key) || "");
    lastMessage.current = null;
    if (!firstKey.current) retry.current = null;
    firstKey.current = false;
  }, [key]);
  function change(value) {
    const next = value.slice(0, 800);
    setDraft(next);
    drafts.current.set(key, next);
    if (drafts.current.size > 16)
      drafts.current.delete(drafts.current.keys().next().value);
    retry.current = null;
  }
  async function send(e) {
    e.preventDefault();
    if (sending || !draft.trim() || !validSession()) return;
    stopMic();
    setListening(false);
    setSending(true);
    setError("");
    const text = draft.trim(),
      request =
        retry.current?.text === text
          ? retry.current
          : { text, requestId: crypto.randomUUID() };
    retry.current = request;
    try {
      const result = await planetApi(path, {
        method: "POST",
        body: JSON.stringify({
          ...request,
          threadId: thread || null,
          processingConsent: consent,
        }),
      });
      if (!alive.current || !validSession()) return;
      change("");
      const next = await planetApi(
        path +
          "?thread=" +
          encodeURIComponent(result.threadId || data?.threadId || thread),
      );
      if (alive.current && validSession()) {
        setData(next);
        lastMessage.current = next.items?.slice(-1)[0]?.id || "";
        bubbleCallback.current?.({ presenceId: null, text });
        if (compact) setComposing(false);
      }
    } catch (e) {
      if (alive.current) setError(e.message);
    } finally {
      if (alive.current) setSending(false);
    }
  }
  function dictate() {
    if (!validSession()) return;
    if (listening) {
      recognition.current?.stop();
      return;
    }
    const Recognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) return;
    const mic = new Recognition(),
      base = draft;
    recognition.current = mic;
    mic.lang = "es-CO";
    mic.interimResults = true;
    mic.continuous = false;
    mic.onstart = () => {
      if (alive.current && recognition.current === mic) setListening(true);
    };
    mic.onresult = (event) => {
      if (!alive.current || recognition.current !== mic) return;
      let text = "";
      for (let i = 0; i < event.results.length; i++)
        text += event.results[i][0].transcript + " ";
      change((base ? base + " " : "") + text.trim());
    };
    mic.onerror = (event) => {
      if (alive.current && recognition.current === mic) {
        setListening(false);
        if (event.error !== "aborted")
          setError(
            "No pudimos activar el dictado. Puedes escribir o usar el microfono del teclado.",
          );
      }
    };
    mic.onend = () => {
      if (alive.current && recognition.current === mic) setListening(false);
    };
    try {
      mic.start();
    } catch {
      setError("El dictado no esta disponible. Puedes escribir el mensaje.");
    }
  }
  if (sessionChanged)
    return (
      <p>
        La sesion cambio. Cierra esta ventana y vuelve a abrir la conversacion.
      </p>
    );
  if (!canTalk)
    return (
      <p>Solicita autorizacion al propietario para conversar en privado.</p>
    );
  return (
    <section
      className={"pl-private-chat" + (compact ? " is-compact" : "")}
      aria-label="Conversacion privada"
    >
      <p className="pl-chat-privacy">
        <LockKeyhole size={16} />
        {data?.owner
          ? "Solo tu y el visitante autorizado, no el muro publico."
          : "Solo tu y el propietario, no el muro publico."}
      </p>
      {error && <p role="alert">{error}</p>}
      {!data && !error && <p role="status">Abriendo conversacion</p>}
      {data?.owner && !thread ? (
        <div className="pl-chat-contacts">
          {!data.threads.length && <p>Aun no hay conversaciones privadas.</p>}
          {data.threads.map((t) => (
            <button
              key={t.id}
              onClick={() => {
                setData(null);
                setBefore("");
                setThread(t.id);
              }}
            >
              <span>{t.alias}</span>
              <time dateTime={t.last_at}>
                {new Date(t.last_at).toLocaleDateString("es-CO")}
              </time>
            </button>
          ))}
          {data.nextContacts && (
            <button onClick={() => setContactsBefore(data.nextContacts)}>
              Conversaciones anteriores
            </button>
          )}
          {contactsBefore && (
            <button onClick={() => setContactsBefore("")}>
              Conversaciones recientes
            </button>
          )}
        </div>
      ) : (
        data && (
          <>
            {onAvatarChat && !compact && (
              <button
                className="pl-text-command"
                disabled={sending}
                onClick={() =>
                  onAvatarChat({
                    threadId: thread || data.threadId || "",
                    draft,
                    consent,
                    retry: retry.current,
                  })
                }
              >
                <MessageSquare size={18} />
                Ver sobre mi avatar
              </button>
            )}
            {data.owner && !compact && (
              <button
                className="pl-text-command"
                onClick={() => {
                  setData(null);
                  setThread("");
                }}
              >
                <ArrowLeft size={17} />
                Conversaciones
              </button>
            )}
            <ol
              className="pl-chat-history"
              aria-label="Mensajes privados"
              aria-live={compact ? "polite" : undefined}
            >
              {(compact ? data.items.slice(-1) : data.items).map((m) => (
                <li key={m.id} className={m.mine ? "is-mine" : ""}>
                  {compact && (
                    <strong>
                      {m.mine ? "Yo" : data.owner ? "Visitante" : "Propietario"}
                    </strong>
                  )}
                  <span aria-label={compact ? m.text : undefined}>
                    {compact && m.text.length > 150
                      ? m.text.slice(0, 150) + "..."
                      : m.text}
                  </span>
                  <time dateTime={m.createdAt}>
                    {new Date(m.createdAt).toLocaleTimeString("es-CO", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </time>
                </li>
              ))}
            </ol>
            {data.nextBefore && !compact && (
              <button
                className="pl-text-command"
                onClick={() => setBefore(data.nextBefore)}
              >
                Mensajes anteriores
              </button>
            )}
            {before && (
              <button className="pl-text-command" onClick={() => setBefore("")}>
                Volver a mensajes recientes
              </button>
            )}
            {compact && !composing ? (
              <button
                type="button"
                className="pl-chat-reply"
                onClick={() => setComposing(true)}
              >
                <CornerUpLeft size={17} />
                {data.items.length ? "Responder" : "Escribir mensaje"}
              </button>
            ) : (
              <form onSubmit={send}>
                <label>
                  {!compact && "Mensaje privado"}
                  <textarea
                    aria-label="Mensaje privado"
                    placeholder={compact ? "Mensaje privado" : undefined}
                    value={draft}
                    onChange={(e) => change(e.target.value)}
                    maxLength={800}
                    rows={compact ? 1 : 3}
                    disabled={sending || listening}
                  />
                </label>
                <div className="pl-chat-tools">
                  {supported && (
                    <button
                      type="button"
                      className="pl-icon"
                      aria-label={
                        listening ? "Detener dictado" : "Dictar mensaje"
                      }
                      title={
                        listening
                          ? "Detener dictado"
                          : "Dictar con el navegador"
                      }
                      aria-pressed={listening}
                      disabled={sending}
                      onClick={dictate}
                    >
                      {listening ? <MicOff size={21} /> : <Mic size={21} />}
                    </button>
                  )}
                  <span role="status">
                    {listening
                      ? "Escuchando; revisa antes de enviar"
                      : `${draft.length}/800`}
                  </span>
                  <button
                    type="submit"
                    className="pl-social-primary"
                    disabled={sending || listening || !draft.trim() || !consent}
                  >
                    <Send size={18} />
                    {sending ? "Enviando" : "Enviar"}
                  </button>
                </div>
                {!supported && !compact && (
                  <small>
                    Puedes dictar con el microfono del teclado de tu telefono.
                  </small>
                )}
                {supported && !compact && (
                  <small>
                    El navegador gestiona el dictado y puede procesar tu voz con
                    su proveedor. Parchar recibe solo el texto que envies.
                  </small>
                )}
                {(!compact || !consent) && (
                  <label className="pl-consent">
                    <input
                      type="checkbox"
                      checked={consent}
                      onChange={(e) => setConsent(e.target.checked)}
                    />
                    Autorizo revisar este texto con OpenAI antes de entregarlo.
                    No se envia audio a Parchar.
                  </label>
                )}
              </form>
            )}
          </>
        )
      )}
    </section>
  );
}
