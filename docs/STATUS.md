# STATUS

_Last updated: 2026-11-30 18:40 IST._

## Clock

The brief was written for a Nov 17 start. **Work actually started Nov 25, 04:08 IST.** That leaves
~5.5 days to the hard deadline (Dec 1, 03:30 IST) and ~5.5 days to the internal target (Nov 30,
18:00 IST). The 13-day plan in the brief is compressed into the schedule below. Scope decisions
follow the brief's §8 ladder; nothing on the never-cut list moves.

| Day (IST)      | Build                                                                                                                                   | Rahul                                                                                                                       |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| **Wed Nov 25** | contracts, `core` (stats/compiler/gates/budget) + tests, rules + rules tests, CI, console shell, web runtime, Chrome runner             | quota account (**closes 23:30 IST today**), Firebase project + products, free disk, Chrome gate check, Android device check |
| Thu Nov 26     | console end-to-end on real Chrome Nano: features, cases, leasing, cloud reference, judge + cache, live matrix; Android runtime + runner | pair Android phone, register debug tokens                                                                                   |
| Fri Nov 27     | Android Counter; cross-device matrix; repair loop with gates; compiler; `publishPolicy`; realtime application                           | run cases on phone                                                                                                          |
| Sat Nov 28     | telemetry, aggregation, Observe, `autoRollback`, τ dial + Pareto; iOS only if hardware exists; design QA pass                           | iPhone (if any)                                                                                                             |
| Sun Nov 29     | hardening, Hosting deploy, README/ARCHITECTURE/ADRs final, **record video**                                                             | record + upload                                                                                                             |
| Mon Nov 30     | buffer; submit by 18:00 IST                                                                                                             | submit on Devpost                                                                                                           |

## Hardware audit (from this Mac, 2026-11-25)

| Item         | Found                                                  | Verdict                                                                                                                           |
| ------------ | ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| Mac          | Apple M1, **8 GB** unified memory, macOS 26.3          | —                                                                                                                                 |
| Free disk    | **21 GiB** on `/` (14 GB in `~/Library/Caches`)        | **Below Chrome's 22 GB gate.** Must free space.                                                                                   |
| Chrome       | 158.0.8127.37 (desktop)                                | Version OK (≥ 139). GPU path needs > 4 GB VRAM; the 16 GB-RAM CPU path is not met. **Confirm at `chrome://on-device-internals`.** |
| Xcode        | Command Line Tools only, no Xcode.app                  | iOS build impossible until Xcode is installed (needs ~15–20 GB more disk).                                                        |
| Android      | `adb` present; no SDK, no Gradle; JDK 24               | Need Android SDK (Studio or cmdline-tools). JDK 21 recommended for AGP. Device: **unknown — ask Rahul.**                          |
| Firebase CLI | not installed                                          | Installing as a dev dependency (`firebase-tools`) so the repo is self-contained.                                                  |
| GitHub       | remote `rahulgunwanistudy-2005/Tandem` (public, empty) | push via git credential helper.                                                                                                   |

Open questions for Rahul are in the "Blocked" section.

## Done (Nov 25, morning)

- Repo scaffold, `CLAUDE.md`, Apache-2.0 `LICENSE`, ESLint (no `any` / no Firebase / no Node in
  `core`), Prettier, CI (lint, types, core coverage gate, rules on emulator, gitleaks).
- Platform docs re-verified → `docs/PLATFORM_NOTES.md` (differences from the brief listed there).
- `contracts/`: 9 JSON Schemas + golden fixtures (valid and deliberately invalid).
- `packages/core`: Wilson/Newcombe stats (checked against Newcombe 1998 reference values),
  deterministic checks + integrity, evidence, compiler, resolver, repair gates, token budget with
  calibration, rollback, Pareto dial, stratified split, canonical hashing. **113 tests, 100% lines,
  95.5% branches.**
- `firebase/`: rules with job-lease state machine, telemetry allowlist, pairing codes; **19 emulator
  tests**, mutation-checked.
- ADRs 0001–0005, README skeleton (claims only what exists).

## Done (Nov 25, evening)

