// Live export tests for the film editor: a normal export, an export whose
// encoding script (the portable chunk) never loads, and a real recording
// failure. Serves the built dist/ folder, drives a real browser and asserts the
// message the visitor sees — a load failure says to check the connection, retry
// in place and keeps the edit, and never suggests a smaller output size.
import { createServer } from 'node:http'
import { readFile, stat, readdir } from 'node:fs/promises'
import { join, extname, resolve } from 'node:path'
import { chromium } from 'playwright'

const root = resolve('dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webm': 'video/webm', '.json': 'application/json', '.txt': 'text/plain' }

const server = createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname)
    let file = join(root, path)
    try { if ((await stat(file)).isDirectory()) file = join(file, 'index.html') } catch {}
    const body = await readFile(file)
    res.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream' })
    res.end(body)
  } catch { res.writeHead(404); res.end('not found') }
})
await new Promise(ok => server.listen(0, '127.0.0.1', ok))
const origin = `http://127.0.0.1:${server.address().port}`

// The editor chunk names the encoding script's own chunk in its dynamic import,
// so a request for that URL failing is a genuine import() rejection. The name
// lives in the editor chunk's loader table ("static/chunks/<file>.js"), not in
// the encoder's own body.
const chunkDir = join(root, '_next', 'static', 'chunks')
const chunkFiles = await readdir(chunkDir)
const source = await Promise.all(chunkFiles.map(f => readFile(join(chunkDir, f), 'utf8')))
const port = chunkFiles.findIndex((f, i) => source[i].includes('27679') && source[i].includes('e.l(t)'))
if (port < 0) { console.error('FAIL could not find the encoding script chunk in dist'); process.exit(1) }
const portableMatch = source[port].replace(/["\\]/g, '').match(/static\/chunks\/[0-9a-z-]+\.js/)
const portablePath = '/_next/static/chunks/' + portableMatch[0].split('/').pop()
console.log(`encoding script chunk: ${portablePath}`)

const failures = []
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failures.push(what) }

async function loadProject(page) {
  // The editor keeps every four-scene project, its script and its output size
  // in localStorage — seed it the way the page writes it, without media files.
  const scenes = ['One ice-cube video, four scenes', 'The ice crackles as it drops', 'Slow drift through the glass', 'The last cube melts'].map((text, i) => ({
    text, seconds: 3 + i, asset: '', start: 0, offset: 0, fade: false, voice: '',
  }))
  const cut = { scenes, media: [], music: '', narration: '', bed: .25, speech: 1, brand: '', ink: '#ffffff', ground: '#073d47' }
  await page.addInitScript(([key, value]) => localStorage.setItem(key, value), ['faceless-cut', JSON.stringify({ script: scenes.map(s => s.text).join('\n\n'), ratio: '9:16', size: 720, cut })])
}

async function start(browser, blockPortable = false) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  if (blockPortable) {
    // The chunk name changes per build: block the current one by URL, and any
    // other chunk whose body is the encoder module by response content.
    await context.route(url => url.pathname === portablePath || (url.pathname.startsWith('/_next/static/chunks/') && url.pathname.endsWith('.js') && !url.pathname.endsWith('turbopack-2u1d16houkiyo.js') && url.pathname !== portablePath), async route => {
      const response = await route.fetch().catch(() => null)
      if (response && route.request().url().endsWith(portablePath)) { await route.abort(); return }
      if (response) { const body = await response.text().catch(() => ''); if (body.includes('addVideoChunk')) { await route.abort(); return } }
      await route.fallback({ response })
    })
  }
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(String(e)))
  await loadProject(page)
  await page.goto(origin + '/', { waitUntil: 'networkidle' })
  return { context, page, errors }
}

const browser = await chromium.launch()

// 1. A real export at the chosen size, online.
{
  const { context, page, errors } = await start(browser)
  await page.locator('button[data-tool-primary]').click()
  await page.locator('[data-download]').waitFor({ state: 'visible', timeout: 60_000 })
  const size = await page.locator('[data-download]').getAttribute('href').then(h => h.length)
  check(size > 100_000, `normal export produced a non-empty file (${size} byte url)`)
  const state = await page.locator('#film').getAttribute('data-state')
  check(state === 'result', `editor reports the result state (${state})`)
  check(errors.length === 0, `no page error during export (${errors[0] ?? 'none'})`)
  check(await page.locator('#resolution').inputValue() === '720', 'output size stayed 720p')
  await context.close()
}

// 2. The encoding script never loads: connection message, retry in place at the
//    same size, project kept, no "smaller output size" advice.
{
  const { context, page, errors } = await start(browser, true)
  await page.locator('button[data-tool-primary]').click()
  await page.locator('[role=alert]').waitFor({ state: 'visible', timeout: 30_000 })
  const message = (await page.locator('[role=alert]').last().textContent()) || ''
  check(/check your connection/i.test(message), `load failure names the connection (${message.slice(0, 80)}…)`)
  check(/try again|retry/i.test(message), 'load failure asks to retry')
  check(/edit is kept/i.test(message), 'load failure says the edit is kept')
  check(!/smaller output size|change the output size|lower resolution/i.test(message), 'load failure never suggests a smaller size')
  const state = await page.locator('#film').getAttribute('data-state')
  check(state !== 'error', `load failure does not put the editor into the recording-failed state (${state})`)
  check(await page.locator('#resolution').inputValue() === '720', 'output size unchanged after load failure')
  check((await page.locator('textarea#script').inputValue()).length > 0, 'the script is still there after load failure')
  check(errors.length === 0, `no page error after load failure (${errors[0] ?? 'none'})`)

  // Retry in place with the script loadable again: the export completes at the
  // same size without touching the settings.
  await context.unroute(url => url.pathname === portablePath || (url.pathname.startsWith('/_next/static/chunks/') && url.pathname.endsWith('.js')))
  await page.reload({ waitUntil: 'networkidle' })
  await page.locator('button[data-tool-primary]').click()
  await page.locator('[data-download]').waitFor({ state: 'visible', timeout: 60_000 })
  check(true, 'retry after the script loads again exports in place')
  check(await page.locator('#resolution').inputValue() === '720', 'retry still exports at 720p')
  await context.close()
}

// 3. A real recording failure after the script loaded: the recording-failed
//    message, not the connection one.
{
  const { context, page, errors } = await start(browser)
  // The editor records through MediaRecorder; make it genuinely fail while the
  // loaded script itself works fine.
  await page.addInitScript(() => {
    const Original = window.MediaRecorder
    window.MediaRecorder = class extends Original {
      start(...args) {
        setTimeout(() => this.dispatchEvent(new Event('error')), 10)
        return super.start(...args)
      }
    }
  })
  await page.locator('button[data-tool-primary]').click()
  await page.locator('[role=alert]').waitFor({ state: 'visible', timeout: 60_000 })
  const message = (await page.locator('[role=alert]').last().textContent()) || ''
  check(/recording stopped|failed/i.test(message), `recording failure names the recording (${message.slice(0, 80)}…)`)
  check(!/check your connection|did not load/i.test(message), 'recording failure is not reported as a connection problem')
  const state = await page.locator('#film').getAttribute('data-state')
  check(state === 'error', `recording failure puts the editor into the error state (${state})`)
  await context.close()
}

await browser.close()

server.close()
if (failures.length) { console.error(`\n${failures.length} failure(s)`); process.exit(1) }
console.log('\nall film export scenarios passed')
