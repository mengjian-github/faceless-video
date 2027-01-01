"use client";

import { useEffect } from "react";
import { isPreviewDeployment, siteConfig } from "@/lib/site-config";

type AnalyticsTagIds = {
  ga4?: string;
  clarity?: string;
  cloudflare?: string;
  gtm?: string;
  plausible?: { src: string; domain: string };
};

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    clarity?: ((...args: unknown[]) => void) & { q?: unknown[] };
  }
}

export default function AnalyticsTags() {
  useEffect(() => {
    if (isPreviewDeployment()) return;

    // Append third-party tags only after the page's own load event: even an
    // async script delays window.load while it fetches, so a slow analytics
    // host must never hold up the page the visitor is waiting on. Event
    // calls before the script exists are optional-chained no-ops in the kit.
    const inject = () => {
    const tags = (siteConfig as typeof siteConfig & { analyticsTags?: AnalyticsTagIds }).analyticsTags ?? {};
    const safeId = (value: unknown) =>
      typeof value === "string" && /^[A-Za-z0-9_-]{3,64}$/.test(value) ? value : "";

    const appendOnce = (src: string, attributes: Record<string, string> = {}) => {
      const alreadyLoaded = Array.from(document.scripts).some(
        (script) => script.src === src || script.getAttribute("src") === src,
      );
      if (alreadyLoaded) return;
      const script = document.createElement("script");
      script.src = src;
      script.async = true;
      for (const [name, value] of Object.entries(attributes)) script.setAttribute(name, value);
      document.head.appendChild(script);
    };

    const ga4 = safeId(tags.ga4);
    if (ga4) {
      window.dataLayer = window.dataLayer || [];
      window.gtag = function () {
        window.dataLayer = window.dataLayer || [];
        window.dataLayer.push(arguments);
      };
      window.gtag("js", new Date());
      window.gtag("config", ga4);
      appendOnce(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(ga4)}`);
    }

    const clarity = safeId(tags.clarity);
    if (clarity) {
      window.clarity = window.clarity || function () {
        const current = window.clarity;
        if (!current) return;
        current.q = current.q || [];
        current.q.push(arguments);
      };
      appendOnce(`https://www.clarity.ms/tag/${encodeURIComponent(clarity)}`);
    }

    const gtm = safeId(tags.gtm);
    if (gtm) {
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
      appendOnce(`https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(gtm)}`);
    }

    const cloudflare = safeId(tags.cloudflare);
    if (cloudflare) {
      appendOnce("https://static.cloudflareinsights.com/beacon.min.js", {
        "data-cf-beacon": JSON.stringify({ token: cloudflare }),
      });
    }

    const plausible = tags.plausible;
    if (plausible?.src && plausible.domain) {
      appendOnce(plausible.src, { "data-domain": plausible.domain });
    }
    };

    if (document.readyState === "complete") inject();
    else window.addEventListener("load", inject, { once: true });
    return () => window.removeEventListener("load", inject);
  }, []);

  return null;
}
