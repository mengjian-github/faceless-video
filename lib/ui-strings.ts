// The words the site's own code writes, in every language the site serves.
//
// Page copy lives in content/*.json. Everything else a visitor reads comes
// from here: a tool's labels, buttons, placeholders, progress and result
// states, error messages and their fixes, aria-labels, the header's and the
// footer's own words. A component never writes a sentence inline.
//
// How a page uses it: the page (a server component) knows its language
// (the resolved locale's code, or siteConfig.language) and passes
// `uiStringsFor(language)` to its "use client" tool as a prop; the tool
// renders `t.someKey`. This module imports nothing, so a client component
// that does import it ships only these strings, never lib/site-config.json.

/** Every string the site's code uses, in the primary language. */
const primary = {
  // chrome
  skipToContent: "Skip to content",
  billingHelp:"Ask about a charge", editorHome:"Open the video editor", messageField:"Message", emailField:"Reply email (optional)", contactSubmit:"Send message", contactBusy:"Sending…", contactOk:"Your message was saved for the site owner.", contactError:"Your message was not saved. Check your details and try again.", monthlyLabel:"Monthly", annualLabel:"Annual", comingSoon:"Coming soon",
  faqTitle: "Frequently asked questions",
  menu: "Menu",
  closeMenu: "Close menu",
  mainNav: "Main navigation",
  guidesNav: "Guides",
  footerNav: "Site pages",
  // editor: script
  googleLogin: "Sign in with Google",
  scriptLabel: "Your script",
  scriptPlaceholder: "Paste the words you want to say. Each paragraph becomes a scene you can time, reorder and caption.",
  scriptHint: "Leave a blank line between scenes. Your files stay on this device.",
  splitNotReady: "Add your script",
  splitReady: "Split into scenes",
  trySample: "Try a sample",
  sampleScript: "Where does the ice go?\n\nWhen an ice cube warms up, it melts into liquid water. The water spreads into a puddle, but none of it disappears.\n\nIf you let the puddle dry, the water turns into vapour and rises into the air. Later it cools, forms clouds, and falls again as rain or snow.\n\nThe ice never vanishes. It just changes form, again and again.",
  sampleLoaded: "Sample script loaded. Split it into scenes to start.",
  sampleTag: "Sample — the tool's own demo, not your files",
  // editor: scenes
  scenesLabel: "Scenes",
  sceneWord: "Scene",
  sceneDuration: "Duration",
  secondsUnit: "s",
  moveUp: "Move scene up",
  moveDown: "Move scene down",
  removeScene: "Remove scene",
  sceneText: "Caption text",
  captionStart: "Caption starts at",
  sceneFade: "Fade at the edges",
  sceneAsset: "Visual for this scene",
  assetGenerated: "Generated motion graphic",
  assetNone: "No visual yet",
  sceneOffset: "Clip start offset",
  totalDuration: "Total length",
  sceneCount: "{count} scenes",
  // editor: media
  mediaLabel: "Your images, clips and sound",
  mediaHint: "Pick several files at once: images and clips become visuals, audio becomes narration or music.",
  chooseFiles: "Choose files",
  dropFiles: "or drop them here",
  mediaRemove: "Remove file",
  assignNarration: "Narration track",
  assignMusic: "Music track",
  assignNone: "Not used as sound",
  narrationLevel: "Narration volume",
  musicLevel: "Music volume",
  // editor: look
  lookLabel: "Caption look",
  inkLabel: "Caption colour",
  groundLabel: "Background colour",
  brandLabel: "Corner label (optional)",
  brandPlaceholder: "Your channel name",
  aspectLabel: "Frame shape",
  aspectVertical: "Vertical 9:16",
  aspectSquare: "Square 1:1",
  aspectWide: "Wide 16:9",
  moreOptions: "More options",
  // editor: preview and export
  previewLabel: "Preview",
  previewEmpty: "Your cut appears here once you split a script.",
  play: "Play preview",
  stop: "Stop",
  pause: "Pause",
  restart: "Start again",
  seekLabel: "Preview position",
  exportVideo: "Export video",
  exportSize: "Output size",
  exportWorking: "Recording your video",
  exportScene: "Scene {current} of {total}",
  exportDone: "Your video is ready.",
  exportFormat: "Format",
  exportCancel: "Cancel export",
  downloadAgain: "Download",
  resetEditor: "Start over",
  // errors
  errorNoScript: "Paste a script first, then split it into scenes.",
  errorFileTooLarge: "That file is over {limit}. Trim it or pick a smaller one.",
  errorUnsupported: "This browser cannot read that file. Try a JPG, PNG, MP4, WebM, MP3 or WAV.",
  errorDecode: "That file could not be decoded. Try another copy of it.",
  errorExportUnsupported: "This browser cannot record video with sound. Keep your draft and try Chrome, Edge or Firefox.",
  errorExportFailed: "The recording stopped before it finished. Try the smaller output size.",
  errorExportScript: "The export script did not load, so nothing was recorded. Check your connection and try again in place — your edit is kept. You do not need to change the output size.",
  errorExportConnect: "The encoding script or WebAssembly could not be loaded — check your connection, then retry right here. Your edit is kept. You do not need to change the output size.",
  errorNoScenes: "Add at least one scene before previewing.",
  // paywall and plans
  offerTitle: "Keep the momentum going",
  offerResultTitle: "Your cut is ready — make the next one faster",
  offerBulletPresets: "Reusable style presets for your series",
  offerBulletVersions: "Save up to 3 tailored versions of an edit",
  offerBulletBatch: "Up to 30 finished versions each month",
  offerTerms: "Then {price}/month. Cancel anytime.",
  offerCta: "Start Creator — {price} first month",
  offerDismiss: "Not now",
  waitLine: "Free exports record in real time (about {free}s). Creator's lane finishes in about {paid}s.",
  waitCta: "Skip the wait",
  limitTitle: "You have reached the free plan's limit",
  limitLine: "Free: {free} {unit}. Creator: {paid} {unit}.",
  limitWorkaround: "Or trim the file and stay on the free plan.",
  planBadge: "Plan",
  perMonth: "/month",
  perYear: "/year",
  monthly: "Monthly",
  yearly: "Yearly",
  billedYearly: "Billed {price} yearly",
  saveYearly: "Save {amount} a year",
  checkoutCreator: "Start Creator",
  checkoutStudio: "Start Studio",
  freeCta: "Open the editor",
  recommended: "Recommended", selectTier:"Choose", existingBuyer:"Already subscribed?", manageBuyer:"Manage or cancel subscription", pricingPortal: "Manage or cancel subscription", pricingChecked: "Last checked", pricingYear: "Yearly", pricingMonth: "Monthly",
  currentPlan: "Current plan",
  manageBilling: "Manage billing",
  // contact
  contactEmail: "Your email",
  contactMessage: "Your message",
  contactSend: "Send message",
  contactSending: "Sending…",
  contactSent: "Message stored. We reply to your email address.",
  contactFailed: "The message could not be stored. Try again in a moment.",
  contactInvalid: "Add a valid email address and a message before sending.",
  // account
  signIn: "Sign in",
  signOut: "Sign out",
  accountMenu: "Account",
  // misc
  loading: "Loading…",
  close: "Close",
  backToEditor: "Turn script into scenes",
} satisfies Record<string, string>;

