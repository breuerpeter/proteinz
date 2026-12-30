import { clientsClaim, copyResponse } from 'workbox-core'
import { PrecacheController, PrecacheRoute } from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'

declare const self: ServiceWorkerGlobalScope

const shell = new PrecacheController()
shell.addToCacheList(self.__WB_MANIFEST)
// Leave out Workbox's own activation. It deletes the files of an earlier version that can still be open.
self.addEventListener('install', shell.install)
// Take over once everything is stored. Open copies keep their own version until each of them is idle.
self.addEventListener('install', () => void self.skipWaiting())
registerRoute(
  new NavigationRoute(
    async ({ request }) => (await shell.matchPrecache('/index.html')) ?? fetch(request),
    // Only the two app entry URLs. Never handle API or asset requests as HTML.
    { allowlist: [/^\/(?:index\.html)?(?:\?.*)?$/] },
  ),
)
registerRoute(new PrecacheRoute(shell))
registerRoute(
  ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith('/static/'),
  async ({ request }) => (await caches.match(request)) ?? fetch(request),
)
clientsClaim()

// A worker can survive eviction of individual cache entries. Check the actual
// precache for this release, including lazy chunks, and repair only missing files.
async function ensureShell() {
  const cache = await caches.open(shell.strategy.cacheName)
  for (const [url, key] of shell.getURLsToCacheKeys()) {
    if (await cache.match(key)) continue
    const response = await fetch(url, { cache: 'reload', integrity: shell.getIntegrityForCacheKey(key) })
    if (!response.ok) throw new Error('Missing app asset')
    await cache.put(key, response.redirected ? await copyResponse(response) : response)
  }
}

/**
 * Older copies load their own files until they update. Drop those once the only open copy is the one that asked,
 * because that one belongs to this version. It can have closed meanwhile and left an older one behind.
 */
async function dropOldFiles(asker: string) {
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
  if (windows.some(({ id }) => id !== asker)) return
  const cache = await caches.open(shell.strategy.cacheName)
  const stored = await cache.keys()
  // An update that is arriving or waiting has put its files in the same cache. It cannot take over unseen:
  // the browser activates it only after this event has ended.
  if (self.registration.installing || self.registration.waiting) return
  const current = new Set(shell.getURLsToCacheKeys().values())
  await Promise.all(stored.filter(({ url }) => !current.has(url)).map((request) => cache.delete(request)))
}

/** Tells a page whether all files of this version are here, and whether its own `script` is one of them. */
async function check(script: string, asker: string) {
  const complete = await ensureShell().then(
    () => true,
    () => false,
  )
  const current = !!shell.getCacheKeyForURL(script)
  // A forced reload goes past the worker. Serve that page again, so that it can load the rest of its files offline.
  if (current) await self.clients.claim()
  if (complete && current) await dropOldFiles(asker)
  // A copy that was never set up has none of its files here.
  return { complete, current, stored: current || !!(await caches.match(script)) }
}

// A page talks to the worker of a later version too. So every later worker must keep answering these messages.
self.addEventListener('message', (event) => {
  const { data, ports, source } = event
  if (data?.type === 'CHECK')
    event.waitUntil(check(data.script, (source as Client).id).then((answer) => ports[0].postMessage(answer)))
  // Releases up to b226287 ask only for the files.
  else if (data === 'CHECK_SHELL')
    event.waitUntil(
      ensureShell().then(
        () => ports[0].postMessage(true),
        () => ports[0].postMessage(false),
      ),
    )
})
