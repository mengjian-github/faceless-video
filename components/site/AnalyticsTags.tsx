'use client'
import { useEffect } from 'react'
import config from '../../lib/site-config.json'
import { isPreviewDeployment } from '../../lib/site-config'
import { privacySignal as doNotTrack, automated } from '../../lib/shipsite-events'

type AnalyticsTagIds = { ga4?: string; plausible?: string | { src: string; domain: string }; clarity?: string; gtm?: string; cloudflare?: string }

// The owner's analytics ids live in lib/site-config.json under analyticsTags,
// kept current by Shipsite from the owner's configuration; no id is written in
// this file. Tags load on the live site only, never on a preview build, and
// never against Do Not Track / Global Privacy Control or an automated browser.
// Every vendor script is appended as an external element inside useEffect (no
// inline script element, no dangerouslySetInnerHTML, no next/script).
export default function AnalyticsTags() {
  useEffect(() => {
    if (isPreviewDeployment() || doNotTrack() || automated()) return
    const tags: AnalyticsTagIds = (config as { analyticsTags?: AnalyticsTagIds }).analyticsTags || {}
    const safeId = (v: unknown) => (typeof v === 'string' && /^[A-Za-z0-9_-]{3,64}$/.test(v) ? v : '')
    const add = (src: string, attrs: Record<string, string> = {}) => {
      const el = document.createElement('script')
      el.async = true
      el.src = src
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
      document.head.appendChild(el)
    }
    const w = window as unknown as { dataLayer?: unknown[]; gtag?: (...args: unknown[]) => void }
    const ga4 = safeId(tags.ga4)
    if (ga4) {
      w.dataLayer = w.dataLayer || []
      w.gtag = function () { (w.dataLayer as unknown[]).push(arguments) }
      w.gtag('js', new Date())
      w.gtag('config', ga4)
      add('https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(ga4))
    }
    const gtm = safeId(tags.gtm)
    if (gtm) {
      w.dataLayer = w.dataLayer || []
      ;(w.dataLayer as unknown[]).push({ 'gtm.start': Date.now(), event: 'gtm.js' })
      add('https://www.googletagmanager.com/gtm.js?id=' + encodeURIComponent(gtm))
    }
    const clarity = safeId(tags.clarity)
    if (clarity) add('https://www.clarity.ms/tag/' + encodeURIComponent(clarity))
    if (typeof tags.plausible === 'string') add('https://plausible.io/js/script.js', { 'data-domain': window.location.hostname })
    else if (tags.plausible) add(tags.plausible.src, { 'data-domain': tags.plausible.domain })
    const cf = safeId(tags.cloudflare)
    if (cf) add('https://static.cloudflareinsights.com/beacon.min.js', { 'data-cf-beacon': JSON.stringify({ token: cf }) })
  }, [])
  return null
}
