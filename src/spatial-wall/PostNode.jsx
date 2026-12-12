/* Copyright (c) JOSIDIA. Parchar source attribution. */
import React, { useEffect, useRef } from "react";
import {
  ArrowUpRight,
  Clock3,
  MessageCircle,
  Check,
  Quote,
} from "lucide-react";
import { lifeLabel, TOPICS, nodePresentation } from "./domain";
export function Drawing({ post }) {
  const ref = useRef(null);
  useEffect(() => {
    if (ref.current && window.CreativeRender)
      window.CreativeRender.draw(ref.current, post, false);
  }, [post]);
  return (
    <canvas
      ref={ref}
      width="400"
      height="300"
      className="sw-drawing"
      role="img"
      aria-label={`Dibujo de ${post.alias}`}
    />
  );
}
export default function PostNode({
  post,
  visited,
  onOpen,
  list = false,
  now,
  detail = "full",
  scale = 1,
}) {
  const index = Math.max(
      0,
      TOPICS.findIndex((t) => t.id === post.topic),
    ),
    topic = TOPICS[index],
    visual = post.visual || nodePresentation(post);
  return (
    <button
      type="button"
      data-node={post.id}
      data-topic={post.topic}
      data-detail={detail}
      data-visual={visual}
      className={`sw-node sw-node-${visual} ${list ? "sw-node-list" : ""} ${visited ? "sw-node-visited" : ""}`}
      style={{
        ...(list
          ? {}
          : {
              position: "absolute",
              left: post.x,
              top: post.y,
              width: post.width,
              height: post.height,
            }),
        "--island-color": topic.color,
        "--node-scale": scale,
        "--art-x": `${(index % 2) * 100}%`,
        "--art-y": `${Math.floor(index / 2) * 100}%`,
      }}
      onClick={() => onOpen(post)}
      aria-label={`Abrir ${post.title}`}
    >
      <div className="sw-node-meta">
        <span>{post.city || "Comunidad"}</span>
        <span aria-label={visited ? "Explorada" : "Sin explorar"}>
          {visited ? <Check size={17} /> : <ArrowUpRight size={18} />}
        </span>
      </div>
      {visual === "quote" && (
        <Quote className="sw-quote-mark" size={38} aria-hidden="true" />
      )}
      <h3>{post.title}</h3>
      <div className="sw-node-content">
        {post.strokes?.length ? (
          <Drawing post={post} />
        ) : (
          <p className="sw-node-excerpt">{post.text}</p>
        )}
        {visual === "poster" && (
          <span className="sw-node-art" aria-hidden="true" />
        )}
      </div>
      <div className="sw-node-foot">
        <span>{post.alias}</span>
        <span>
          <MessageCircle size={15} />
          {post.contributions
            ? `${post.contributions} participantes`
            : "Conversar"}
        </span>
      </div>
      <div className="sw-node-life">
        <Clock3 size={13} />
        {lifeLabel(post, now)}
      </div>
    </button>
  );
}
