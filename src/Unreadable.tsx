import { Button } from '@/components/ui/button'
import { useState } from 'react'
import type { Update } from './offline'
import { exportStored } from './storage'
import './offer.css'

const updates: Record<Update, string> = {
  searching: 'Looking for an update…',
  ready: 'Looking for an update…',
  offline: 'Connect to the internet to get an update.',
  failed: 'Could not get an update. proteinz tries again each time you open it.',
  none: 'There is no update yet. proteinz looks again each time you open it.',
  unsupported: 'This browser can’t check for updates. Open proteinz again later to get one.',
}

type Props = {
  /** The page reloads by itself once there is one. */
  update: Update
  startEmpty: () => void
}

/** Takes the place of the list while only another version can open it. It must never look like a first run. */
export default function Unreadable({ update, startEmpty }: Props) {
  const [failed, setFailed] = useState(false)
  return (
    <main className="offer" data-first="">
      <header className="dial">
        <div className="hello">
          <h1>Your products are safe, but this version can’t open them</h1>
          <p role="status">{updates[update]}</p>
          <Button className="big lime" onClick={() => exportStored().catch(() => setFailed(true))}>
            Save a copy
          </Button>
          <Button variant="link" className="plain" onClick={startEmpty}>
            Start an empty list for now
          </Button>
          {failed && <p role="alert">Could not save a copy. Try again.</p>}
        </div>
      </header>
    </main>
  )
}
