import { describe, expect, it } from 'vitest'
import { clampTarget, coast, scale } from './wheel'

const at = (position: number, grams: number) => scale(position).marks.find((m) => m.grams === grams)

describe('protein wheel', () => {
  it('limits the portion to 1–100 g', () => {
    expect(clampTarget(-5)).toBe(1)
    expect(clampTarget(106)).toBe(100)
  })
  it('coasts 16 g for each px per ms above 0.35, in either direction', () => {
    expect(coast(1.35)).toBeCloseTo(16)
    expect(coast(-0.85)).toBeCloseTo(-8)
    expect(coast(0.35)).toBe(0)
    expect(Math.abs(coast(-0.2))).toBe(0)
  })
  it('leaves out the current gram and prints fives 75 px apart', () => {
    expect(at(25, 25)).toBeUndefined()
    expect(at(25, 20)).toMatchObject({ offset: -75, shown: 1 })
    expect(at(25, 30)).toMatchObject({ offset: 75, shown: 1 })
    expect(at(25, 24)!.offset).toBe(-at(25, 26)!.offset)
  })
  it('ends at 1 and 100 g', () => {
    expect(scale(1).marks[0].grams).toBe(2)
    expect(scale(100).marks.at(-1)!.grams).toBe(99)
  })
  it('fades a mark before it reaches the amount and widens the opening gradually', () => {
    expect(at(23.25, 24)!.shown).toBeCloseTo(0.5)
    expect(at(24.25, 25)!.shown).toBeCloseTo(0.17, 1)
    expect(at(24.5, 25)).toBeUndefined()
    const [one, between, teens, two] = [9, 9.5, 10, 20].map((position) => scale(position).room)
    expect(between).toBeCloseTo((one + teens) / 2)
    expect(teens).toBeGreaterThan(one)
    expect(scale(19).room).toBe(teens)
    expect(two).toBeGreaterThan(teens)
    expect(scale(99).room).toBe(two)
    expect(scale(100).room).toBeGreaterThan(two)
  })
})
