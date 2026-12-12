/* Copyright (c) JOSIDIA. Parchar source attribution. */
import React, {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { ArrowLeft, ArrowRight, Check, CircleHelp, X } from "lucide-react";
import { session } from "./community-api";
import {
  GUIDE_STEPS,
  guideKey,
  readGuide,
  pendingGuide,
  markGuide,
  guidePlacement,
} from "./guide-data";

const GuideContext = createContext(null);
function saved() {
  const key = guideKey(session().client?.id);
  try {
    return { key, seen: readGuide(localStorage, key) };
  } catch {
    return { key, seen: {} };
  }
}
export function GuideProvider({ children }) {
  const [state, setState] = useState(saved);
  const [epoch, setEpoch] = useState(0);
  useEffect(() => {
    try {
      localStorage.setItem(
        state.key,
        JSON.stringify({ format: 1, seen: state.seen }),
      );
    } catch {}
  }, [state]);
  useEffect(() => {
    const changed = (e) => {
      if (
        e.key === "parchar_client_session" ||
        e.key === state.key ||
        e.key === null
      )
        setState(saved());
    };
    window.addEventListener("storage", changed);
    return () => window.removeEventListener("storage", changed);
  }, [state.key]);
  const finish = (steps) =>
    setState((s) =>
      steps.every((t) => s.seen[t.id] >= t.revision)
        ? s
        : { ...s, seen: markGuide(s.seen, steps) },
    );
  const complete = (id) => finish(GUIDE_STEPS.filter((t) => t.id === id));
  const completeScope = (scope) =>
    finish(GUIDE_STEPS.filter((t) => t.scope === scope));
  const skip = () =>
    setState((s) => ({ ...s, seen: markGuide(s.seen, GUIDE_STEPS) }));
  const replay = (scope) => {
    setEpoch((v) => v + 1);
    setState((s) => ({
      ...s,
      seen: Object.fromEntries(
        Object.entries(s.seen).filter(
          ([id]) => !GUIDE_STEPS.some((t) => t.scope === scope && t.id === id),
        ),
      ),
    }));
  };
  return (
    <GuideContext.Provider
      value={{ seen: state.seen, complete, completeScope, skip, replay, epoch }}
    >
      {children}
    </GuideContext.Provider>
  );
}
export const useGuide = () => useContext(GuideContext);

export function GuideReplay({ scope, onOpen, compact = false }) {
  const guide = useGuide();
  if (!guide) return null;
  const label =
    scope === "universe"
      ? "Ver guia del universo"
      : scope === "planet"
        ? "Ver guia del planeta"
        : "Ver guia del muro";
  return (
    <button
      type="button"
      className={compact ? "pl-small-icon" : "pl-text-command"}
      title={label}
      aria-label={label}
      onClick={() => {
        guide.replay(scope);
        onOpen?.();
      }}
    >
      <CircleHelp size={19} />
      {!compact && <span>{label}</span>}
    </button>
  );
}

export function GuideTour({
  scope,
  ready,
  blocked = false,
  rootRef,
  inline = false,
  context = {},
}) {
  const guide = useGuide(),
    card = useRef(null),
    [manual, setManual] = useState(null),
    [placement, setPlacement] = useState(null);
  const eligible = GUIDE_STEPS.filter(
    (s) => s.scope === scope && (!s.when || s.when(context)),
  );
  const pending = guide
    ? pendingGuide(GUIDE_STEPS, guide.seen, scope, context)
    : [];
  const step = eligible.find((s) => s.id === manual) || pending[0];
  const visible = !!(guide && ready && !blocked && step);
  const index = eligible.findIndex((s) => s.id === step?.id);
  const dismiss = () => {
    const parent = inline
      ? card.current?.closest("dialog")
      : rootRef?.current?.parentElement;
    const target = parent?.querySelector(step?.target || "[data-guide-active]");
    const control = target?.matches("button,a,select")
      ? target
      : target?.querySelector("button,a,select");
    guide?.skip();
    setManual(null);
    if (control && !control.disabled) control.focus({ preventScroll: true });
  };
  useEffect(() => {
    if (!visible) return;
    const key = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        dismiss();
      }
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [visible, step?.id, guide?.skip]);
  useEffect(() => setManual(null), [guide?.epoch, blocked]);
  useLayoutEffect(() => {
    setPlacement(null);
    if (!visible) return;
    const parent = inline
      ? card.current?.closest("dialog")
      : rootRef?.current?.parentElement;
    const target = parent?.querySelector(step.target);
    if (!target) return;
    target.setAttribute("data-guide-active", "true");
    const description = "guide-copy-" + scope;
    const prior = target.getAttribute("aria-describedby") || "";
    target.setAttribute(
      "aria-describedby",
      [...new Set([...prior.split(" ").filter(Boolean), description])].join(
        " ",
      ),
    );
    if (inline) {
      const tabs = target.closest(".pl-social-tabs");
      if (tabs) {
        const r = tabs.getBoundingClientRect(),
          t = target.getBoundingClientRect();
        if (t.right > r.right) tabs.scrollLeft += t.right - r.right;
        else if (t.left < r.left) tabs.scrollLeft -= r.left - t.left;
      }
    }
    let frame = 0;
    const measure = () => {
      frame = 0;
      if (!inline && card.current && rootRef.current) {
        const r = rootRef.current.getBoundingClientRect(),
          t = target.getBoundingClientRect();
        // Measure the full copy, not the clipped card, to avoid a resize feedback loop.
        const node = card.current,
          style = getComputedStyle(node);
        const box = (name) => parseFloat(style[name]) || 0;
        const contentHeight = node.querySelector(".pl-guide-copy").scrollHeight;
        const naturalHeight = Math.ceil(
          node.firstElementChild.getBoundingClientRect().height +
            node.lastElementChild.getBoundingClientRect().height +
            contentHeight +
            box("paddingTop") +
            box("paddingBottom") +
            box("borderTopWidth") +
            box("borderBottomWidth") +
            2 * box("rowGap"),
        );
        const next = guidePlacement(r, t, Math.min(naturalHeight, 300));
        setPlacement((p) =>
          JSON.stringify(p) === JSON.stringify(next) ? p : next,
        );
      }
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    const observer =
      typeof ResizeObserver === "function"
        ? new ResizeObserver(schedule)
        : null;
    if (!inline) {
      observer?.observe(rootRef.current);
      observer?.observe(target);
      observer?.observe(card.current);
    }
    window.addEventListener("resize", schedule);
    window.visualViewport?.addEventListener("resize", schedule);
    measure();
    return () => {
      observer?.disconnect();
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("resize", schedule);
      window.visualViewport?.removeEventListener("resize", schedule);
      target.removeAttribute("data-guide-active");
      const remaining = (target.getAttribute("aria-describedby") || "")
        .split(" ")
        .filter((id) => id && id !== description)
        .join(" ");
      if (remaining) target.setAttribute("aria-describedby", remaining);
      else target.removeAttribute("aria-describedby");
    };
  }, [visible, step?.id, scope, inline, rootRef]);
  if (!visible) return null;
  const next = () => {
    guide.complete(step.id);
    setManual(null);
  };
  const content = context.owner && step.ownerText ? step.ownerText : step.text;
  return (
    <div className={inline ? "pl-guide-inline" : "pl-guide-layer"}>
      <section
        ref={card}
        className="pl-guide-card"
        aria-label="Guia del multiverso"
        style={
          inline
            ? undefined
            : { ...placement, visibility: placement ? "visible" : "hidden" }
        }
      >
        <header>
          <span>
            {"Gu\u00eda"} · {index + 1}/{eligible.length}
          </span>
          <button
            type="button"
            aria-label="Omitir guia"
            title="Omitir guia"
            onClick={dismiss}
          >
            <X size={19} />
          </button>
        </header>
        <div
          className="pl-guide-copy"
          id={"guide-copy-" + scope}
          aria-live="polite"
          aria-atomic="true"
        >
          <h2>{step.title}</h2>
          <p>{content}</p>
        </div>
        <footer>
          <button
            type="button"
            aria-label="Paso anterior"
            title="Paso anterior"
            disabled={index === 0}
            onClick={() => setManual(eligible[index - 1].id)}
          >
            <ArrowLeft size={18} />
          </button>
          <button type="button" className="pl-guide-next" onClick={next}>
            {pending.length === 1 && !manual ? "Entendido" : "Siguiente"}
            {pending.length === 1 && !manual ? (
              <Check size={18} />
            ) : (
              <ArrowRight size={18} />
            )}
          </button>
        </footer>
      </section>
    </div>
  );
}
