# Devpost submission text (paste and edit)

**Name:** Tandem

**Tagline:** Test your prompts on the real on-device models, let the cloud judge and repair them, and
route each model through Remote Config — with no app release.

**Links**

- Results from real runs, no sign-in: https://tandem-hybrid-ai-c67bd.web.app/#/results
- Live site and console: https://tandem-hybrid-ai-c67bd.web.app (landing page; "Sign in" opens the console)
- Live sample app (Counter): https://tandem-hybrid-ai-c67bd.web.app/counter/
- Code (Apache-2.0): https://github.com/rahulgunwanistudy-2005/Tandem
- Video: _(add after upload)_

## Inspiration

Firebase AI Logic's hybrid inference lets a web app prefer Gemini Nano and fall back to the cloud.
The fallback handles _availability_. Nothing handles _quality_: is the small on-device model good
enough for this particular prompt? Teams guess, ship, and find out from users. We wanted that to be a
test result.

## What it does

1. **Test on real devices.** Runners execute a feature's cases on the real on-device models —
   Gemini Nano in Chrome (`ONLY_ON_DEVICE`) and Apple Foundation Models on macOS — and on a cloud
   reference (`ONLY_IN_CLOUD`), k samples each. Any device-job
   answer that AI Logic reports as coming from the cloud is an integrity failure, never a pass.
2. **Judge.** Deterministic checks (JSON schema, equality, regex), plus a cloud judge for rubric
   cases, cached by output hash.
3. **Decide with statistics.** A model earns a feature only if n ≥ 30, there are no integrity
   failures, the 95% Wilson lower bound of the pass rate ≥ τ, and p95 latency ≤ the budget.
4. **Repair.** A cloud model proposes minimal, failure-aware edits for a failing device model from
   train failures only, keeping the rules the device already gets right. The candidate must pass train, holdout (with an overfit guard) and a non-inferiority check
   on every other target before it can reach a policy.
5. **Publish.** A Cloud Function writes the compiled policy into Remote Config; apps using
   `@tandem/runtime` (Counter on the web, Counter for Mac) apply it in seconds, with no release.
6. **Observe and roll back.** Content-free telemetry, hourly rollups, and automatic demotion of a
   route when the Wilson lower bound of its escalation or error rate crosses a threshold.

## What we found on real hardware

We tested two on-device models on the same M1: Gemini Nano in Chrome 158 and Apple Foundation
Models on macOS 27.2. On the triage prompt, Nano passed 51/80 (Wilson LB 0.53, p95 5.5 s, 43% of
cases flipped between samples) and Apple's model 68/80 (LB 0.76, p95 1.6 s), against 71/80 for
gemini-3.5-flash-lite. Neither cleared τ = 0.85, so Tandem kept triage in the cloud and wrote the
reason into the policy.

Then the repair loop. A blind rewrite by a cloud model scored better on the cloud model and worse
on both devices (Nano 51 → 39, Apple 68 → 58). The gates rejected both. Judged by a cloud model
alone, both ship. So we rebuilt the repair: a per-field failure report from the train split, rules
the device already gets right marked stable and protected, minimal edits, three candidates. One
candidate came within 0.006 of the train gate. A separate confirmation run with 4 samples per case
decided it: **151/160 on Apple's model (LB 0.897)**, train 99/104, holdout 52/56, non-inferior on
the cloud model (147/160). Accepted. We published it. Counter for Mac was already running on the
old policy. It printed "policy applied — no release" about 3 seconds later and now triages on the
Mac's own model in about 1.4 s, with the cloud as the verified fallback. We ran the same protocol on Nano. Measured alone in the evening, its p95 was 3.0–3.4 s, inside the
budget; the morning's 5.5 s came from sharing the chip with the Apple runner. The failure-aware
repair no longer hurt it (136/160 against 130/160 for v1), but about a quarter of cases still flip
between samples. The train gate rejected it (LB 0.787), so Nano stays in the cloud, and the policy
says why.

## How we built it

TypeScript monorepo. `packages/core` is a pure engine (checks, Wilson/Newcombe statistics, policy
compiler, repair gates, rollback; 117 tests, 100% line coverage). `packages/runtime-web` is
`tandem.generate()` on Firebase AI Logic with verified fallback, Remote Config real-time and
telemetry (75 tests, including a property test). Counter for Mac runs the same engine in Node with
the Apple helper as its device backend and AI Logic as its cloud. The console (Vite + React) is also the Chrome on-device
runner, with transactional job leases in Firestore. The Apple runner is a Swift helper on Apple's
`SystemLanguageModel` (the feature's JSON schema becomes a dynamic generation schema, so both
devices get constrained decoding) driven by the same lease queue and checks. Cloud Functions v2 handle publishing, pairing,
lease reaping, telemetry aggregation and rollback. App Check (reCAPTCHA Enterprise) protects AI
Logic and the callable functions. Firestore rules enforce the lease state machine and a field
allowlist that makes telemetry content-free.

## Challenges

- AI Logic's on-device path creates a new session per call, so latency includes session creation;
  Tandem measures it rather than hiding it.
- Nano is non-deterministic: 43% of triage cases flipped between two samples. Single-sample
  evaluation would have been misleading.
- The Firebase Apple SDK changed under us: version 13 removed the interim Foundation Models
  integration, and Firebase now plugs Gemini into Apple's own `LanguageModelSession`. On Apple the
  on-device side is Apple's `SystemLanguageModel`, so that is what the Apple runner tests.
- Production differs from the emulator: composite indexes, service-account roles and App Check
  enforcement all surfaced only against the real project, and are recorded in
  `docs/PLATFORM_NOTES.md`.

## What's next

An Android runner (the phone we had is not on the Gemini Nano device list), the runtime SDK on
Apple with `GeminiLanguageModel` as the cloud side, a τ dial with a Pareto
view of cost against quality, and custom-signal canaries in Remote Config.

## Built with

firebase-ai-logic, gemini-nano, gemini, remote-config, cloud-functions, firestore, app-check,
firebase-hosting, apple-foundation-models, swift, typescript, react, vite
