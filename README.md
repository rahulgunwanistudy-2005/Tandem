# Tandem

[![CI](https://github.com/rahulgunwanistudy-2005/Tandem/actions/workflows/ci.yml/badge.svg)](https://github.com/rahulgunwanistudy-2005/Tandem/actions/workflows/ci.yml)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)

> Tandem runs your prompts on the real on-device models, has a cloud model judge and repair the
> failures, and publishes per-model routing to your app through Remote Config, with no app release.

**The fallback is not the feature. Knowing which prompts have earned the device is, and that is a test
result.**

Entry for Google's **#BuildHybridAI 2026** (Firebase AI Logic hybrid inference).

![Tandem landing page: "Ship on-device AI only where it has earned it", with the real console run framed below.](docs/img/landing.png)

**See the results without signing in:** <https://tandem-hybrid-ai-c67bd.web.app/#/results>. The
three runs below, exported read-only from production Firestore, recomputed in your browser by the
same evidence and gate code that guards a publish; click any cell for the raw answer, its source
(`ON_DEVICE` / `IN_CLOUD`) and latency. A test (`apps/console/test/results.test.ts`) recomputes the
headline numbers from the same files in CI.

**Live:** <https://tandem-hybrid-ai-c67bd.web.app> (landing page; **Sign in** opens the console) · sample app Counter at
<https://tandem-hybrid-ai-c67bd.web.app/counter/> (Firebase Hosting, App Check with reCAPTCHA
Enterprise, Firebase AI Logic, Remote Config real-time, Cloud Functions v2).

## What it found on real hardware (Nov 30, 2026)

Every number below comes from real runs on the production project, on **two on-device models on
the same Apple M1 (8 GB)**:

- **Gemini Nano** in Chrome 158, through Firebase AI Logic `ONLY_ON_DEVICE`;
- **Apple Foundation Models** (the on-device `SystemLanguageModel`, macOS 27.2.1), through the
  Tandem Apple runner ([`apps/apple-runner`](apps/apple-runner));

with `gemini-3.5-flash-lite` through AI Logic `ONLY_IN_CLOUD` as the cloud reference in each run.
Counter's triage feature, 40 hand-written cases (26 train, 14 holdout), the same deterministic
checks for every target. τ = 0.85, latency budget 4 s.

**Headline: a repaired prompt earned Apple's on-device model the triage feature, and the app
switched to it through Remote Config, with no release.** Nano stays in the cloud, for reasons that
are written into the policy.

![Tandem console, run u3om3R2q: Apple Foundation Models with the repaired prompt v4 passes 151/160 (Wilson LB 0.897 ≥ τ 0.85) and is routed to the device; the original prompt v1 stays below τ. The repair gates accept v4 on train, holdout and no regression on the cloud model.](docs/img/run-apple-accepted.png)

<sub>The confirmation run in the production console: evidence per target and prompt, the repair gates, and
the per-sample matrix (green = passed on the device, blue = passed in the cloud, hollow = failed).</sub>

| Prompt                        | Target                              | Passes      | Wilson LB₉₅ | p50 / p95     | Flaky | Route                         |
| ----------------------------- | ----------------------------------- | ----------- | ----------- | ------------- | ----- | ----------------------------- |
| v1 (human), morning, loaded   | Gemini Nano, Chrome 158             | 51/80       | 0.528       | 3.4 s / 5.5 s | 43%   | cloud — LB < τ, p95 > budget  |
| v2 (blind cloud rewrite)      | Gemini Nano, Chrome 158             | 39/80       | 0.381       | 3.5 s / 5.0 s | 38%   | **rejected** at train         |
| v1 (human), evening, alone    | Gemini Nano, Chrome 158             | 130/160     | 0.745       | 2.5 s / 3.0 s | 23%   | cloud — LB < τ                |
| v4 (failure-aware repair)     | Gemini Nano, Chrome 158             | 136/160     | 0.786       | 2.6 s / 3.2 s | 25%   | **rejected** at train         |
| v1 (human)                    | Apple Foundation Models, macOS 27.2 | 68/80       | 0.756       | 1.5 s / 1.6 s | 0%    | cloud — LB < τ                |
| v2 (blind cloud rewrite)      | Apple Foundation Models, macOS 27.2 | 58/80       | 0.619       | 1.7 s / 1.8 s | 0%    | **rejected** at train         |
| v1 (human), confirmation run  | Apple Foundation Models, macOS 27.2 | 132/160     | 0.759       | 1.3 s / 1.5 s | 5%    | cloud — LB < τ                |
| **v4 (failure-aware repair)** | Apple Foundation Models, macOS 27.2 | **151/160** | **0.897**   | 1.4 s / 1.6 s | 3%    | **device — all gates passed** |
| v1 (human), confirmation run  | gemini-3.5-flash-lite (cloud)       | 146/160     | 0.859       | 1.4 s / 1.6 s | 8%    | reference                     |
| v4 (failure-aware repair)     | gemini-3.5-flash-lite (cloud)       | 147/160     | 0.866       | 1.4 s / 1.6 s | 5%    | reference — non-inferior      |

0 integrity failures in every run. Flaky = share of cases with both a pass and a fail across samples.

What happened, in order:

1. **Measure.** On v1, Apple's model passed 68/80 (an earlier run: 67/80) and Nano 51/80, against
   71/80 for the cloud model. Neither lower bound clears τ, so triage stayed in the cloud on both.
   Every Apple failure was an `intent` label confusion; Nano also failed the 4 s budget (p95 5.5 s, measured under load; see 6)
   and flipped between samples on 43% of cases.
2. **A blind repair made it worse.** `gemini-4-hydrogen`, given the train failures and asked for a
   better prompt, rewrote the whole prompt for each device. Both rewrites scored as well or better
   on the cloud model (72/80, 74/80) and **worse on the device they were written for**: Nano
   51 → 39, Apple 68 → 58. The train gate rejected both. Judged by a cloud model alone, both ship.

   ![Run K6mB19Xc: the blind rewrite v2 scores better on the cloud model (74/80) but drops Apple from 68/80 to 58/80, and the repair gate rejects it at train (LB 0.597 < 0.85).](docs/img/run-blind-rewrite-rejected.png)

3. **A failure-aware repair.** Repair v2 ([`repair.ts`](apps/console/src/repair.ts)) gives the
   repair model a per-check, per-field failure report (train split only), marks the fields the
   device already gets right as STABLE and drops any candidate that rewrites them, asks for
   minimal edits, and proposes three candidates with different strategies (label definitions,
   if…then tie-breaks, reordered rules). On a 40 × 2 exploratory run: v3 72/80, **v4 75/80**,
   v5 64/80, v1 66/80. All three were rejected at the train gate. v4 missed it narrowly (49/52,
   LB 0.844 < 0.85).
4. **Confirm on fresh samples.** A separate run of v1 and v4 only, 4 samples per case
   (`u3om3R2q`), decided it on its own evidence: v4 train 99/104 (LB 0.892 ≥ 0.85), holdout 52/56
   (LB 0.830 ≥ 0.75, no overfit), non-inferior on the cloud model (147/160 against 146/160).
   **Accepted.** The compiled policy: `ios:afm-27.2 → PREFER_ON_DEVICE · v4 · PASSED`. We ran
   the confirmation _because_ the exploratory run came close, and say so. The repair model never
   saw a holdout case, and the gates on the confirmation run are the ones that decided.
5. **Publish, no release.** The `publishPolicy` function wrote it into Remote Config at
   07:08:03 UTC. Counter for Mac, already running on the old policy, printed _"triage policy v1
   applied — no release"_ at 07:08:06, about 3 s later. Triage now runs on the Mac's
   own model at about 1.4 s, labelled `● on device · v4`, with the cloud as the verified fallback.
   A demote and re-promote round trip (v2 from the older run, then v3) reached the same running
   process within one 10 s poll each, both ways.

   ![Counter for Mac in a terminal: four support messages triaged on the device with prompt v4 at 1.2–1.5 s (4.6 s for the first, model load), then "triage policy v2 applied — no release" routes to the cloud and "v3 applied" routes back to the device, in the running process.](docs/img/counter-mac-live-switch.png)

6. **The same protocol on Nano** (a separate Counter project, `Vg36AiNk`, run in the evening with
   nothing else on the M1). Two things changed and one did not:
   - **Latency was the load, not the model.** Alone, Nano's v1 p95 was 3.0–3.4 s, inside the 4 s
     budget. The morning's 5.5 s was measured while the Apple runner was working on the same chip.
     On-device latency is a property of the device's load, which is one more reason to measure
     it on the device and not assume it.
   - **The failure-aware repair did not hurt Nano.** The blind rewrite had cut it from 51 to 39.
     The exploratory run gave v4 71/80 against v1 68/80 (v2 58/80, v3 65/80).
   - **It did not earn the device either.** On the 4-sample confirmation run (`kFXfRgC1`), v4
     scored 136/160 (LB 0.786) against v1's 130/160 (LB 0.745). Train was 90/104 (LB 0.787 < 0.85):
     **rejected**. About a quarter of the cases flip between pass and fail across samples, so no
     prompt edit can make Nano's answers reliable enough here. Triage stays in the cloud on
     Chrome, and the policy says `LB_BELOW_TAU`.

Also measured: the reply feature (16 cases with rubrics, judged by `gemini-3.8-flash`): Nano 1/32,
Apple 4/32, the cloud reference 5/32 and 9/32 in two runs. The v1 prompt never asks for what the
rubrics require, so it stays in the cloud everywhere, and the judge says why. An earlier publish of
the Nano triage policy reached the web Counter through real-time updates in about 3 s as well.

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
ignored and the last good policy stays in force. One Tandem project owns a feature's Remote Config parameter
per Firebase app: `publishPolicy` tags the parameter with the project that published it and refuses
a publish from any other project, so one team's run can never silently replace another's routing
(or reset its version counter). Ownership ends with the owner: if that project is deleted, the
feature is free to publish again.

## Privacy

Runtime telemetry is content-free by construction: the JSON Schema
([`contracts/telemetry.schema.json`](contracts/telemetry.schema.json)) and the Firestore rules both use
an exact field allowlist, so an event carrying `prompt` or `outputText` is rejected. Raw events expire
after 7 days. [ADR 0005](docs/adr/0005-no-content-in-telemetry.md).

## Repository

| Path                                            | What                                                                                                 | State                                                   |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| [`contracts/`](contracts)                       | JSON Schemas for every data shape + golden fixtures                                                  | done                                                    |
| [`packages/core/`](packages/core)               | pure TS engine: checks, Wilson, compiler, repair gates, budgets, rollback, Pareto                    | done — 117 tests, 100% lines                            |
| [`firebase/`](firebase)                         | Firestore rules (lease state machine, telemetry allowlist), indexes, RC template                     | done — 20 emulator tests                                |
| [`packages/runtime-web/`](packages/runtime-web) | `tandem.generate()` for web: verified fallback, RC real-time, telemetry                              | done — 75 tests, 100% lines                             |
| [`apps/console/`](apps/console)                 | dashboard + Chrome on-device runner, judge, repair gates, publish, Observe, public landing + results | live; real Gemini Nano + AI Logic cloud — 47 tests      |
| [`apps/counter-web/`](apps/counter-web)         | sample support inbox calling `tandem.generate()`                                                     | live at `/counter/`; real-time policy updates verified  |
| [`functions/`](functions)                       | publishPolicy, claimPairing, aggregateTelemetry, autoRollback, reapLeases                            | deployed (us-central1) — 31 tests                       |
| [`apps/apple-runner/`](apps/apple-runner)       | Apple runner (Swift helper + shared lease queue/checks) and Counter for Mac                          | real runs on macOS 27.2; live route on device — 8 tests |
| Android, iOS                                    | runtime SDKs for phones                                                                              | not built: Apple's model is tested on macOS instead     |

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
node apps/apple-runner/dist/counter.mjs              # Counter for Mac: routes from Remote Config
```

`firebase.json` and web Firebase config are public by design; no API keys or secrets are committed
(gitleaks runs in CI).

## License

[Apache-2.0](LICENSE)
