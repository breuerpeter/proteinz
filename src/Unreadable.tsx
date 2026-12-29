import { Button } from '@/components/ui/button'
import { useState } from 'react'
import { exportStored } from './storage'
import './offer.css'

type Props = {
  /** An update is being looked for or installed. The page reloads by itself once it is there. */
  searching: boolean
  online: boolean
  startEmpty: () => void
}

/** Takes the place of the list while only another version can open it. It must never look like a first run. */
export default function Unreadable({ searching, online, startEmpty }: Props) {
  const [failed, setFailed] = useState(false)
  return (
    <main className="offer" data-first="">
      <header className="dial">
        <div className="hello">
          <h1>Your products are safe, but this version can’t open them</h1>
          <p role="status">
            {!online
              ? 'Connect to the internet to get an update.'
              : searching
                ? 'Looking for an update…'
                : 'There is no update yet. proteinz looks again each time you open it.'}
          </p>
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