- `packages/runtime-web` (`@tandem/runtime`): `createTandem()` / `tandem.generate()` with
  **verified fallback** — resolve the published rule for this model, check Prompt API availability
  and the on-device token budget, retry `BUSY` with jittered backoff, reject any device-call answer
  not labelled `on_device` (`INTEGRITY_CLOUD_ANSWER`), validate output against the feature schema,
  escalate per the rule's mode. Policies from Remote Config (`tandem_policy_<featureId>`) with
  real-time `onConfigUpdate` → `activate` → reload of only the updated keys; bad or older publishes
  are rejected and the last good policy stays live. Content-free telemetry batched into
  `projects/{pid}/telemetry_raw` (allowlist = schema = rules), flushed on page hide.
  **74 tests, 100% lines, 95.9% branches**, including a property test (300 random scenarios) that
  only schema-valid answers are returned, `ON_DEVICE` is reported only for a real device answer,
  and every call emits exactly one schema-valid event containing no input text. That property test
  caught a real mislabelling path (a cloud call reported as on-device), now fixed.
- SDK behaviour read from the installed `@firebase/ai` 3.1.0 source and recorded in
  `PLATFORM_NOTES.md` (lowercase enum values; `ONLY_ON_DEVICE` waits on a download that needs a
  user gesture; new session per call; `systemInstruction` not forwarded to Chrome).
- **Not yet verified on hardware**: no real Gemini Nano call has been made through the runtime.

## Done (Nov 26, night)

- **First real on-device run.** `apps/console` drove a 40-job triage run on Chrome 158's Gemini
  Nano on this M1: every answer labelled `on_device`, **12/40 pass**, Wilson LB 0.181, p50 3.9 s /
  p95 9.8 s. The compiler routed `chrome:158` to the cloud (`LB_BELOW_TAU`) and `publishPolicy`
  (functions emulator) recorded v1. Numbers in `PLATFORM_NOTES.md`.
- `apps/console` (Vite + React): emulator mode, anonymous/Google sign-in, Counter demo seed
  (triage 40 cases, reply 16 cases with rubrics), runner loop with transactional leases and
  heartbeats, cloud reference runner, judge with output-hash cache, live matrix, Wilson evidence,
  compile + diff + publish, devices page with pairing codes. 26 tests, 99% lines on runner/judge/plan.
- `functions/`: `publishPolicy` (membership, shape, next-version concurrency, RC JSON parameter,
  Firestore record), `claimPairing`, `reapLeases`; esbuild bundle; 20 tests.
- Rules: members' consoles lease `cloud:*` reference jobs (emulator test added, 20 rules tests).
- Core fix: a device error with no answer is an error, not an integrity failure.
- Bugs found by running it for real: a just-created project was opened before it committed (rules
  denial ended the runner's listener) and StrictMode disposed the runner's queue. Both fixed.
- Firebase: GCP project **`tandem-hybrid-ai`** created under the gcloud account. Adding Firebase to
  it returns 403 until that account accepts the Firebase terms in the console (see Blocked).

## Done (Nov 26, early morning)

- **Repair loop** (`apps/console/src/repair.ts`, `RepairPanel.tsx`): the cloud repair model sees
  train failures only; its candidate is saved as an immutable variant and runs beside the parent on
  every target; the three core gates decide. **The compiled policy only ever contains the parent and
  candidates accepted for that target** — a candidate that merely scores well never reaches a policy.
- **Second real Nano run — human v2 beside v1** (same 40 cases, one run, Chrome 158 / M1):
  v1 **20/40** (LB 0.352, p50 3.2 s / p95 4.4 s), v2 **26/40** (LB 0.495, p50 3.7 s / p95 4.9 s),
  0 integrity failures. v2 defines each intent, says English is `en`, and makes low urgency explicit.
  The gates **rejected v2 at train: n = 28 < 30** (28 train cases × 1 sample) — the panel says so.
  v1's 12 → 20 swing between identical runs is mostly the per-sample 4 s latency check (session
  creation dominates); a 2-sample run is needed to clear n ≥ 30. (These run docs were lost from the
  local emulator when a restart cut the export short; the numbers above were read off the live page.)
- `functions/`: **`aggregateTelemetry`** (hourly rollups per feature × model, recomputed from raw so
  reruns are idempotent) and **`autoRollback`** (Wilson LB of escalation/error rate over the last
  hour, live policy version only → next version with the rule on the cloud + an incident). Policy
  writes now claim the version in Firestore before Remote Config and release it if RC rejects.
  Both verified in the emulator on real Counter telemetry. 25 function tests.
- **`apps/counter-web`**: Counter support inbox on `@tandem/runtime`; every label is a live
  `tandem.generate()`, with provenance (backend as reported by AI Logic, variant, policy version,
  latency, escalation) and a flash when a published policy arrives. Ships policy v0 (all cloud).
