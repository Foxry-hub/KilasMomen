import type { Slot } from "@/lib/operator-types";

export function resizeSlots(
  slots: Slot[],
  count: number,
  width: number,
  height: number
): Slot[] {
  const next = slots.slice(0, count);
  const slotWidth = Math.min(width, Math.max(40, Math.round(width * 0.22)));
  const slotHeight = Math.min(height, Math.max(40, Math.round(height * 0.22)));
  const stepX = Math.max(40, Math.round(slotWidth * 0.35));
  const stepY = Math.max(40, Math.round(slotHeight * 0.35));
  const offsets = [
    [0, 0],
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
  ];

  while (next.length < count) {
    const position = offsets
      .map(([offsetX, offsetY]) => ({
        x: Math.max(0, Math.min(width - slotWidth, Math.round((width - slotWidth) / 2 + offsetX * stepX))),
        y: Math.max(0, Math.min(height - slotHeight, Math.round((height - slotHeight) / 2 + offsetY * stepY))),
      }))
      .find(({ x, y }) => !next.some((slot) => slot.x === x && slot.y === y));
    if (!position) break;
    next.push({ ...position, w: slotWidth, h: slotHeight, rotation: 0 });
  }

  return next;
}
