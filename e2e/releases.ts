import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:http'

// A separate localhost origin serves the production output, with controllable release failures.
// Routing SW installation through Playwright request mocks is not reliable across browsers.
/** An incomplete release is the valid one after the server has lost a file. */
type Release = 'initial' | 'damaged' | 'broken' | 'valid' | 'incomplete'
/** For a test that needs a release to behave differently. */
type Extra = {
  /** Goes into the page of the valid release. */
  head?: string
  /** Goes into the worker of the first release. */
  firstWorker?: string
  /** Goes into the worker of the valid release. */
  secondWorker?: string
}
export async function withReleases(
  baseURL: string,
  run: (url: string, deploy: (release: Release) => void) => Promise<void>,
  { head = '', firstWorker = '', secondWorker = '' }: Extra = {},
) {
  let release: Release = 'initial'
  const read = async (path: string) => (await fetch(baseURL + path)).text()
  const digest = (content: string) => createHash('sha384').update(content).digest('base64')
  const worker = await read('/sw.js')
  // Like a real release, the second one has its own name for every script, and the old names are gone from
  // the server. It also has a visible marker, and the matching Workbox revision and integrity.
  const names = [...new Set(worker.match(/(?<=static\/)[\w.-]+\.js/g))]
  const rename = (content: string) =>
    names.reduce((text, name) => text.replaceAll(name, 'v2-' + name), content)
  const original = await read('/')
  const updated = rename(original).replace('</title>', () => ' v2</title>' + head)
  const scripts = new Map<string, string>()
  let updatedWorker =
    secondWorker +
    rename(worker)
      .replace(digest(original), digest(updated))
      .replace(/"revision":"[^"]+","url":"index.html"/, '"revision":"v2","url":"index.html"')
  for (const name of names) {
    const before = await read('/static/' + name)
    const after = rename(before)
    scripts.set('/static/v2-' + name, after)
    updatedWorker = updatedWorker.replace(digest(before), digest(after))
  }
  const server = createServer(async (req, res) => {
    const path = req.url ?? '/'
    const updating = release === 'valid' || release === 'incomplete'
    if (updating && /^\/static\/.*\.js$/.test(path)) {
      const script = scripts.get(path)
      res.writeHead(script ? 200 : 404, { 'content-type': 'text/javascript', 'cache-control': 'no-store' })
      return res.end(script)
    }
    const upstream = await fetch(baseURL + path)
    res.writeHead(upstream.status, {
      'content-type': upstream.headers.get('content-type') ?? 'application/octet-stream',
      'cache-control': 'no-store',
    })
    if (path === '/sw.js') {
      const source = await upstream.text()
      if (release === 'broken') res.end(source.replace('maskable.png', 'missing-upgrade.png'))
      else res.end(updating ? updatedWorker : firstWorker + source)
    } else if (updating && (path === '/' || path === '/index.html')) {
      res.end(updated)
    } else if (path === '/maskable.png' && (release === 'damaged' || release === 'incomplete')) {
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