- **Observe page**: 24 h of field telemetry per feature × model, Wilson bounds vs rollback
  thresholds, incidents.
- **Bug found by running it:** every AI Logic cloud error was classified `QUOTA` (a bare `/rate/`
  matched "gene**rate**Content" in the URL). Fixed in core with a regression test on the real message.

## Done (Dec 1, ~02:25 IST): one design system, usable new projects

- The console is dark again (owner's call); it shares the public pages' type (Schibsted Grotesk) and the two signal
  colours, while the landing and results pages stay light. Code boxes and the log sit a step darker.
- New project overview: header with the project id, a features table (cases, latest run, live
  routing per model), a runner status card and a "Getting started" checklist ticked from live data.
- Empty projects are usable: "New feature" (name, system instruction, template with {{input}},
  JSON output schema) creates the feature and its v1, then opens Cases with a check on the
  schema's first required field. A new feature id has no Remote Config owner, so it publishes.
- Google sign-in provider enabled by the owner (verified read-only: google.com enabled).

## Done (Dec 1, ~01:25 IST): first-run fixes for judges

- Checked the signed-out path in a clean browser: guest sign-in, new Counter project, Triage run.
  The cloud reference finished jobs at ~1.3 s each; App Check passed.
- Sign-in: "Continue as guest" is now the primary button. Google sign-in failed because the Google
  provider is not enabled in Firebase Auth; it now explains itself and points to guest.
- Overview has a "Start here" guide (Start run → watch the matrix → policy / results page).
- A run no longer targets this browser's Gemini Nano unless it is available, so a run cannot wait
  forever on a device that will never pick up its jobs. The run form says why.
- Devices page explains that runners work only on runs (turned on with no run, they wait).

## Done (Dec 1, early): public landing page

- **Landing page** (`apps/console/src/ui/Landing.tsx`), after the Metafi SaaS layout on Dribbble,
  light, with the console's two signal colours only: grid hero, the real console in a browser frame
  with the 151/160 proof card and the Counter for Mac output, a "how it works" bento (six real matrix
  rows, Wilson LB bars, integrity check, gates, Remote Config publish, telemetry fields from the
  schema), the three public runs, and a closing call to the results.
- Routing: signed-out visitors at `#/` get the landing page, `#/home` always shows it, `#/signin`
  is the sign-in card; signed-in users still go straight to their project (checked on the demo
  tab). Every number on the page lives in `landingFacts.ts` and `test/landing.test.ts` recomputes
  each one, and the matrix rows, from the published snapshots (console: 47 tests).
- Screenshot `docs/img/landing.png` for the README and Devpost gallery. Deployed.
- **Design pass, landing and results:** the first version read as a template (identical rounded
  cards, eyebrow labels, arrows, system font). Now one light system for both public pages: Schibsted
  Grotesk on a real type scale, the hero kept after Metafi, "how it works" as six numbered pipeline
  steps beside the real artifacts with rules instead of boxes, the runs as a list with large figures,
  no gradient panel. The results page shares the nav and type and turns the console's own tables
  light through scoped tokens, so its numbers still come from the same components. Tabular figures
  only on whole numbers (the font widens "." in tabular mode). Checked at 1440 px and 375 px.

## Done (Nov 30, night): public results, screenshots, Remote Config ownership

- **Public results page** `#/results` (no sign-in): the Apple confirmation run, the rejected blind
  rewrite and the Nano confirmation run, exported read-only from production Firestore into
  `apps/console/public/results/` (lease owners and creator uids stripped), rendered with the same
  `evidenceOf` / `gateRun` / matrix code as the run page, with the per-sample drawer. Linked from
  the sign-in card. `results.test.ts` recomputes the headline numbers from those files (44 console
  tests).
- **README screenshots** (`docs/img/`): the accepted Apple run, the rejected blind rewrite, and
  Counter for Mac switching routes live. Rendered at 2× from the production page markup and the
  real Counter log.
- **Remote Config ownership** in `publishPolicy` (below). 29 function tests.

## Done (Nov 30, evening): Nano re-run with repair v2

- macOS 27 now blocks reading Chrome's data folder, so the scratch-profile clone no longer works;
  Nano ran in the user's own Chrome 158 (Claude in Chrome), in a fresh Counter project
  `Vg36AiNkFSYT7H2gydFn` created through the guest flow (no hand-edited membership).
- Baseline `pvY7hWLE` (40 × 2): Nano v1 68/80 (LB 0.756), **p95 3.4 s** (alone on the M1; the
  morning's 5.5 s was with the Apple runner busy), cloud 74/80.
- Repair `uQS4GTbE`: v2 58/80, v3 65/80, **v4 71/80**, v1 68/80; all rejected at train (v4 48/52,
  LB 0.818). Confirmation `kFXfRgC1` (40 × 4): v1 130/160 (LB 0.745), v4 136/160 (LB 0.786),
  train 90/104 (LB 0.787) → **rejected**. ~25% of cases flip between samples. Not published.
- **Shared Remote Config parameter, fixed:** Remote Config holds one parameter per feature
  (`tandem_policy_<feature>`) for the whole Firebase project, so a publish from one Tandem project
  would have replaced the rules (and version counter) another project published. `publishPolicy`
  now tags the parameter with the publishing project and refuses a publish from any other
  (`failed-precondition`); an untagged parameter belongs to the project holding its source runs.
  Deployed; the live triage parameter (from `u3om3R2q`) is owned by the Apple project. Merging
  rules across projects was rejected: variant ids (v2, v4…) mean different prompts in each project.
  Ownership never outlives the owner: a tag naming a deleted project, or an untagged parameter
  whose source runs are in no project, is unowned, so deleting a project cannot lock a feature.
  The refusal names the owning project. Checked read-only against live Remote Config (template
  v6): triage is owned by the Apple project (`PDU9JLO5`), reply by the first project
  (`C8ZxbNxF`, run `OgdeZUQP`, Nov 29); each feature accepts a publish only from its owner.
- **Pre-recording check:** the exploratory run `tjlaGPow` was still listed as running with all 640
  jobs done; opening it marked it complete. Docs versions and numbers cross-checked; README test
  counts updated.

## Done (Nov 30, midday): Apple earns the device

- **Repair v2** (`apps/console/src/repair.ts`): per-check, per-field failure report from train
  only; fields the device already gets right are STABLE and a candidate that rewrites them is
  dropped; minimal edits; 3 candidates with different strategies in one run. 40 console tests.
- Exploratory run `tjlaGPow` (40 × 2): Apple v1 66/80, v3 72/80, **v4 75/80**, v5 64/80; all
  rejected at train (v4 49/52, LB 0.844 < 0.85).
- Confirmation run `u3om3R2q` (v1 + v4, 40 × 4): Apple v1 132/160 (LB 0.759), **v4 151/160
  (LB 0.897)**; cloud v1 146/160, v4 147/160. Gates: train 99/104 (LB 0.892), holdout 52/56
  (LB 0.830), non-inferior → **accepted**. Policy `ios:afm-27.2 → PREFER_ON_DEVICE · v4 · PASSED`
  published (triage v1, then a v2 demote / v3 re-promote round trip). Live now: v3, Apple on device.
- **Counter for Mac** (`apps/apple-runner/src/counter.ts`): the same `TandemEngine`, Apple helper
  as the device backend, AI Logic as the cloud, Remote Config by REST (Installations + fetch, 10 s
  poll). Applied the publish ~3 s after it; triage on device at ~1.4 s (first call ~4.5 s).
- Runtime fix: any non-cloud model id is a device client (Apple clients were routed to the cloud).
- Runner throughput: 3 loops per Apple runner with serialised inference (latency excludes queue
  wait); workers pick among the 8 oldest queued jobs (claim contention 9 → ~25 jobs/min).

## Done (Nov 30, Apple)

- **Second on-device platform: Apple Foundation Models** on this M1 (macOS 27.2.1, Xcode 27.2).
  `apps/apple-runner`: Swift helper `tandem-afm` (only `SystemLanguageModel`, no network code;
  JSON schema → `DynamicGenerationSchema` for constrained decoding) + a Node runner that reuses the
  console's lease queue, catalog and `@tandem/core` checks unchanged. Paired through
  `claimPairing` like any device. 8 tests (integrity mapping, protocol, ordering).
- Firebase Apple SDK 13 removed the interim Foundation Models API recorded on Nov 25; the Apple
  section of `PLATFORM_NOTES.md` is rewritten from the 13.2.0 source and the macOS 27.2 SDK.
- Real runs (Counter project 2, `PDU9JLO5OdJPGFu5IaTj`): triage Apple v1 **68/80** (LB 0.756,
  p95 1.6 s, 0% flaky; an earlier run 67/80, LB 0.742), cloud 71/80. Repair v2 for Apple: Apple
  **58/80**, cloud 74/80 — **rejected at train** (38/52, LB 0.597). Reply: Apple 4/32, cloud 9/32.
- Android: the Moto G85 is not on Google's ML Kit GenAI device list, so there is no Android run.
- README, demo script and Devpost text carry both devices.

## Done (Nov 29–30, production)

- Firebase project **`tandem-hybrid-ai-c67bd`** (Blaze, ₹450 budget alert): Auth (anonymous +
  Google), Firestore nam5 with rules + indexes + TTL, AI Logic, App Check (reCAPTCHA Enterprise)
  on both web apps, Functions v2 in us-central1 (all five deployed, schedulers enabled), Remote
  Config template, Hosting: console at `/`, Counter at `/counter/`.
- **Real runs on production** (Chrome 158 Gemini Nano on the M1, AI Logic cloud models):
  triage v1 on Nano **51/80** (LB 0.528, 43% flaky, 0 integrity failures) vs flash-lite 71/80
  (LB 0.800). `gemini-4-hydrogen` repair v2: Nano **39/80**, cloud 72/80 — **rejected at train**
  (21/52, LB 0.282). Reply (judged by `gemini-3.8-flash`): Nano 1/32, cloud 5/32.
- Policies triage v1 and reply v1 published through `publishPolicy` → Remote Config; Counter
  applied reply v1 in about 3 s with no reload.
- Content-free telemetry from Counter (16 events) aggregated by the scheduled `aggregateTelemetry`;
  the Observe page shows it per feature × model. No incidents (no device route is live to demote).
- Fixes found on production: QUOTA misclassification (core), Counter waiting for the first RC
  fetch, the policies composite index, service-account roles. All in `PLATFORM_NOTES.md`.
- README results table, `docs/DEMO_SCRIPT.md`, `docs/SUBMISSION.md` (Devpost text).

## Next

1. **Record the video** from `docs/DEMO_SCRIPT.md` (≤ 3 min) and upload it.
2. **Submit on Devpost** with `docs/SUBMISSION.md` by **Nov 30 18:00 IST** (hard: Dec 1 03:30 IST).
3. After submission: Apple runtime SDK (`GeminiLanguageModel` as the cloud side), τ dial + Pareto.

## Blocked (needs Rahul)

1. The video recording and the Devpost submission (only the entrant can do these).

## Decisions

- **D1 — compressed schedule** (above). Web + Android are the two guaranteed platforms; iOS is
  attempted only if an Apple Intelligence iPhone and Xcode are both available by Nov 28.
- **D2 — Firebase CLI as a workspace dev dependency** rather than a global install, so a fresh
  clone works with `pnpm exec firebase`.
- **D3 — `firebase.json` at the repo root** (not under `firebase/`) because the CLI resolves it from
  the working directory; rules, indexes and the RC template live in `firebase/`.
- **D4 — repair margins:** holdout slack 0.10, regression non-inferiority margin 0.10 (ADR 0003).
- **D5 — default project id `demo-tandem`** so emulators run offline with no real project.
- **D6 — gates before the compiler:** `publishable` evidence = parent + gate-accepted candidates.
- **D7 — no Xcode needed for web/Android.** With no iPhone, Apple Foundation Models can still be a
  second platform through the iOS Simulator / a Mac target on this M1 (Apple Intelligence is on),
  but that needs Xcode 26 from the App Store.
- **D8 — production shortcuts recorded, not hidden:** Remote Config template published by REST
  (CLI deploy blocked by a quota-project error); budget in INR. Both in `PLATFORM_NOTES.md`.
- **D9 — web is the one tested platform.** The cut ladder allows dropping iOS; Android also lacks
  hardware. The README states it plainly rather than implying cross-platform results.
- **D10 — Apple runner = Swift inference helper + shared TypeScript runner.** The deterministic
  checks stay one implementation (`@tandem/core`) for every device instead of a Swift port, and
  the helper's lack of network code is what makes its `ON_DEVICE` label true.
- **D12 — confirmation run before publish.** The exploratory run picks a candidate; a separate
  run with more samples decides the gates on its own evidence. We ran it because v4 came close,
  and the README says so; the repair model never sees holdout cases.
- **D13 — Mac Counter polls Remote Config** (10 s) because the RC real-time stream needs the web
  SDK, which does not run in Node.
- **D11 — Apple runs in a second Counter project.** A reboot wiped the scratch browser profile that
  was the first project's member; adding a member by hand in Firestore was declined, so a fresh
  guest created a new Counter demo with the same 40 cases.
