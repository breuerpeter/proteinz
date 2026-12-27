export const minTarget = 1
export const maxTarget = 100
export const tickPercent = 3.8

// Measure from the gesture origin. Sampling frequency must not change the result.
export function tickOffset(pixels: number, width: number) {
  const count = Math.round((Math.abs(pixels) * 100) / (width * tickPercent))
  return count && pixels < 0 ? -count : count
}

export function moveTarget(start: number, ticks: number) {
  return Math.max(minTarget, Math.min(maxTarget, start + ticks))
}
