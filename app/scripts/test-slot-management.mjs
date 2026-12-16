import assert from "node:assert/strict";
import test from "node:test";
import { resizeSlots } from "../src/features/frames/slot-editor.ts";

test("adds visible centered slots and trims from the end", () => {
  const original = [{ x: 10, y: 20, w: 80, h: 120, rotation: 0 }];
  const grown = resizeSlots(original, 4, 1000, 1500);

  assert.equal(grown.length, 4);
  assert.deepEqual(grown[0], original[0]);
  for (const slot of grown.slice(1)) {
    assert.ok(slot.x > 0 && slot.y > 0);
    assert.ok(slot.x + slot.w <= 1000 && slot.y + slot.h <= 1500);
    assert.ok(Math.abs(slot.x + slot.w / 2 - 500) < 300);
    assert.ok(Math.abs(slot.y + slot.h / 2 - 750) < 450);
  }
  assert.equal(new Set(grown.map(({ x, y }) => `${x},${y}`)).size, grown.length);
  assert.deepEqual(resizeSlots(grown, 2, 1000, 1500), grown.slice(0, 2));
});
