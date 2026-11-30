# Demo video script (about 3 minutes)

Everything on screen is live: the production project `tandem-hybrid-ai-c67bd`, Gemini Nano in
Chrome and Apple Foundation Models on this Mac, Firebase AI Logic for the cloud models. Nothing is
precomputed.

## Before recording (10 minutes)

1. Open Chrome with Gemini Nano available (check: DevTools console → `await LanguageModel.availability()`
   says `"available"`).
2. Tab 1: <https://tandem-hybrid-ai-c67bd.web.app> → **Continue as guest** → **Start with the
   Counter demo**. (Or open the existing Counter project if you are signed in as its member.)
3. Tab 2: <https://tandem-hybrid-ai-c67bd.web.app/counter/>.
   Terminal: `node apps/apple-runner/dist/main.mjs` (already paired to the Apple project; to pair a
   new project, Devices & runner → Pair a phone, then `--pair <code>`).
4. Screen at 1440×900 or larger, browser zoom 100%, notifications off.
5. In Tab 1, start a Triage run before you start recording if you want a finished matrix to show
   (Triage → New run → targets `chrome:158` and the cloud reference, 2 samples). It takes ~10 min.

## Shots

| Time      | Screen                               | Say (roughly)                                                                                                                                                                                                                                                                                                             |
| --------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0:00–0:15 | Counter, a message, triage labels    | "Hybrid inference gives your app a fallback. It doesn't tell you whether the on-device model is _good enough_ for your prompt. Tandem does — with a test, not a guess."                                                                                                                                                   |
| 0:15–0:45 | Console → Triage run, matrix filling | "Tandem runs every case on the real Gemini Nano in this Chrome, `ONLY_ON_DEVICE`, and on a cloud reference. Green is a pass on device, blue in the cloud. An answer that came from the cloud during a device job is an integrity failure, never a pass."                                                                  |
| 0:45–1:00 | Terminal: Apple runner log           | "Same cases on the Mac's Apple Foundation Models. The runner leases its own model's jobs; every answer says `ON_DEVICE`, about 1.5 s each."                                                                                                                                                                               |
| 1:00–1:10 | Evidence table                       | "Nano passes 51 of 80, Apple's model 68, the cloud 71. Tandem routes on the 95% Wilson lower bound, not the average: 0.53 and 0.76 are under τ = 0.85, so neither device earns this feature yet. Nano flips on 43% of cases; Apple's model almost never."                                                                 |
| 1:10–1:45 | Repair card → gates panel            | "So ask a cloud model to fix the prompt for Nano. It only sees training failures. Its rewrite looks better — and scores better on the cloud model — but on Nano it drops to 39 of 80, and the rewrite for Apple drops it from 68 to 58. The train gate rejects both. Judged by the cloud alone, both would have shipped." |
| 1:45–2:20 | Publish → switch to Counter tab      | "Publish. A Cloud Function writes the policy into Remote Config. Watch Counter: _'policy applied — no release'_ in about three seconds. Every call shows where it ran, which prompt, which policy version."                                                                                                               |
| 2:20–2:45 | Observe page                         | "In the field, apps send content-free telemetry — no prompts, no outputs. If an on-device route starts escalating, auto-rollback demotes it with the same Wilson statistic, and logs an incident."                                                                                                                        |
| 2:45–3:00 | README results table                 | "Tandem: test on the real device, let the cloud judge and repair, publish what the evidence supports. Open source, Apache-2.0."                                                                                                                                                                                           |

## Facts to keep straight on camera

- Two on-device models were tested, both on this Mac: Gemini Nano (Chrome) and Apple Foundation
  Models (macOS 27.2). Do not imply Android or iPhone results.
- The Apple numbers are in the second Counter project (`PDU9JLO5OdJPGFu5IaTj`), the Nano numbers in
  the first; the README table has both.
- The numbers above are from the Nov 30 production runs; a new run will give slightly different
  numbers (Nano is non-deterministic). Read whatever the screen shows.
- The 3-second figure is the Reply policy publish observed on Nov 29 (publish 23:07:04 UTC, Counter
  updated by 23:07:07 UTC).
