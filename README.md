# Tandem

[![CI](https://github.com/rahulgunwanistudy-2005/Tandem/actions/workflows/ci.yml/badge.svg)](https://github.com/rahulgunwanistudy-2005/Tandem/actions/workflows/ci.yml)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)

> Tandem runs your prompts on the real on-device models, has a cloud model judge and repair the
> failures, and publishes per-model routing to your app through Remote Config, with no app release.

**The fallback is not the feature. Knowing which prompts have earned the device is, and that is a test
result.**

Entry for Google's **#BuildHybridAI 2026** (Firebase AI Logic hybrid inference).

**Live:** console at <https://tandem-hybrid-ai-c67bd.web.app> · sample app Counter at
<https://tandem-hybrid-ai-c67bd.web.app/counter/> (Firebase Hosting, App Check with reCAPTCHA
Enterprise, Firebase AI Logic, Remote Config real-time, Cloud Functions v2).

## What it found on real hardware (Nov 30, 2026)

Every number below comes from real runs on the production project, on **two on-device models on
the same Apple M1 (8 GB)**:

- **Gemini Nano** in Chrome 158, through Firebase AI Logic `ONLY_ON_DEVICE`;
- **Apple Foundation Models** (the on-device `SystemLanguageModel`, macOS 27.2.1), through the
  Tandem Apple runner ([`apps/apple-runner`](apps/apple-runner));

with `gemini-3.5-flash-lite` through AI Logic `ONLY_IN_CLOUD` as the cloud reference in each run.
Counter's triage feature, 40 hand-written cases × 2 samples per target, the same deterministic
checks for every target.

| Prompt                      | Target                              | Passes | Wilson LB₉₅ | p50 / p95     | Flaky | Integrity failures | Route          |
| --------------------------- | ----------------------------------- | ------ | ----------- | ------------- | ----- | ------------------ | -------------- |
| v1 (human)                  | Gemini Nano, Chrome 158             | 51/80  | 0.528       | 3.4 s / 5.5 s | 43%   | 0                  | cloud — LB < τ |
| v2 (cloud repair for Nano)  | Gemini Nano, Chrome 158             | 39/80  | 0.381       | 3.5 s / 5.0 s | 38%   | 0                  | **rejected**   |
| v1 (human)                  | gemini-3.5-flash-lite (cloud)       | 71/80  | 0.800       | 1.2 s / 1.4 s | 3%    | 0                  | reference      |
| v2 (cloud repair for Nano)  | gemini-3.5-flash-lite (cloud)       | 72/80  | 0.815       | 1.2 s / 1.4 s | 0%    | 0                  | reference      |
| v1 (human)                  | Apple Foundation Models, macOS 27.2 | 68/80  | 0.756       | 1.5 s / 1.6 s | 0%    | 0                  | cloud — LB < τ |
| v2 (cloud repair for Apple) | Apple Foundation Models, macOS 27.2 | 58/80  | 0.619       | 1.7 s / 1.8 s | 0%    | 0                  | **rejected**   |
| v1 (human)                  | gemini-3.5-flash-lite (cloud)       | 71/80  | 0.800       | 1.3 s / 1.7 s | 3%    | 0                  | reference      |
| v2 (cloud repair for Apple) | gemini-3.5-flash-lite (cloud)       | 74/80  | 0.846       | 1.3 s / 1.5 s | 5%    | 0                  | reference      |

- **Apple's model is the better on-device model for this prompt**: 68/80 against Nano's 51/80,
  p95 1.6 s against 5.5 s, and almost no sample-to-sample flips (0–3% against 43%). An earlier
  Apple run gave 67/80 (LB 0.742), so the number is stable. It still does not earn the device at
  τ = 0.85 (LB 0.756), so triage stays in the cloud on both — and the reason is in the policy.
- **The repair loop made the device model worse, twice.** `gemini-4-hydrogen`, shown only the
  **train** failures, rewrote the prompt for each device model. Both rewrites scored as well or
  better on the cloud model (72/80 and 74/80), and both made the device they were written for
  worse: Nano 51 → 39, Apple 68 → 58. The train gate rejected both (Nano 21/52, LB 0.282; Apple
  38/52, LB 0.597), so neither reached a policy. Judged by a cloud model alone, both prompts ship.
- On Nano, 43% of cases got a pass on one sample and a fail on the other; a single sample hides
  that. Apple's model was close to deterministic on the same cases.
- The compiled policy (v1: `chrome:158 → ONLY_IN_CLOUD, LB_BELOW_TAU`) was published through the
  `publishPolicy` function into Remote Config, and the running Counter app applied it through
  real-time updates **about 3 seconds later, with no reload and no release**.
- The reply feature (16 cases with rubrics, judged by `gemini-3.8-flash`): Nano 1/32, Apple 4/32,
  the cloud reference 5/32 and 9/32 in the two runs. The judge is strict, and right: the v1 prompt
  never asks for what the rubrics require, and the cloud model once answered an English customer
  in Danish.

**Integrity on both devices.** Chrome jobs are pinned `ONLY_ON_DEVICE` and an answer whose
`inferenceSource` is not `ON_DEVICE` fails. Apple jobs run in a helper that only ever constructs
`SystemLanguageModel` and has no network code; macOS 27's Private Cloud Compute model is a
different type it never touches. 0 integrity failures in every run above.

Android was not tested: the phone on hand (Moto G85) is not on Google's Gemini Nano device list.

## The loop

```
 AUTHOR ──► TEST ──► JUDGE ──► REPAIR ──► PUBLISH ──► OBSERVE ──► ROLL BACK
 feature    real      cloud     cloud      Remote      runtime     automatic
 + cases    devices   verdicts  rewrites   Config      telemetry   demotion
```

## The routing rule (implemented: [`packages/core/src/compiler.ts`](packages/core/src/compiler.ts))

For each (feature, prompt variant, device model) a run produces `n = cases × k samples`. A sample
passes only if its deterministic checks pass, the cloud judge passes it (when the case has a rubric),
and the answer really came from the device. Then:

```
route to device (PREFER_ON_DEVICE)  ⇔  n ≥ 30
                                    ∧  integrity failures = 0
                                    ∧  WilsonLB₉₅(passes, n) ≥ τ        (τ = 0.85 by default)
                                    ∧  p95 latency ≤ feature budget
otherwise ONLY_IN_CLOUD, with the reason recorded in the policy.

WilsonLB(p̂, n) = ( p̂ + z²/2n − z·√( p̂(1−p̂)/n + z²/4n² ) ) / (1 + z²/n),   z = 1.96
```

A perfect 20/20 does **not** earn the device (LB 0.839); 30/30 does (LB 0.886). Untested models
always route to cloud. Why Wilson: [ADR 0002](docs/adr/0002-wilson-lower-bound.md).

**Integrity check.** Device jobs run with `ONLY_ON_DEVICE`; a result whose `inferenceSource` is not
`ON_DEVICE` (Apple: anything but the on-device `SystemLanguageModel` session) is an
`INTEGRITY_CLOUD_ANSWER` failure —
a silent cloud fallback can never count as an on-device pass
([`checks.ts`](packages/core/src/checks.ts)).

**Repair gates.** A repaired prompt is accepted only after it passes the failing model's train split,
then its holdout split with an overfit guard, then a non-inferiority check on every other target
([`repair.ts`](packages/core/src/repair.ts), [ADR 0003](docs/adr/0003-train-holdout-gates.md)).

**Auto-rollback** demotes a live rule when the Wilson lower bound of its escalation or error rate
crosses a threshold — the same statistic in both directions, so a few unlucky calls cannot flap a rule
([`rollback.ts`](packages/core/src/rollback.ts)).

## Using it in a web app (implemented: [`packages/runtime-web`](packages/runtime-web/src/firebase.ts))

```ts
const tandem = createTandem({ app, features: ["triage"], telemetry: { firestore, projectId } });
button.onclick = () => tandem.prepareDevice((p) => (bar.value = p)); // Nano download needs a gesture
const r = await tandem.generate<Triage>("triage", ticketText);
r.value; // parsed and schema-checked, never an unvalidated answer
r.backend; // "ON_DEVICE" only if the device really produced it
r.escalated; // the first choice failed; r.escalationReason says why
```

Each call follows the rule Tandem published for this exact model: try the device only if the Prompt
API reports the model `available` and the prompt fits its context budget, reject device-call answers
not labelled `on_device`, validate against the feature's schema, and escalate as the rule allows.
New policies apply live through Remote Config real-time updates; a malformed or older publish is
ignored and the last good policy stays in force.

## Privacy

Runtime telemetry is content-free by construction: the JSON Schema
([`contracts/telemetry.schema.json`](contracts/telemetry.schema.json)) and the Firestore rules both use
an exact field allowlist, so an event carrying `prompt` or `outputText` is rejected. Raw events expire
after 7 days. [ADR 0005](docs/adr/0005-no-content-in-telemetry.md).

## Repository

| Path                                            | What                                                                              | State                                                  |
| ----------------------------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------ |
| [`contracts/`](contracts)                       | JSON Schemas for every data shape + golden fixtures                               | done                                                   |
| [`packages/core/`](packages/core)               | pure TS engine: checks, Wilson, compiler, repair gates, budgets, rollback, Pareto | done — 117 tests, 100% lines                           |
| [`firebase/`](firebase)                         | Firestore rules (lease state machine, telemetry allowlist), indexes, RC template  | done — 20 emulator tests                               |
| [`packages/runtime-web/`](packages/runtime-web) | `tandem.generate()` for web: verified fallback, RC real-time, telemetry           | done — 74 tests, 100% lines                            |
| [`apps/console/`](apps/console)                 | dashboard + Chrome on-device runner, judge, repair gates, publish, Observe        | live; real Gemini Nano + AI Logic cloud — 35 tests     |
| [`apps/counter-web/`](apps/counter-web)         | sample support inbox calling `tandem.generate()`                                  | live at `/counter/`; real-time policy updates verified |
| [`functions/`](functions)                       | publishPolicy, claimPairing, aggregateTelemetry, autoRollback, reapLeases         | deployed (us-central1) — 25 tests                      |
| [`apps/apple-runner/`](apps/apple-runner)       | Apple Foundation Models runner (Swift helper + the shared lease queue and checks) | real runs on macOS 27.2 — 8 tests                      |
| `apps/android/`, `apps/ios/`                    | runtime SDKs with verified fallback                                               | not started                                            |

Architecture decisions: [`docs/adr/`](docs/adr). Platform API notes (verified Nov 25, Apple re-verified Nov 30, 2026):
[`docs/PLATFORM_NOTES.md`](docs/PLATFORM_NOTES.md).

## Develop

```bash
pnpm install
pnpm lint && pnpm typecheck
pnpm --filter @tandem/core test:coverage
pnpm --filter @tandem/firebase test:rules   # Firestore emulator; needs Java 21+
```

Apple runner (macOS 27+, Apple Intelligence on, Xcode 27):

```bash
pnpm --filter @tandem/apple-runner build
node apps/apple-runner/dist/main.mjs --pair <code>   # code: console → Devices & runner → Pair
```

`firebase.json` and web Firebase config are public by design; no API keys or secrets are committed
(gitleaks runs in CI).

## License

[Apache-2.0](LICENSE)
