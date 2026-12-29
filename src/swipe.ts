import { useEffect, useEffectEvent, type RefObject } from 'react'

const starAt = 76
const holdFor = 500
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

type Gesture = {
  row: HTMLElement
  id: number
  x: number
  y: number
  /** Distance past the lock, and where the star currently is. */
  dx: number
  star: number
  active: boolean
}

function parts(row: HTMLElement) {
  return {
    star: row.querySelector<HTMLElement>('.star')!,
    layers: row.querySelectorAll<HTMLElement>('.box, .sky, .ranked'),
    text: row.querySelectorAll<HTMLElement>('.identity, .numbers'),
  }
}
const length = (el: Element, property: 'left' | 'width') => parseFloat(getComputedStyle(el)[property]) || 0

// A star rolls like a wheel. Its turn follows from the distance it still has to travel.
function roll(star: HTMLElement, dx: number, scale = 1) {
  const tilt = parseFloat(star.style.getPropertyValue('--tilt')) || 0
  const turn = dx / (length(star, 'width') / 2 || 60) + tilt
  return `translateX(${dx}px) rotate(${turn}rad) scale(${scale})`
}

function place(row: HTMLElement, dx: number) {
  const { star, layers, text } = parts(row)
  const width = row.clientWidth
  const starred = row.hasAttribute('data-starred')
  const right = dx > 0
  const armed = right ? dx >= starAt : -dx >= width * 0.4
  if (armed && !row.hasAttribute('data-armed')) navigator.vibrate?.(8)
  row.dataset.side = right ? 'right' : 'left'
  row.toggleAttribute('data-armed', armed)
  // Past the threshold the row resists, so a longer drag feels finished.
  const eased = right ? Math.min(dx, starAt + 12) + Math.max(0, dx - starAt - 12) * 0.25 : 0
  for (const el of text) el.style.transform = right ? `translateX(${eased}px)` : ''
  for (const el of layers) el.style.transform = dx < 0 ? `translateX(${dx}px)` : ''
  row.querySelector<HTMLElement>('.bin')!.style.left = Math.max(0, width + dx - 24) + 'px'
  if (!right) return 0
  const size = length(star, 'width')
  const home = length(star, 'left')
  const x = starred
    ? eased * 1.1
    : -size / 2 -
      14 +
      (Math.min(home, 50) + size / 2 + 14) * Math.min(1, dx / starAt) +
      Math.max(0, eased - starAt) -
      home
  star.style.transform = roll(star, x, armed ? 1.08 : 1)
  return x
}

function settle(row: HTMLElement) {
  const { layers, text } = parts(row)
  row.removeAttribute('data-armed')
  const closed = () => {
    if (row.dataset.side === 'left') delete row.dataset.side
  }
  if (calm()) closed()
  else setTimeout(closed, 330)
  for (const el of [...layers, ...text]) {
    const from = el.style.transform
    el.style.transform = ''
    if (from && !calm())
      el.animate([{ transform: from }, { transform: 'none' }], {
        duration: 340,
        easing: 'cubic-bezier(.2,1.25,.4,1)',
      })
  }
}

function burst(row: HTMLElement, x: number) {
  for (let i = 0; i < 12; i++) {
    const spark = row.querySelector('.star')!.cloneNode(true) as SVGElement
    spark.setAttribute('class', 'spark')
    spark.setAttribute('style', `left:${x}px`)
    row.append(spark)
    const angle = (i / 12) * 2 * Math.PI + 0.3
    const reach = 52 + ((i * 37) % 34)
    const at = (far: number, drop: number, turn: number, scale: number) =>
      `translate(${Math.cos(angle) * reach * far}px, ${Math.sin(angle) * reach * 0.8 + drop}px) rotate(${turn + i * 20}deg) scale(${scale})`
    spark.animate(
      [
        { transform: 'scale(.2)', opacity: 1 },
        { transform: at(1, 0, 90, 0.55 + ((i * 53) % 60) / 100), opacity: 1, offset: 0.55 },
        { transform: at(1.15, 16, 150, 0), opacity: 0.6 },
      ],
      { duration: 720, easing: 'cubic-bezier(.1,.8,.3,1)' },
    ).onfinish = () => spark.remove()
  }
}

function rollIn(row: HTMLElement, from: number) {
  const { star } = parts(row)
  const sky = star.parentElement!
  delete row.dataset.side
  star.style.transform = ''
  if (calm()) return
  // A second star above the highlight carries the flash. The first one keeps the row's own color.
  const flash = sky.cloneNode(true) as HTMLElement
  flash.classList.add('flash')
  sky.after(flash)
  flash.animate([{ opacity: 1 }, { opacity: 1, offset: 0.45 }, { opacity: 0 }], {
    duration: 950,
    fill: 'forwards',
  }).onfinish = () => flash.remove()
  for (const el of [star, flash.firstElementChild!])
    el.animate(
      [
        { transform: roll(star, from, 1.08) },
        { transform: roll(star, 0, 1.24), offset: 0.5 },
        { transform: roll(star, 0, 0.94), offset: 0.76 },
        { transform: roll(star, 0) },
      ],
      { duration: 620, easing: 'cubic-bezier(.3,.1,.3,1)' },
    )
  setTimeout(() => row.isConnected && burst(row, length(star, 'left')), 200)
}