export type UiStringKey = keyof typeof primary;
export type UiStrings = Record<UiStringKey, string>;

/** Each secondary language, keyed by its locale code ("es", "pt"). Written
 * for that market, not translated word for word: its examples, units and
 * genres are the ones its visitors know. A key left out shows the primary
 * text, which QA reports on that locale's pages. */
const translations: Record<string, Partial<UiStrings>> = {
};

/** The strings of one language, the primary text filling any key it lacks. */
export function uiStringsFor(language: string): UiStrings {
  const code = (language || "").trim().toLowerCase();
  const own = translations[code] ?? translations[code.split("-")[0]] ?? {};
  return { ...primary, ...own } as UiStrings;
}

/** Fill "{name}" slots: formatMessage(t.errorFileTooLarge, { limit: "50 MB" }). */
export function formatMessage(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (slot, name: string) => (name in values ? String(values[name]) : slot));
}

/** A number as this language writes it (1,234.5 or 1.234,5). */
export function formatNumber(value: number, language: string, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(language || "en", options).format(value);
}

/** A price in its own currency, as this language writes it (R$ 29,90, 9,99 €). */
export function formatPrice(amount: number, currency: string, language: string): string {
  return new Intl.NumberFormat(language || "en", { style: "currency", currency }).format(amount);
}
