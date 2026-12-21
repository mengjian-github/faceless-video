# Site memory

<!-- site-memory/1 -->

What this site's agents (the engineer, its repairs, the designer and the maker) decided and learned, so a mistake fixed once stays fixed.
Every build, repair and design run reads it first. It is your file: edit, add or delete any line, and add sections of your own.
One line per entry: `- date · what — why: reason (from where)`.
An owner decision that relays your words reads `- date · intent — owner's words: "…" — examples, not rules: … — why: …`: your words kept verbatim, the intent in one sentence, and what you named only as an example.

## Owner decisions
- 2026-12-21 · Fix only the verified payment effects in backend/payment-events.mjs for the Faceless Video site's first-payment entitlement recording, and add offline SQLite regression tests for them, leaving the UI, provider config and — owner's words: "Fix only verified payment effects in backend/payment-events.mjs and add offline SQLite regression tests. ... Preserve UI, provider config and prices. No external transactions. ... 修正无露脸视频站首笔付款的权益记录，区分完成结账和实际付款。" — examples, not rules: backend/payment-events.mjs; migrations 0004 and 0005 — why: The operator verified the specific checkout-vs-payment flaw on the current source and scoped the change narrowly with no external transactions. (from owner)

## Never do
_(none yet)_

## Product decisions
- 2026-12-17 · 沿 run_08d0e96c-aa9 合并确认 orq_rr4lby16sn，保留现站；指南仍列后续路由，未同步范围和实测前不加链接。 — why: 站主只要原指南和双向链接；现网回编锚点为 /#film，与七页预览稿不同。 (from run_06ab186d-f0b-design)
- 2026-12-17 · Retain Creator and Studio with separate approved checkout, leaving ordinary local editing and downloads free. — why: Owner explicitly kept paid plans, while frozen pricing excludes on-site purchases. (from run_50db7121-09f-design)

## Open issues
_(none yet)_

## Lessons
- 2026-12-17 · 设计校验的组件检查要在正文用英文名写明 Primary button、Secondary button、Slider、Upload area、Select、Input 及未就绪态；配方里 data: 地址会被平台移除，下拉箭头用 CSS 折角画。 — why: 本轮中文组件名连续两次被退回；select 箭头 data: SVG 被剥离后校验提示渲染与设计不符。 (from run_06ab186d-f0b-design)
- 2026-12-17 · Keep the prescribed test music WAV header in ToolSpec; check actual decoded sound and reopen downloads on devices. — why: The harness substitutes playable fixtures. The design browser was unavailable, so source checks are not playback or responsive proof. (from run_50db7121-09f-design)
