import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:http'

// A separate localhost origin serves the production output, with controllable release failures.
// Routing SW installation through Playwright request mocks is not reliable across browsers.
type Release = 'initial' | 'damaged' | 'broken' | 'valid'
/** `head` goes into the page of the valid release, for a test that needs it to behave differently. */
export async function withReleases(
  baseURL: string,
  run: (url: string, deploy: (release: Release) => void) => Promise<void>,
  head = '',
) {
  let release: Release = 'initial'
  // Give the second release a visible marker and the matching Workbox revision and integrity.
  const original = await (await fetch(baseURL)).text()
  const updated = original.replace('</title>', ' v2</title>' + head)
  const digest = (html: string) => createHash('sha384').update(html).digest('base64')
  const server = createServer(async (req, res) => {
    const path = req.url ?? '/'
    const upstream = await fetch(baseURL + path)
    res.writeHead(upstream.status, {
      'content-type': upstream.headers.get('content-type') ?? 'application/octet-stream',
      'cache-control': 'no-store',
    })
    if (path === '/sw.js') {
      const source = await upstream.text()
      if (release === 'broken') res.end(source.replace('maskable.png', 'missing-upgrade.png'))
      else if (release === 'valid') {
        res.end(
          source
            .replace(digest(original), digest(updated))
            .replace(/"revision":"[^"]+","url":"index.html"/, '"revision":"v2","url":"index.html"'),
        )
      } else res.end(source)
    } else if (release === 'valid' && (path === '/' || path === '/index.html')) {
      res.end(updated)
    } else if (path === '/maskable.png' && release === 'damaged') {
      res.end('<html>Unexpected fallback content</html>')
    } else res.end(new Uint8Array(await upstream.arrayBuffer()))
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    const address = server.address()
    if (!address || typeof address === 'string') throw Error('Missing local server address')
    await run(`http://127.0.0.1:${address.port}/`, (version) => {
      release = version
    })
  } finally {
    server.close()
    server.closeAllConnections()
  }
}
