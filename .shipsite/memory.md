# Site memory

<!-- site-memory/1 -->

What this site's agents (the engineer, its repairs, the designer and the maker) decided and learned, so a mistake fixed once stays fixed.
Every build, repair and design run reads it first. It is your file: edit, add or delete any line, and add sections of your own.
One line per entry: `- date · what — why: reason (from where)`.
An owner decision that relays your words reads `- date · intent — owner's words: "…" — examples, not rules: … — why: …`: your words kept verbatim, the intent in one sentence, and what you named only as an example.

## Owner decisions
- 2026-12-21 · Fix only the wrong error message shown when the export dependency fails to load, preserving all other content, features and the recently shipped payment events and offline checkout tests. — owner's words: "只修导出依赖加载失败时给错提示的问题。正式站分别在 1440、320 宽，仅阻断动态编码脚本，在线和断网都误报录制提前结束并建议降低分辨率。恢复脚本后不改分辨率都能导出。请沿 components/native/film.ts 的 import('./portable') 区分模块加载失败和已加载后的执行/录制失败，在 Editor.tsx 接收具体原因并沿现有语言文案处理。编码脚本或 wasm 加载不可用时明确提示检查连接并原地重试，告知编辑进度已保留，不能因网络资源失败建议降低尺寸。不要吞掉执行异常，保留用户取消、真实录制失败、空文件和不支持格式的分支。保留所有文稿、四个场景、音视频素材、时间轴、输出尺寸和匿名本地导出，不导航、不自动刷新、不自动切云。实测正常导出，阻断加载后原尺寸重试和真实录制失败反例。保留刚上线的支付事件及离线结账测试。 保留现有其他站内功能和运营改动，沿正常质量、" — examples, not rules: 恢复脚本后不改分辨率都能导出; 原尺寸重试和真实录制失败反例 — why: The operator scoped this run to a single defect found in production and wants no collateral changes. (from owner)
- 2026-12-21 · Fix only the verified payment effects in backend/payment-events.mjs for the Faceless Video site's first-payment entitlement recording, and add offline SQLite regression tests for them, leaving the UI, provider config and — owner's words: "Fix only verified payment effects in backend/payment-events.mjs and add offline SQLite regression tests. ... Preserve UI, provider config and prices. No external transactions. ... 修正无露脸视频站首笔付款的权益记录，区分完成结账和实际付款。" — examples, not rules: backend/payment-events.mjs; migrations 0004 and 0005 — why: The operator verified the specific checkout-vs-payment flaw on the current source and scoped the change narrowly with no external transactions. (from owner)

## Never do
_(none yet)_

## Product decisions
- 2026-12-17 · 沿 run_08d0e96c-aa9 合并确认 orq_rr4lby16sn，保留现站；指南仍列后续路由，未同步范围和实测前不加链接。 — why: 站主只要原指南和双向链接；现网回编锚点为 /#film，与七页预览稿不同。 (from run_06ab186d-f0b-design)
- 2026-12-17 · Retain Creator and Studio with separate approved checkout, leaving ordinary local editing and downloads free. — why: Owner explicitly kept paid plans, while frozen pricing excludes on-site purchases. (from run_50db7121-09f-design)

## Open issues
- 2026-12-24 · facelessvideo.org live fulfillment runs through the owner's shared Stripe relay (owner-payments-f85d35b0.xjtumj.workers.dev/stripe) into POST /api/pay/relay with OWNER_RELAY_SECRET; check_site_setup will always report "n — why: Verified 2026-12-24: exactly one live enabled relay endpoint with all 7 events, signed probe /probe/prj_11fa7477-eee → 204 + X-Shipsite-Relay-Host: facelessvideo.org (wrong host 503), deployed handler has retry-safe payment_events/payment_refunds fulfillment,  (from run_bf493334-178)

## Lessons
- 2026-12-30 · Daily growth pick "which app is best for video voice editing" is a duplicate: live /video-voice-editing already has that exact title and h1 (verified on ver_a0cbdb04-9fa). Never re-pick or re-attempt add_page for it; its — why: The same pick was refused as duplicate on 12-28 and reappeared on 12-31; re-attempting wastes the daily build and risks disturbing a running experiment. (from dijiang:turn_ebe1b926734f4c61b86c)
- 2026-12-30 · ai baby dance video free / ai dance video 类关键词要求照片转舞蹈动画能力，本站编辑器（本地照片+字幕+旁白+音乐拼接）不具备，add_page 会以需完整规划被拦；这是缺功能不是缺内容，不要换措辞重试，也不要在每日增长里自行立项新动画引擎。 — why: run_2d7fa155-d25 blocked add_page_needs_full_planning；源码核对 ver_a0cbdb04-9fa 无照片动画能力，PRD 禁止虚构 AI 能力。 (from dijiang:turn_27e9e244d3354c98a1b2)
- 2026-12-24 · `wrangler secret bulk` reads a JSON object {"KEY":"value"}; a JSON array makes secrets literally named "0" and "1" (delete them with `wrangler secret delete 0` etc.) — pipe an object from stdin, e.g. printf '{"GOOGLE_CLI — why: This site's preview Worker briefly held bogus secrets 0 and 1 from an array payload; they had to be deleted before check_site_setup was clean. (from run_ef62ee04-154)
- 2026-12-17 · 设计校验的组件检查要在正文用英文名写明 Primary button、Secondary button、Slider、Upload area、Select、Input 及未就绪态；配方里 data: 地址会被平台移除，下拉箭头用 CSS 折角画。 — why: 本轮中文组件名连续两次被退回；select 箭头 data: SVG 被剥离后校验提示渲染与设计不符。 (from run_06ab186d-f0b-design)
- 2026-12-17 · Keep the prescribed test music WAV header in ToolSpec; check actual decoded sound and reopen downloads on devices. — why: The harness substitutes playable fixtures. The design browser was unavailable, so source checks are not playback or responsive proof. (from run_50db7121-09f-design)
