// Scratch diagnostic: normal export and a real MediaRecorder failure.
import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { join, extname, resolve } from 'node:path'
import { chromium } from 'playwright'

const root = resolve('dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' }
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

const browser = await chromium.launch()

async function seed(page) {
  const scenes = ['One ice-cube video, four scenes', 'The ice crackles as it drops', 'Slow drift through the glass', 'The last cube melts'].map((text, i) => ({
    text, seconds: 3 + i, asset: '', start: 0, offset: 0, fade: false, voice: '',
  }))
  const cut = { scenes, media: [], music: '', narration: '', bed: .25, speech: 1, brand: '', ink: '#ffffff', ground: '#073d47' }
  await page.addInitScript(([k, v]) => localStorage.setItem(k, v), ['faceless-cut', JSON.stringify({ script: scenes.map(s => s.text).join('\n\n'), ratio: '9:16', size: 720, cut })])
}

// A: normal export
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await ctx.newPage()
  const errs = []
  page.on('pageerror', e => errs.push(String(e)))
  await seed(page)
  await page.goto(origin + '/', { waitUntil: 'networkidle' })
  await page.locator('button[data-tool-primary]').click()
  await page.locator('[data-download]').waitFor({ state: 'visible', timeout: 90_000 })
  const href = await page.locator('[data-download]').getAttribute('href')
  const size = await page.evaluate(async h => (await (await fetch(h)).blob()).size, href)
  console.log('A blob size:', size, 'state:', await page.locator('#film').getAttribute('data-state'), 'size sel:', await page.locator('#resolution').inputValue(), 'errors:', errs[0] ?? 'none')
  await ctx.close()
}

// B: MediaRecorder real failure
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await ctx.newPage()
  const errs = []
  page.on('pageerror', e => errs.push(String(e)))
  await seed(page)
  await page.addInitScript(() => {
    const Original = window.MediaRecorder
    window.MediaRecorder = class extends Original {
      start(...args) {
        setTimeout(() => this.dispatchEvent(new Event('error')), 10)
        return super.start(...args)
      }
    }
  })
  await page.goto(origin + '/', { waitUntil: 'networkidle' })
  await page.locator('button[data-tool-primary]').click()
  try {
    await page.locator('[role=alert]').last().waitFor({ state: 'visible', timeout: 45_000 })
    const msg = (await page.locator('[role=alert]').last().textContent()) || ''
    console.log('B alert:', JSON.stringify(msg), 'state:', await page.locator('#film').getAttribute('data-state'))
  } catch (e) {
    const alerts = await page.locator('[role=alert]').allTextContents()
    console.log('B TIMEOUT; alerts:', JSON.stringify(alerts), 'state:', await page.locator('#film').getAttribute('data-state'), 'download visible:', await page.locator('[data-download]').count(), 'pageerrors:', errs[0] ?? 'none')
    // sample the DOM around the tool
    const busy = await page.locator('#film progress').count()
    console.log('B progress elements:', busy)
  }
  await ctx.close()
}

await browser.close()
server.close()
