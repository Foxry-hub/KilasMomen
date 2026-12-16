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
