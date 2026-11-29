# Devpost submission text (paste and edit)

**Name:** Tandem

**Tagline:** Test your prompts on the real on-device models, let the cloud judge and repair them, and
route each model through Remote Config — with no app release.

**Links**

- Live console: https://tandem-hybrid-ai-c67bd.web.app
- Live sample app (Counter): https://tandem-hybrid-ai-c67bd.web.app/counter/
- Code (Apache-2.0): https://github.com/rahulgunwanistudy-2005/Tandem
- Video: _(add after upload)_

## Inspiration

Firebase AI Logic's hybrid inference lets a web app prefer Gemini Nano and fall back to the cloud.
The fallback handles _availability_. Nothing handles _quality_: is the small on-device model good
enough for this particular prompt? Teams guess, ship, and find out from users. We wanted that to be a
test result.

## What it does

1. **Test on real devices.** The console runs a feature's cases on the real Gemini Nano in Chrome
   (`ONLY_ON_DEVICE`) and on a cloud reference (`ONLY_IN_CLOUD`), k samples each. Any device-job
   answer that AI Logic reports as coming from the cloud is an integrity failure, never a pass.
2. **Judge.** Deterministic checks (JSON schema, equality, regex), plus a cloud judge for rubric
   cases, cached by output hash.
3. **Decide with statistics.** A model earns a feature only if n ≥ 30, there are no integrity
   failures, the 95% Wilson lower bound of the pass rate ≥ τ, and p95 latency ≤ the budget.
4. **Repair.** A cloud model rewrites the prompt for a failing device model from train failures
   only. The candidate must pass train, holdout (with an overfit guard) and a non-inferiority check
   on every other target before it can reach a policy.
5. **Publish.** A Cloud Function writes the compiled policy into Remote Config; apps using
   `@tandem/runtime` apply it in seconds through real-time updates.
6. **Observe and roll back.** Content-free telemetry, hourly rollups, and automatic demotion of a
   route when the Wilson lower bound of its escalation or error rate crosses a threshold.

## What we found on real hardware

On a real M1 with Chrome 158, the triage prompt passed 51/80 on Gemini Nano (Wilson LB 0.53) against
71/80 on gemini-3.5-flash-lite, so Tandem kept it in the cloud. The cloud repair model's rewrite
scored slightly _better_ on the cloud model (72/80) but _worse_ on Nano (39/80); the gates rejected
it. Without testing on the device, that prompt ships. A published policy reached the running app in
about three seconds, with no release.

## How we built it

TypeScript monorepo. `packages/core` is a pure engine (checks, Wilson/Newcombe statistics, policy
compiler, repair gates, rollback; 117 tests, 100% line coverage). `packages/runtime-web` is
`tandem.generate()` on Firebase AI Logic with verified fallback, Remote Config real-time and
telemetry (74 tests, including a property test). The console (Vite + React) is also the on-device
runner, with transactional job leases in Firestore. Cloud Functions v2 handle publishing, pairing,
lease reaping, telemetry aggregation and rollback. App Check (reCAPTCHA Enterprise) protects AI
Logic and the callable functions. Firestore rules enforce the lease state machine and a field
allowlist that makes telemetry content-free.

## Challenges

- AI Logic's on-device path creates a new session per call, so latency includes session creation;
  Tandem measures it rather than hiding it.
- Nano is non-deterministic: 43% of triage cases flipped between two samples. Single-sample
  evaluation would have been misleading.
- Production differs from the emulator: composite indexes, service-account roles and App Check
  enforcement all surfaced only against the real project, and are recorded in
  `docs/PLATFORM_NOTES.md`.

## What's next

Android and iOS runners (the shared contracts and policy format are ready), a τ dial with a Pareto
view of cost against quality, and custom-signal canaries in Remote Config.

## Built with

firebase-ai-logic, gemini-nano, gemini, remote-config, cloud-functions, firestore, app-check,
firebase-hosting, typescript, react, vite
