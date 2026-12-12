/* Copyright (c) JOSIDIA. Parchar source attribution. */
export function bubblePlacement(
  anchor,
  width,
  height,
  bubbleWidth,
  bubbleHeight,
) {
  const left = Math.max(
    12,
    Math.min(width - bubbleWidth - 12, anchor.x - bubbleWidth / 2),
  );
  const top = Math.max(
    76,
    Math.min(height - bubbleHeight - 14, anchor.y - bubbleHeight - 20),
  );
  return {
    left,
    top,
    tail: Math.max(22, Math.min(bubbleWidth - 22, anchor.x - left)),
  };
}