function rollOut(row: HTMLElement, from: number) {
  const { star } = parts(row)
  const far = row.clientWidth - length(star, 'left') + length(star, 'width') / 2 + 20
  const end = () => {
    delete row.dataset.side
    star.style.transform = ''
  }
  if (calm()) return end()
  star.animate([{ transform: roll(star, from) }, { transform: roll(star, far) }], {
    duration: 430,
    easing: 'cubic-bezier(.45,.05,.8,.6)',
  }).onfinish = end
}

function cancel(row: HTMLElement, from: number) {
  const { star } = parts(row)
  settle(row)
  star.style.transform = ''
  if (row.dataset.side !== 'right') return
  const end = () => delete row.dataset.side
  if (calm()) return void end()
  const away = row.hasAttribute('data-starred') ? 0 : -length(star, 'left') - length(star, 'width') / 2 - 14
  star.animate([{ transform: roll(star, from) }, { transform: roll(star, away) }], {
    duration: 300,
    easing: 'cubic-bezier(.2,.8,.3,1)',
  }).onfinish = end
}

function flyOut(row: HTMLElement, remove: () => void) {
  row.querySelector<HTMLElement>('.bin')!.style.left = '0'
  if (calm()) return remove()
  let last: Animation | undefined
  for (const el of parts(row).layers)
    last = el.animate([{ transform: el.style.transform }, { transform: 'translateX(-108%)' }], {
      duration: 190,
      easing: 'cubic-bezier(.4,0,.9,.6)',
      fill: 'forwards',
    })
  last!.onfinish = remove
}

type Actions = {
  star: (id: string, on: boolean) => void
  remove: (ids: string[]) => void
  ticked?: string[]
  tick: (ids?: string[]) => void
}

/**
 * Swipe right to star or unstar, left to delete. Both act on release and only on the swiped row.
 * Holding a row ticks it and starts selecting several. Until that ends, rows only take taps.
 * Gesture state lives in attributes that React does not set, so rendering cannot interrupt a drag.
 */
export function useSwipe(list: RefObject<HTMLElement | null>, actions: Actions) {
  const star = useEffectEvent(actions.star)
  const remove = useEffectEvent(actions.remove)
  const tick = useEffectEvent(actions.tick)
  const selecting = useEffectEvent(() => !!actions.ticked)
  useEffect(() => {
    const el = list.current!
    const abort = new AbortController()
    const { signal } = abort
    let gesture: Gesture | undefined
    let timer = 0
    // The click that ends a mouse drag or a hold must not reach the row.
    let handled = false

    function down(e: PointerEvent) {
      handled = false
      const row = (e.target as Element).closest<HTMLElement>('.row')
      if (!row || !e.isPrimary || e.button) return
      gesture = { row, id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, star: 0, active: false }
      if (selecting()) return
      timer = window.setTimeout(() => {
        gesture = undefined
        handled = true
        navigator.vibrate?.(8)
        tick([row.dataset.id!])
      }, holdFor)
    }
    function move(e: PointerEvent) {
      if (gesture?.id !== e.pointerId) return
      const dx = e.clientX - gesture.x
      const dy = Math.abs(e.clientY - gesture.y)
      if (!gesture.active) {
        if (Math.max(Math.abs(dx), dy) < 8) return
        clearTimeout(timer)
        handled = true
        if (selecting() || Math.abs(dx) <= dy * 1.3) {
          gesture = undefined
          return
        }
        gesture.active = true
        gesture.x += Math.sign(dx) * 8
        el.setPointerCapture(e.pointerId)
      }
      gesture.dx = e.clientX - gesture.x
      gesture.star = place(gesture.row, gesture.dx)
    }
    function up(e: PointerEvent) {
      if (gesture?.id !== e.pointerId) return
      const { row, active, dx, star: from } = gesture
      gesture = undefined
      clearTimeout(timer)
      if (!active) return
      if (!row.hasAttribute('data-armed')) return cancel(row, from)
      const id = row.dataset.id!
      if (dx < 0) return flyOut(row, () => remove([id]))
      const on = !row.hasAttribute('data-starred')
      settle(row)
      row.toggleAttribute('data-starred', on)
      if (on) rollIn(row, from)
      else rollOut(row, from)
      star(id, on)
    }
    function drop(e: PointerEvent) {
      if (gesture?.id !== e.pointerId) return
      const { row, active, star: from } = gesture
      gesture = undefined
      clearTimeout(timer)
      if (active) cancel(row, from)
    }
    el.addEventListener('pointerdown', down, { signal })
    // A mouse can leave the list before it has moved far enough, or before it lets go.
    window.addEventListener('pointermove', move, { signal })
    window.addEventListener('pointerup', up, { signal })
    window.addEventListener('pointercancel', drop, { signal })
    // Capture moves from the label to the list when a swipe starts. Only losing it from the list ends one.
    el.addEventListener('lostpointercapture', (e) => e.target === el && drop(e), { signal })
    el.addEventListener('touchmove', (e) => gesture?.active && e.cancelable && e.preventDefault(), {
      signal,
      passive: false,
    })
    el.addEventListener(
      'click',
      (e) => {
        // A keyboard click has no detail.
        if (!handled || !e.detail) return
        handled = false
        e.stopPropagation()
        e.preventDefault()
      },
      { signal, capture: true },
    )
    return () => {
      abort.abort()
      clearTimeout(timer)
    }
  }, [list])
}
