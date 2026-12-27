import { describe, expect, it } from 'vitest'
import { moveTarget, tickOffset } from './ruler'

describe('protein ruler', () => {
  it('moves one gram per tick, with ten grams spanning 38% of the ruler', () => {
    expect(moveTarget(25, tickOffset(148.2, 390))).toBe(35)
    expect(moveTarget(25, tickOffset(-121.6, 320))).toBe(15)
  })
  it('snaps symmetrically and ignores sub-tick jitter', () => {
    expect(tickOffset(8, 390)).toBe(1)
    expect(tickOffset(-8, 390)).toBe(-1)
    expect(tickOffset(7, 390)).toBe(0)
  })
  it('limits the portion to 1–100 whole grams', () => {
    expect(moveTarget(5, -10)).toBe(1)
    expect(moveTarget(96, 10)).toBe(100)
  })
})
