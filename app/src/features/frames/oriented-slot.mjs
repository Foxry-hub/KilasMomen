/**
 * @param {number} width
 * @param {number} height
 * @param {number} horizontalEdgePixels
 * @param {number} verticalEdgePixels
 */
export function isAxisAlignedBounds(width, height, horizontalEdgePixels, verticalEdgePixels) {
  if (width <= 0 || height <= 0) return false;
  const ratio = width / height;
  return (
    (ratio >= 0.85 && ratio <= 1.18) ||
    horizontalEdgePixels / (2 * width) >= 0.5 ||
    verticalEdgePixels / (2 * height) >= 0.5
  );
}

/**
 * @param {number} varianceX
 * @param {number} covariance
 * @param {number} varianceY
 */
export function orientedSlotRotation(varianceX, covariance, varianceY) {
  const principalDegrees = (0.5 * Math.atan2(2 * covariance, varianceX - varianceY) * 180) / Math.PI;
  const verticalMajor = Math.abs(principalDegrees) > 45;
  let rotation = principalDegrees - (verticalMajor ? Math.sign(principalDegrees) * 90 : 0);
  rotation = Math.max(-20, Math.min(20, rotation));
  if (Math.abs(rotation) <= 3) rotation = 0;
  return Number(rotation.toFixed(1));
}

/**
 * Bounds every pixel square in the component in the selected rotated coordinate system.
 * @param {Int32Array} pixelIndices
 * @param {number} pixelCount
 * @param {number} imageWidth
 * @param {number} rotation
 */
export function orientedSlotBounds(pixelIndices, pixelCount, imageWidth, rotation) {
  const angle = (rotation * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  let minLocalX = Infinity;
  let minLocalY = Infinity;
  let maxLocalX = -Infinity;
  let maxLocalY = -Infinity;

  for (let i = 0; i < pixelCount; i++) {
    const index = pixelIndices[i];
    const x = index % imageWidth + 0.5;
    const y = Math.floor(index / imageWidth) + 0.5;
    const localX = x * cos + y * sin;
    const localY = -x * sin + y * cos;
    minLocalX = Math.min(minLocalX, localX);
    minLocalY = Math.min(minLocalY, localY);
    maxLocalX = Math.max(maxLocalX, localX);
    maxLocalY = Math.max(maxLocalY, localY);
  }

  const pixelRadius = (Math.abs(cos) + Math.abs(sin)) / 2;
  minLocalX -= pixelRadius;
  minLocalY -= pixelRadius;
  maxLocalX += pixelRadius;
  maxLocalY += pixelRadius;
  const w = Math.max(1, Math.ceil(maxLocalX - minLocalX));
  const h = Math.max(1, Math.ceil(maxLocalY - minLocalY));
  const centerLocalX = (minLocalX + maxLocalX) / 2;
  const centerLocalY = (minLocalY + maxLocalY) / 2;
  const centerX = centerLocalX * cos - centerLocalY * sin;
  const centerY = centerLocalX * sin + centerLocalY * cos;
  return {
    x: centerX - w / 2,
    y: centerY - h / 2,
    w,
    h,
    rotation,
  };
}

/**
 * @param {{x: number, y: number, w: number, h: number, rotation?: number}} slot
 * @param {number} width
 * @param {number} height
 */
export function isSlotWithinCanvasTolerance(slot, width, height) {
  if (slot.w <= 0 || slot.h <= 0 || width <= 0 || height <= 0) return false;
  const radians = ((slot.rotation ?? 0) * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const centerX = slot.x + slot.w / 2;
  const centerY = slot.y + slot.h / 2;
  let polygon = [
    [-slot.w / 2, -slot.h / 2],
    [slot.w / 2, -slot.h / 2],
    [slot.w / 2, slot.h / 2],
    [-slot.w / 2, slot.h / 2],
  ].map(([x, y]) => ({
    x: centerX + x * cos - y * sin,
    y: centerY + x * sin + y * cos,
  }));

  const clip = (axis, boundary, keepGreater) => {
    const clipped = [];
    for (let i = 0; i < polygon.length; i++) {
      const start = polygon[(i + polygon.length - 1) % polygon.length];
      const end = polygon[i];
      const startInside = keepGreater ? start[axis] >= boundary : start[axis] <= boundary;
      const endInside = keepGreater ? end[axis] >= boundary : end[axis] <= boundary;
      if (startInside !== endInside) {
        const ratio = (boundary - start[axis]) / (end[axis] - start[axis]);
        clipped.push({
          x: start.x + ratio * (end.x - start.x),
          y: start.y + ratio * (end.y - start.y),
        });
      }
      if (endInside) clipped.push(end);
    }
    polygon = clipped;
  };

  clip("x", 0, true);
  clip("x", width, false);
  clip("y", 0, true);
  clip("y", height, false);
  if (polygon.length < 3) return false;

  let twiceArea = 0;
  for (let i = 0; i < polygon.length; i++) {
    const current = polygon[i];
    const next = polygon[(i + 1) % polygon.length];
    twiceArea += current.x * next.y - next.x * current.y;
  }
  return Math.abs(twiceArea) / (2 * slot.w * slot.h) >= 0.5 - 1e-9;
}
