import type { CSSProperties, ReactNode } from 'react'
import { Check, Trash2 } from 'lucide-react'

const outline =
  'M50.0 3.0L62.0 33.4L94.7 35.5L69.5 56.3L77.6 88.0L50.0 70.5L22.4 88.0L30.5 56.3L5.3 35.5L38.0 33.4Z'
// Radians and pixels. Small enough to stay clear of the name and the difference text.
const poses = [
  [-0.3, -16],
  [0.1, 2],
  [-0.12, -9],
  [0.26, -20],
  [-0.2, 0],
  [0.18, -13],
  [0, -5],
]

// The same product always gets the same tilt, so sorting and reloading never turn its star.
export function pose(id: string) {
  let hash = 7
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  const [tilt, shift] = poses[hash % poses.length]
  // An upright star is taller above its center than below. Tilting evens that out.
  const drop = 4 - Math.abs(tilt) * 13
  return { '--tilt': tilt + 'rad', '--shift': shift + 'px', '--drop': drop + 'px' } as CSSProperties
}

type Props = {
  id: string
  starred: boolean
  selected: boolean
  /** Picked while selecting several rows. */
  ticked: boolean
  leads: boolean
  /** Only the first place is taller. A tied leader below it keeps its height as ties come and go. */
  tall: boolean
  children: ReactNode
}

/** The swipe surface: what a drag uncovers, the highlight, the star, the tick and the row's own button. */
export default function ActionRow({ id, starred, selected, ticked, leads, tall, children }: Props) {
  return (
    <div
      className="row"
      data-id={id}
      data-starred={starred ? '' : undefined}
      data-selected={selected ? '' : undefined}
      data-ticked={ticked ? '' : undefined}
      data-leads={leads ? '' : undefined}
      data-tall={tall ? '' : undefined}
    >
      <span className="bin" aria-hidden="true">
        <Trash2 size={26} />
      </span>
      <span className="box" />
      <span className="sky">
        <svg className="star" viewBox="0 0 100 100" aria-hidden="true" style={pose(id)}>
          <path className="halo" d={outline} />
          <path className="shape" d={outline} />
        </svg>
      </span>
      <span className="tick" aria-hidden="true">
        <Check size={17} />
      </span>
      {children}
    </div>
  )
}
