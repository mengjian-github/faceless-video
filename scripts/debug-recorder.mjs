#!/usr/bin/env node
import { chromium } from 'playwright'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'

if (!existsSync('dist/index.html')) {
  console.log('FAIL dist missing — run npm run build first')
  process.exit(1)
}
const port = 4319
const server = spawn('npx', ['serve', '-l', String(port), 'dist'], {
  cwd: process.cwd(),
  stdio: 'ignore',
})
await new Promise((r) => setTimeout(r, 3000))
const browser = await chromium.launch()
const page = await browser.newPage()
try {
  await page.goto(`http://localhost:${port}/`, { waitUntil: 'networkidle' })
  await page.locator('[data-demo-sample]').click()
  await page.locator('[data-demo-run]').click()
  await page.waitForFunction(() => document.querySelector('[data-demo-result]')?.textContent?.trim(), null, { timeout: 30000 })
  const url = await page.locator('[data-download]').getAttribute('href')
  await page.evaluate(async (href) => {
    const buf = await (await fetch(href)).arrayBuffer()
    let s = 0
    for (const b of new Uint8Array(buf)) s += b
    console.log('SUM ' + buf.byteLength + ' ' + s)
  }, url)
} finally {
  await browser.close()
  try { server.kill('SIGTERM') } catch {}
}
