# Homepage recording check — strat-2026-12-18-c2289125

Reference: https://facelessvideo.org/ vertical example. Tested the local build in Chromium. Selected walk.webm and original.jpg together, split the following text into two scenes and confirmed 9:16:

```text
Split the script.

Check both scenes.
```

Both visuals used walk.webm, not the still. Duration / clip offset in seconds: 2 / 0 and 4 / 2. Preview advanced through 5.8 / 6 s and reset. After Export video, clicked Download WEBM. Reopened faceless-video.webm as a muted video and waited for ended: 720 × 1280, muted=true, 5.933 s. SHA-256 for this download: `a805753ce3b256865c1be7276c250a5682907c793fce59b819260a0978e67ff5`.

FFmpeg samples at 2 fps, checked with Tesseract on full frames and caption crops (500×90 at 110,880 enlarged to 160%):

- Samples 1–4: caption “Split the script.” identifiable despite adjacent OCR noise. The recording shows “Plan the route.” and “Pack the bags.” on separate lines.
- Samples 5–12: “Check both scenes.” in all eight caption crops. The recording still shows the script at sample 5, transitions through the split control, then shows “Scenes (2)” in samples 7–12. The four seconds include scrolling, not four seconds of stationary results.

These are sampled legibility checks, not a human reading-speed test or TikTok playback test. The table uses editor timings, not exact encoded duration.

Rebuilt homepage: script field spans y≈203–353 at 320×568 and y≈257–545 at 1440×900. One blank-line hint remains. The existing #film link brings the script field into view at both widths.
