export const minTarget = 1
export const maxTarget = 100
/** How far the finger moves the wheel for one gram, in CSS px. */
export const gramPixels = 15

export const clampTarget = (grams: number) => Math.max(minTarget, Math.min(maxTarget, grams))

/** Grams a flick adds after the finger lifts, by its speed in px per ms. A slow release adds none. */
export const coast = (speed: number) => Math.sign(speed) * Math.max(0, Math.abs(speed) - 0.35) * 16

// Five grams span 75 px. The cells beside a printed number are wider, so the gaps look even.
const cells = [0, 18, 31, 44, 57, 75]
function along(grams: number) {
  const five = Math.floor(grams / 5)
  const rest = grams - five * 5
  const cell = Math.floor(rest)
  return five * 75 + cells[cell] + (cells[cell + 1] - cells[cell]) * (rest - cell)
}

/** How wide the amount is set: 1–9, 10–19 with their narrow 1, 20–99 or 100. */
export const setting = (grams: number) => (grams < 10 ? 0 : grams < 20 ? 1 : grams < 100 ? 2 : 3)

// Half the opening that the amount needs in the scale, as a share of the numeral height.
const openings = [0.553, 0.793, 0.953, 1.193]

export type Mark = { grams: number; offset: number; shown: number }

/** The scale at any position, also between two grams while the wheel turns. */
export function scale(position: number) {
  const below = Math.floor(position)
  const marks: Mark[] = []
  for (let grams = Math.max(minTarget, below - 19); grams <= Math.min(maxTarget, below + 20); grams++) {
    const distance = Math.abs(grams - position)
    // This gram is the amount now. A printed number is wider than a tick and makes way sooner.
    const gone = grams % 5 ? 0.5 : 0.7
    if (distance > gone)
      marks.push({
        grams,
        offset: along(grams) - along(position),
        shown: Math.min(1, (distance - gone) / (1 - gone)),
      })
  }
  const [room, next] = [openings[setting(below)], openings[setting(below + 1)]]
  return { marks, room: room + (next - room) * (position - below) }
}
