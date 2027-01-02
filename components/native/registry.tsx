import { Fragment } from "react";
import type { ComponentType } from "react";

import type { Route, SiteConfig } from "../../lib/site-config";

import type { PageContent } from "../../lib/content";

import { Section, Faq, Closing, inline } from "../Layout";
import { SiteHeader, SiteFooter } from "../site/SiteChrome";

import HomePage from "./HomePage";
import ContactPage from "./ContactPage";
import CookiesPage from "./CookiesPage";
import PricingPage from "./PricingPage";
import PrivacyPage from "./PrivacyPage";
import RefundPage from "./RefundPage";
import TermsPage from "./TermsPage";
import YouTubeShortsPage from "./YouTubeShortsPage";
import AiAnimePage from "./AiAnimePage";
import RedditStoryVideoPage from "./RedditStoryVideoPage";
import VideoVoiceEditingPage from "./VideoVoiceEditingPage";
import TrainingVideosPage from "./TrainingVideosPage";
import AiTextToVideoPage from "./AiTextToVideoPage";

// AUTO-COMPOSED by the per-route native authoring pass — entries are
// merged per route from each accepted patch; hand edits are overwritten.
// An unregistered route renders the deterministic composition.

export type NativeRouteProps = {
  route: Route;
  content: PageContent;
  config: SiteConfig;
};

/** Deterministic guide composition for /faceless-video-script/: hero plus the
  * content JSON's sections and FAQ, with the approved H1 as the page heading. */
function FacelessVideoScriptPage({ config, route, content: c }: NativeRouteProps) {
  return <>
    <SiteHeader config={config} currentPath={route.path} />
    <main id="main">
      <Section level={1} title={c.h1} lead={c.heroText} className="ss-inner-top"/>
      {c.sections.map((s, i) => {
        const items = s.items as unknown as { title?: string; body?: string }[] | undefined;
        return <Section key={s.id} id={s.id} title={s.title} band={i % 2 === 1}>
          {s.body ? s.body.split("\n\n").map((part, j) => <p key={j}>{inline(part)}</p>) : null}
          {s.steps?.length ? <ol className="steps">{s.steps.map((step, j) => <li key={j}><strong>{step.title}</strong><p>{inline(step.body)}</p></li>)}</ol> : null}
          {items?.length ? <div className="ss-faq">{items.map(item => <details className="ss-faq-item" key={item.title}><summary>{item.title}</summary><div className="ss-faq-answer"><p>{inline(item.body ?? "")}</p></div></details>)}</div> : null}
        </Section>;
      })}
      {c.lastUpdated || route.lastModified ? <p className="ss-hint"><time dateTime={c.lastUpdated ?? route.lastModified}>{`Last updated on ${c.lastUpdated ?? route.lastModified}`}</time></p> : null}
      {c.faq?.length ? <Section title="FAQ"><Faq items={c.faq}/></Section> : null}
      <Closing title={c.ctas?.[0]?.label ?? "Make a video"} action={<a className="ss-primary" href={c.ctas?.[0]?.href ?? "/#editor"}>{c.ctas?.[0]?.label ?? "Make a video"}</a>}/>
    </main>
    <SiteFooter config={config} />
  </>;
}

export const nativeRoutes: Record<string, ComponentType<NativeRouteProps>> = {
  "/": HomePage,
  "/contact/": ContactPage,
  "/cookies/": CookiesPage,
  "/pricing/": PricingPage,
  "/privacy/": PrivacyPage,
  "/refund/": RefundPage,
  "/terms/": TermsPage,
  "/youtube-shorts/": YouTubeShortsPage,
  "/free-ai-anime-video-generator/": AiAnimePage,
  "/reddit-story-video/": RedditStoryVideoPage,
  "/video-voice-editing/": VideoVoiceEditingPage,
  "/training-videos/": TrainingVideosPage,
  "/ai/": AiTextToVideoPage,
  "/faceless-video-script/": FacelessVideoScriptPage,
};

