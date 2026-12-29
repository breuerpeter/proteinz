import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { validGTIN } from './gtin'

type Detector = { detect(video: HTMLVideoElement): Promise<{ rawValue: string }[]> }
type DetectorClass = {
  new (options: { formats: string[] }): Detector
  getSupportedFormats(): Promise<string[]>
}

async function nativeDetector() {
  const Native = (window as Window & { BarcodeDetector?: DetectorClass }).BarcodeDetector
  if (!Native?.getSupportedFormats) return
  const supported = await Native.getSupportedFormats()
  const formats = ['ean_8', 'ean_13', 'upc_a']
  if (formats.every((f) => supported.includes(f))) return new Native({ formats })
}

async function localReader() {
  const { BrowserMultiFormatOneDReader, BarcodeFormat } = await import('@zxing/browser')
  const { DecodeHintType } = await import('@zxing/library')
  const formats = [BarcodeFormat.EAN_8, BarcodeFormat.EAN_13, BarcodeFormat.UPC_A]
  return new BrowserMultiFormatOneDReader(new Map([[DecodeHintType.POSSIBLE_FORMATS, formats]]))
}

type Props = { onCode: (code: string) => void; onUnavailable: () => void }

/** The camera preview. It stops on unmount and in the background, and starts again on return. */
export default function Scanner({ onCode, onUnavailable }: Props) {
  const video = useRef<HTMLVideoElement>(null)
  const [visible, setVisible] = useState(!document.hidden)
  const scanned = useEffectEvent(onCode)
  const failed = useEffectEvent(onUnavailable)
  useEffect(() => {
    const update = () => setVisible(!document.hidden)
    document.addEventListener('visibilitychange', update)
    return () => document.removeEventListener('visibilitychange', update)
  }, [])
  useEffect(() => {
    if (!visible) return
    const screen = video.current!
    let stream: MediaStream | undefined
    let cancelled = false
    let timer: number | undefined
    const teardown = () => {
      cancelled = true
      window.clearTimeout(timer)
      stream?.getTracks().forEach((track) => track.stop())
      screen.srcObject = null
    }
    async function run() {
      if (cancelled) return
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } },
      })
      // Permission may have been granted after the sheet was already closed.
      if (cancelled) return teardown()
      screen.srcObject = stream
      await screen.play()
      if (cancelled) return
      let detector = await nativeDetector().catch(() => undefined)
      let reader: Awaited<ReturnType<typeof localReader>> | undefined
      async function frame() {
        if (cancelled) return
        let result: string | undefined
        if (detector) {
          try {
            const matches = await detector.detect(screen)
            result = matches.find((match) => validGTIN(match.rawValue))?.rawValue
          } catch {
            detector = undefined
          }
        } else {
          reader ??= await localReader()
          try {
            result = reader.decode(screen).getText()
          } catch {
            // The decoder throws for out-of-focus frames and failed checksums.
          }
        }
        if (cancelled) return
        if (result && validGTIN(result)) {
          teardown()
          return scanned(result)
        }
        timer = window.setTimeout(() => frame().catch(fail), 160)
      }
      await frame()
    }

    function fail() {
      if (cancelled) return
      teardown()
      failed()
    }
    window.addEventListener('pagehide', teardown)
    void Promise.resolve().then(run).catch(fail)
    return () => {
      teardown()
      window.removeEventListener('pagehide', teardown)
    }
  }, [visible])

  return <video ref={video} playsInline muted autoPlay aria-label="Camera preview" />
}
