import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import { analyzeFrame } from "../src/features/frames/analyze.ts";

test("detects small transparent slots and sorts them by y then x", async () => {
  const width = 1000;
  const height = 1000;
  const pixels = Buffer.alloc(width * height * 4, 255);

  function makeTransparentRect(x, y, rectWidth, rectHeight) {
    for (let row = y; row < y + rectHeight; row++) {
      for (let col = x; col < x + rectWidth; col++) {
        pixels[(row * width + col) * 4 + 3] = 0;
      }
    }
  }

  makeTransparentRect(400, 100, 90, 90);
  makeTransparentRect(100, 100, 90, 90);
  makeTransparentRect(200, 400, 90, 90);
  makeTransparentRect(700, 500, 39, 260);

  const png = await sharp(pixels, { raw: { width, height, channels: 4 } }).png().toBuffer();
  const result = await analyzeFrame(png);

  assert.deepEqual(
    result.slots.map(({ x, y }) => [x, y]),
    [
      [92, 92],
      [392, 92],
      [192, 392],
    ]
  );
});
