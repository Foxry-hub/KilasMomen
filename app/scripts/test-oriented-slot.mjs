import assert from "node:assert/strict";
import test from "node:test";
import {
  isAxisAlignedBounds,
  isSlotWithinCanvasTolerance,
  orientedSlotBounds,
  orientedSlotRotation,
} from "../src/features/frames/oriented-slot.mjs";

function moments(width, height, degrees) {
  const angle = (degrees * Math.PI) / 180;
  const alongWidth = (width * width) / 12;
  const alongHeight = (height * height) / 12;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return {
    varianceX: alongWidth * cos * cos + alongHeight * sin * sin,
    covariance: (alongWidth - alongHeight) * cos * sin,
    varianceY: alongWidth * sin * sin + alongHeight * cos * cos,
  };
}

test("detects signed rotation for landscape and portrait slots", () => {
  for (const [width, height, degrees] of [[120, 60, 15], [60, 120, -12]]) {
    const { varianceX, covariance, varianceY } = moments(width, height, degrees);
    assert.ok(Math.abs(orientedSlotRotation(varianceX, covariance, varianceY) - degrees) <= 0.6);
  }
});

test("keeps near-square and edge-aligned bounds upright", () => {
  assert.equal(isAxisAlignedBounds(100, 100, 0, 0), true);
  assert.equal(isAxisAlignedBounds(85, 100, 0, 0), true);
  assert.equal(isAxisAlignedBounds(118, 100, 0, 0), true);
  assert.equal(isAxisAlignedBounds(200, 100, 200, 0), true);
  assert.equal(isAxisAlignedBounds(200, 100, 196, 98), false);
  assert.equal(isAxisAlignedBounds(0, 100, 100, 100), false);
});

test("snaps small rotations to zero and clamps larger rotations", () => {
  for (const degrees of [-3, 3]) {
    const { varianceX, covariance, varianceY } = moments(120, 60, degrees);
    assert.equal(orientedSlotRotation(varianceX, covariance, varianceY), 0);
  }
  const { varianceX, covariance, varianceY } = moments(120, 60, 35);
  assert.equal(orientedSlotRotation(varianceX, covariance, varianceY), 20);
});

test("oriented bounds include every component pixel", () => {
  const imageWidth = 32;
  const pixels = new Int32Array(
    Array.from({ length: 20 }, (_, i) => {
      const x = 8 + (i % 5);
      const y = 10 + Math.floor(i / 5);
      return y * imageWidth + x;
    })
  );
  const rotation = 17;
  const bounds = orientedSlotBounds(pixels, pixels.length, imageWidth, rotation);
  const radians = (rotation * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const centerX = bounds.x + bounds.w / 2;
  const centerY = bounds.y + bounds.h / 2;

  for (const index of pixels) {
    const x = index % imageWidth;
    const y = Math.floor(index / imageWidth);
    for (const [cornerX, cornerY] of [
      [x, y],
      [x + 1, y],
      [x, y + 1],
      [x + 1, y + 1],
    ]) {
      const dx = cornerX - centerX;
      const dy = cornerY - centerY;
      const localX = dx * cos + dy * sin;
      const localY = -dx * sin + dy * cos;
      assert.ok(Math.abs(localX) <= bounds.w / 2 + 1e-9);
      assert.ok(Math.abs(localY) <= bounds.h / 2 + 1e-9);
    }
  }
});

test("axis-aligned bounds cover the complete pixel extent", () => {
  const imageWidth = 32;
  const pixels = new Int32Array([7 * imageWidth + 4, 7 * imageWidth + 9, 10 * imageWidth + 4, 10 * imageWidth + 9]);
  const bounds = orientedSlotBounds(pixels, pixels.length, imageWidth, 0);
  assert.deepEqual(bounds, { x: 4, y: 7, w: 6, h: 4, rotation: 0 });
});

test("canvas validation allows up to half of a rotated slot outside", () => {
  assert.equal(isSlotWithinCanvasTolerance({ x: 0, y: 0, w: 20, h: 20 }, 100, 100), true);
  assert.equal(isSlotWithinCanvasTolerance({ x: -10, y: 0, w: 20, h: 20 }, 100, 100), true);
  assert.equal(isSlotWithinCanvasTolerance({ x: -11, y: 0, w: 20, h: 20 }, 100, 100), false);
  assert.equal(
    isSlotWithinCanvasTolerance({ x: -10, y: 20, w: 20, h: 20, rotation: 20 }, 100, 100),
    true
  );
});
