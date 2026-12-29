import { clientsClaim, copyResponse } from 'workbox-core'
import { PrecacheController, PrecacheRoute } from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'

declare const self: ServiceWorkerGlobalScope

const shell = new PrecacheController()
shell.addToCacheList(self.__WB_MANIFEST)
// Leave out Workbox's own activation. It deletes the files of an earlier version that can still be open.
self.addEventListener('install', shell.install)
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

/** Older copies load their own files until they update. Drop those once a single copy of this version is open. */
async function dropOldFiles(script: string) {
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
  if (windows.length > 1 || !shell.getCacheKeyForURL(script)) return
  const cache = await caches.open(shell.strategy.cacheName)
  const stored = await cache.keys()
  // An update that is arriving or waiting has put its files in the same cache. It cannot take over unseen:
  // the browser activates it only after this event has ended.
  if (self.registration.installing || self.registration.waiting) return
  const current = new Set(shell.getURLsToCacheKeys().values())
  await Promise.all(stored.filter(({ url }) => !current.has(url)).map((request) => cache.delete(request)))
}

self.addEventListener('message', (event) => {
  if (event.data === 'APPLY_UPDATE') event.waitUntil(self.skipWaiting())
  else if (event.data === 'CHECK_SHELL') {
    event.waitUntil(
      ensureShell().then(
        () => event.ports[0].postMessage(true),
        () => event.ports[0].postMessage(false),
      ),
    )
  } else if (event.data?.type === 'DROP_OLD_FILES') event.waitUntil(dropOldFiles(event.data.script))
})
