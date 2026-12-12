/* Copyright (c) JOSIDIA. Parchar source attribution. */
import React, { useRef, useState, useCallback } from "react";
import { LockKeyhole, Maximize2, X } from "lucide-react";
import PrivateChat from "./PrivateChat";

export default function AvatarConversation({
  bubbleRef,
  world,
  context,
  canTalk,
  onBubbleMessage,
  onClose,
  onExpand,
}) {
  const current = useRef(context);
  const [busy, setBusy] = useState(false);
  const updateContext = useCallback((value) => {
    current.current = value;
    setBusy(!!value.busy);
  }, []);
  return (
    <aside
      ref={bubbleRef}
      className="pl-avatar-conversation"
      aria-label={"Vi\u00f1eta privada del avatar"}
    >
      <header>
        <strong>
          <LockKeyhole size={14} />
          Privado
        </strong>
        <button
          className="pl-small-icon"
          title="Abrir conversacion completa"
          aria-label="Abrir conversacion completa"
          disabled={busy}
          onClick={() => onExpand(current.current)}
        >
          <Maximize2 size={17} />
        </button>
        <button
          className="pl-small-icon"
          title="Cerrar conversacion del avatar"
          aria-label="Cerrar conversacion del avatar"
          onClick={onClose}
        >
          <X size={18} />
        </button>
      </header>
      <div className="pl-avatar-chat-body">
        <PrivateChat
          world={world}
          canTalk={canTalk}
          compact
          onBubbleMessage={onBubbleMessage}
          initialThread={context.threadId}
          initialDraft={context.draft}
          initialConsent={context.consent}
          initialRetry={context.retry}
          onContext={updateContext}
        />
      </div>
    </aside>
  );
}
