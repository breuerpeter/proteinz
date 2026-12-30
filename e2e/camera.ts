import type { Page } from '@playwright/test'

/**
 * A camera that shows these bars to the bundled decoder. With `reads` the browser has a decoder of its own,
 * and each scan returns the next of them.
 */
export async function camera(page: Page, bars: string, reads: string[] = []) {
  await page.addInitScript(
    ({ bars, reads }) => {
      Object.defineProperty(window, 'BarcodeDetector', {
        value: reads.length
          ? class {
              static getSupportedFormats() {
                return Promise.resolve(['ean_8', 'ean_13', 'upc_a'])
              }
              detect() {
                return Promise.resolve([{ rawValue: reads.length > 1 ? reads.shift() : reads[0] }])
              }
            }
          : undefined,
      })
      navigator.mediaDevices.getUserMedia = async () => {
        const canvas = document.createElement('canvas')
        canvas.width = 480
        canvas.height = 260
        const ctx = canvas.getContext('2d')!
        const stream = canvas.captureStream(12)
        const [track] = stream.getTracks()
        Reflect.set(window, 'testTrack', track)
        const timer = setInterval(() => {
          if (track.readyState === 'ended') return clearInterval(timer)
          ctx.fillStyle = 'white'
          ctx.fillRect(0, 0, 480, 260)
          ctx.fillStyle = 'black'
          for (let i = 0; i < bars.length; i++) {
            if (bars[i] === '1') ctx.fillRect(50 + i * 4, 50, 4, 160)
          }
        }, 60)
        return stream
      }
    },
    { bars, reads },
  )
}
