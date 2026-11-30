# Demo video script (about 3 minutes)

Everything on screen is live: the production project `tandem-hybrid-ai-c67bd`, Gemini Nano in
Chrome and Apple Foundation Models on this Mac, Firebase AI Logic for the cloud models. Nothing is
precomputed.

## Before recording (10 minutes)

1. Tab 1: <https://tandem-hybrid-ai-c67bd.web.app> → (signed out you get the landing page; **Sign in**)
   → sign in as the guest that owns the Apple
   project (`PDU9JLO5OdJPGFu5IaTj`; the built-in browser tab is already signed in) → Triage.
2. Tab 2: <https://tandem-hybrid-ai-c67bd.web.app/counter/> (the web Counter, Chrome).
   Tab 3: <https://tandem-hybrid-ai-c67bd.web.app/#/results> (public results, for the last shot).
3. **Set the stage for the live switch.** Open the run `K6mB19Xc` (v1, v2) → **Publish to Remote
   Config**. That demotes `ios:afm-27.2` to the cloud (`ONLY_IN_CLOUD · LB_BELOW_TAU`), the state
   before the repair.
4. Terminal (large font, dark): `pnpm --filter @tandem/apple-runner build`, then
   `node apps/apple-runner/dist/counter.mjs`. It should print `triage vN → cloud (ONLY_IN_CLOUD,
LB_BELOW_TAU)` and four `● cloud` answers. Leave it running.
5. Second terminal, optional: `apps/apple-runner/run.sh` (the Apple runner, for the log shot).
6. Screen at 1440×900 or larger, browser zoom 100%, notifications off.

## Shots

| Time      | Screen                                      | Say (roughly)                                                                                                                                                                                                                                                                               |
| --------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0:00–0:15 | Counter for Mac terminal, `● cloud` lines   | "Hybrid inference gives your app a fallback. It doesn't tell you whether the on-device model is _good enough_ for your prompt. Right now this app sends every message to the cloud. Tandem decides that with a test, not a guess."                                                          |
| 0:15–0:40 | Console → Triage run `K6mB19Xc`, matrix     | "Tandem runs every case on the real on-device models (Apple's Foundation Models on this Mac, Gemini Nano in Chrome) and on a cloud reference. An answer that came from the cloud during a device job is an integrity failure, never a pass."                                                |
| 0:40–1:00 | Evidence table                              | "Apple's model passes 68 of 80; Nano 51 (and 68 when it had the chip to itself). Tandem routes on the 95% Wilson lower bound, not the average: 0.76 is under τ = 0.85, so this stays in the cloud, and the policy says why."                                                                |
| 1:00–1:25 | Gates panel, v2 row                         | "Ask a cloud model to rewrite the prompt and it looks better, and scores better on the cloud, but on Apple it drops from 68 to 58. On Nano, 51 to 39. The gates reject both. Judged by a cloud model alone, both ship."                                                                     |
| 1:25–1:55 | Run `u3om3R2q`: evidence + gates "Accepted" | "So Tandem's repair is failure-aware: per-field failures, the rules the device already gets right are protected, minimal edits, three candidates. One came close; a fresh 4-sample confirmation run decided: 151 of 160 on Apple, train, holdout and no regression on the cloud. Accepted." |
| 1:55–2:25 | **Publish** → cut to the Mac terminal       | "Publish. A Cloud Function writes the policy into Remote Config. Watch the app: _'triage policy applied — no release'_. Press Enter: every message now says **on device**, prompt v4, about 1.4 seconds — on the Mac's own model, with the cloud as the verified fallback."                 |
| 2:25–2:45 | Observe page                                | "In the field, apps send content-free telemetry, no prompts, no outputs. If an on-device route starts escalating, auto-rollback demotes it with the same statistic and logs an incident."                                                                                                   |
| 2:45–3:00 | Tab 3, public results page                  | "Every number here is on a public page, recomputed from the raw job records, no sign-in. Tandem: test on the real device, let the cloud judge and repair, publish only what the evidence supports. Open source, Apache-2.0."                                                                |

## Facts to keep straight on camera

- Judges can check every number without signing in: <https://tandem-hybrid-ai-c67bd.web.app/#/results>
  (say it in the last shot, and put it in the video description).

- Two on-device models were tested, both on this Mac: Gemini Nano (Chrome 158) and Apple Foundation
  Models (macOS 27.2). Do not imply Android or iPhone results.
- Only Apple earned the device, and only with the repaired prompt v4. Nano stays in the cloud: the
  same repair lifted it to 136/160 but ~25% of cases flip between samples (LB 0.786 < 0.85).
- Publish only from the Apple project. Remote Config has one parameter per feature, owned by the
  project that published it; a publish from the Nano project (`Vg36AiNk`) is refused (owner check
  run read-only against live Remote Config on Nov 30: Apple project allowed, Nano project refused).
- The Apple numbers are in the Apple Counter project (`PDU9JLO5OdJPGFu5IaTj`), the Nano numbers in
  the first project; the README table has both.
- The Mac Counter polls Remote Config every 10 s (no real-time stream without the web SDK), so the
  switch takes 0–10 s. The web Counter uses real-time updates (~3 s).
- The first on-device call after start takes ~4.5 s (model load); then ~1.2–1.5 s.
- Publishing the confirmation run again after step 3 makes it the next version (e.g. v4/v5); the
  number on screen will differ from the README. Read whatever the screen shows.
