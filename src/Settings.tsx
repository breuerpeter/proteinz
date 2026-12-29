import { Button } from '@/components/ui/button'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { useState, type ReactNode } from 'react'
import { currencies, isCurrency, type Currency } from './money'
import { Download, Upload } from 'lucide-react'
import type { Write } from './collection'
import { day } from './label'
import { fresh, type Data } from './model'
import type { Update } from './offline'
import { Credit, isInstalled, Sheet } from './ui'
import { dropUpgradeCopy, exportFile, parseBackup } from './storage'

/** The commit that this build was made from. */
declare const __VERSION__: { date: string; commit: string } | null

type Props = {
  rates: ReactNode
  retryOffline?: () => void
  update: Update
  online: boolean
  data: Data
  close: () => void
  write: Write
  reset: () => void
  temporary: boolean
  problem: ReactNode
}
export const chooseCurrency = (data: Data, currency: Currency): Data => ({
  ...data,
  settings: { ...data.settings, currency, currencyPending: false },
})
const names = new Intl.DisplayNames('en', { type: 'currency' })
export function CurrencySelect({
  value,
  onChange,
  id,
}: {
  value?: Currency
  onChange: (currency: Currency) => void
  id?: string
}) {
  return (
    <NativeSelect
      id={id}
      className="text-foreground"
      aria-label="Currency"
      value={value ?? ''}
      onChange={(e) => {
        const currency = e.target.value
        if (isCurrency(currency)) onChange(currency)
      }}
    >
      {!value && (
        <NativeSelectOption value="" disabled>
          Choose currency
        </NativeSelectOption>
      )}
      {currencies.map((code) => (
        <NativeSelectOption key={code} value={code}>
          {code} · {names.of(code)}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  )
}
export default function Settings({
  data,
  close,
  write,
  reset,
  temporary,
  problem,
  rates,
  retryOffline,
  update,
  online,
}: Props) {
  const { settings } = data
  const [backup, setBackup] = useState<Data>()
  const [error, setError] = useState('')
  async function replace(next: Data) {
    if (
      confirm(
        (backup === next
          ? 'Replace this collection with the backup?'
          : 'Delete all products, stars and settings from this device?') + ' This cannot be undone.',
      ) &&
      (await write(() => next))
    ) {
      // A temporary session clears only itself. Storage may still need that copy.
      if (backup !== next && !temporary) void dropUpgradeCopy().catch(() => {})
      reset()
    }
  }
  return (
    <Sheet title="Settings" close={close}>
      {problem}
      {retryOffline && (
        <div className="notice">
          Offline setup incomplete.
          <button onClick={retryOffline}>Retry offline setup</button>
        </div>
      )}
      <section className="settings">
        <h3>
          <label htmlFor="currency">Currency</label>
        </h3>
        <CurrencySelect
          id="currency"
          value={settings.currencyPending ? undefined : settings.currency}
          onChange={(currency) => void write((data) => chooseCurrency(data, currency))}
        />
        <small>Saved prices keep their original currency.</small>
        {rates}
      </section>
      <section className="settings">
        <h3>Backup &amp; recovery</h3>
        <small>
          {temporary
            ? 'Temporary session. Export before closing.'
            : 'Saved on this device. Clearing site data or losing your device can erase products. Browser tabs and installed apps may use separate storage.'}{' '}
          Backups are unencrypted.
        </small>
        <div className="wrap">
          <Button variant="outline" onClick={() => exportFile(data)}>
            <Download size={17} />
            Export backup
          </Button>
          <Button asChild variant="outline">
            <label className="picker">
              <Upload size={17} />
              Choose backup
              <input
                type="file"
                accept=".json,application/json"
                onChange={async (e) => {
                  const file = e.target.files?.[0]
                  e.target.value = ''
                  if (!file) return
                  setError('')
                  setBackup(undefined)
                  try {
                    setBackup(await parseBackup(file))
                  } catch (e) {
                    setError((e as Error).message)
                  }
                }}
              />
            </label>
          </Button>
        </div>
        {error && <p role="alert">{error}</p>}
        {backup && (
          <div className="notice">
            <b>
              {backup.products.length} {backup.products.length === 1 ? 'product' : 'products'} ·{' '}
              {backup.categories.length} categories
            </b>
            <p>
              This replaces all products and settings. Export the current collection first to keep a copy.
            </p>
            <Button onClick={() => replace(backup)}>Restore backup</Button>
          </div>
        )}
      </section>
      <section className="settings">
        <h3>Product data</h3>
        <small>
          Submitted searches and unknown barcodes go to <Credit inline /> when online. Camera images, prices
          and your collection stay on this device unless you share a product.
        </small>
      </section>
      {!isInstalled() && (
        <section className="settings">
          <h3>Install this app</h3>
          <small>
            <b>Android</b> · In Chrome, open the menu and tap Install app or Add to Home screen.
          </small>
          <small>
            <b>iPhone</b> · In Safari, tap Share → Add to Home Screen → Open as Web App.
          </small>
          <small>Open the app from its icon once online.</small>
        </section>
      )}
      <button className="danger" onClick={() => replace(fresh())}>
        Reset personal data
      </button>
      <small className="version" role="status">
        {__VERSION__ && `Version ${day(__VERSION__.date + 'T12:00')} (${__VERSION__.commit}) · `}
        {update === 'ready'
          ? 'Update ready. It starts when you next open or return to proteinz.'
          : update === 'none'
            ? 'Up to date'
            : update === 'searching'
              ? 'Looking for an update…'
              : online
                ? 'Could not get an update. proteinz tries again later.'
                : 'Checks for updates when you are online'}
      </small>
    </Sheet>
  )
}
