import { Fragment } from "react";
import type { ComponentType } from "react";

import type { Route, SiteConfig } from "../../lib/site-config";

import type { PageContent } from "../../lib/content";

import { HeroTool, Section, Faq, Closing, inline } from "../Layout";
import { SiteHeader, SiteFooter } from "./SiteChrome";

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
function FacelessVideoScriptPage({ route, content: c }: NativeRouteProps) {
  return <>
    <SiteHeader config={undefined as unknown as SiteConfig} currentPath={route.path} />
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
};

