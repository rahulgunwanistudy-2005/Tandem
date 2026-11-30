# Platform notes

Verified against firebase.google.com docs on **2026-11-25** (pages last updated 2026-11-18 UTC).
Rule: if behaviour disagrees with these notes, trust behaviour, update this file, and design around it.

## Differences from the original brief

| Topic                   | Brief said                              | Docs say (Nov 25)                                                                                                                                    |
| ----------------------- | --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Android on-device SDK   | `firebase-ai-ondevice:16.0.0-beta01`    | `firebase-ai:18.2.0` + `firebase-ai-ondevice:16.0.0-beta08` + `firebase-appcheck-debug:20.1.0`; on-device SDK is **not in the BoM**                  |
| Android model download  | app must handle DOWNLOADABLE            | confirmed, via `FirebaseAIOnDevice.checkStatus()` / `FirebaseAIOnDevice.download(): Flow<DownloadStatus>`                                            |
| Android model variant   | `getBaseModelName()`                    | `OnDeviceConfig(modelOption = OnDeviceModelOption.STABLE / PREVIEW / PREVIEW_FAST)`; base model name still via ML Kit (verify on device)             |
| iOS API                 | `hybridModel(primary:, secondary:)`     | `ai.generativeModelSession(model: .hybridModel(primary:, secondary:))`; ONLY_ON_DEVICE = session with `FirebaseAI.SystemLanguageModel.default` alone |
| iOS "which backend"     | unknown                                 | `response.rawResponse.modelVersion`; on-device value is `apple-foundation-models-system-language-model`                                              |
| iOS tools               | "coming soon, do not use"               | page now says custom function calling **is** supported on-device. Still not used (not needed).                                                       |
| iOS structured output   | docs thin                               | still "docs are coming soon" — test on hardware before relying on it                                                                                 |
| Web on-device init      | not mentioned                           | `model.initializeDeviceModel(progressCb)` **must** be called on/after a user gesture before the first request                                        |
| Web default cloud model | —                                       | JS SDK ≥ 13.0.0 defaults the hybrid cloud model to `gemini-3.5-flash-lite`                                                                           |
| Current models          | gemini-3.5-flash-lite, gemini-3.8-flash | also `gemini-4-hydrogen` (newest/strongest — use for repair). Gemini 2.5 rerouted from Dec 1.                                                        |

## Web (Chrome desktop) — `firebase` JS SDK (npm latest: 13.4.0)

- Chrome **139+ desktop**. Flag: `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input` → Enabled.
- Hardware gate (Chrome docs): ≥ 22 GB free on the profile volume; GPU > 4 GB VRAM, or CPU with
  ≥ 16 GB RAM and ≥ 4 cores. Check `chrome://on-device-internals`.
- Raw Prompt API (used for the model-check UI): `LanguageModel.availability()` →
  `"unavailable" | "downloadable" | "downloading" | "available"`; `LanguageModel.create({ monitor })`
  with `downloadprogress` events (`e.loaded` 0..1).

```ts
import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode, Schema } from "firebase/ai";
const ai = getAI(app, { backend: new GoogleAIBackend() });
const model = getGenerativeModel(ai, {
  mode: InferenceMode.ONLY_ON_DEVICE,            // PREFER_ON_DEVICE | ONLY_ON_DEVICE | PREFER_IN_CLOUD | ONLY_IN_CLOUD
  inCloudParams: { model: "gemini-3.5-flash-lite",
                   generationConfig: { responseMimeType: "application/json", responseSchema: schema } },
  onDeviceParams: { createOptions: { expectedInputs: [{ type: "text", languages: ["en"] }],
                                     initialPrompts: [{ role: "system", content: [{ type: "text", value: sys }] }] },
                    promptOptions: { responseConstraint: schema } },
});
await model.initializeDeviceModel((p) => …);     // on a user gesture; p is 0..1
const result = await model.generateContent(prompt);
result.response.inferenceSource;                  // "on_device" | "in_cloud" (lowercase values!)
result.response.text();
```

### Verified in the installed SDK (firebase 13.4.0 → @firebase/ai 3.1.0), 2026-11-25

Read from `dist/ai-public.d.ts` and `dist/esm/index.esm.js`, not from memory:

- Enum **values are lowercase**: `InferenceMode.ONLY_ON_DEVICE === "only_on_device"`,
  `InferenceSource.ON_DEVICE === "on_device"`. Contracts use the uppercase names; the runtime maps
  (`toBackend` in `packages/runtime-web/src/firebase.ts`).
- `ONLY_ON_DEVICE` with availability `downloadable`/`downloading` makes the SDK **await the download
  promise** before calling the model, and the download can only start from a user gesture. Tandem
  therefore checks `LanguageModel.availability()` itself and skips the device unless it is
  `available` (escalating with `MODEL_UNAVAILABLE` / `MODEL_DOWNLOADING`).
- `ONLY_ON_DEVICE` + `unavailable` throws `AIError("api-not-enabled")`; a non-available model at call
  time throws `AIError("unsupported", "...ONLY_ON_DEVICE, but an on-device model is not available.")`.
- The Chrome adapter **creates a new session per call** (and destroys the previous one), so calls are
  single-turn with no history leakage.
- `systemInstruction` is **not** forwarded to Chrome; it must be an `initialPrompts` system message
  in `onDeviceParams.createOptions`. Tandem sets both.
- `LanguageModelCreateCoreOptions` = `{ expectedInputs?, expectedOutputs?, monitor? }`;
  `LanguageModelCreateOptions` adds `{ signal?, initialPrompts? }`; `promptOptions = { responseConstraint?: object }`.
- `AIError extends FirebaseError` with `code: AIErrorCode` (`"error" | "request-error" | "response-error"
| "fetch-error" | "api-not-enabled" | "unsupported" | ...`).
- `generationConfig.responseSchema: TypedSchema | SchemaRequest` (plain objects are accepted).

### Measured on hardware (2026-11-26, Apple M1 8 GB, macOS 26.3, Chrome 158)

- `chrome://on-device-internals` equivalent from Local State: `performance_class` 4, `vram_mb` 5461
  (> 4096 → GPU path eligible), model component `2025.8.8.1141` validated.
- `LanguageModel.availability()` → `"available"`. A cold `LanguageModel.create()` took **8.4 s**, a
  constrained `prompt()` **2.7 s**.
- First Tandem run (triage v1, 40 cases, 1 sample, through `@firebase/ai` `ONLY_ON_DEVICE`): every
  answer labelled `on_device`; **12/40 pass**, p50 **3.9 s**, p95 **9.8 s**. The SDK makes a new
  session per call, so the measured latency includes session creation. Dominant failures: language
  `en` answered as `other` (9), urgency judgement (6), latency over the 4 s budget.

- Enum output: cloud `responseMimeType: "text/x.enum"`, schema `Schema.enumString({ enum: [...] })`.
- Not supported on-device: multi-turn chat, tools, non-JPEG/PNG images, file URLs.
- Not supported in hybrid at all: Live API, server prompt templates, reliable `countTokens`.
- AI Monitoring in the console shows **nothing** for on-device calls.

## Android — Kotlin

```kotlin
implementation("com.google.firebase:firebase-ai:18.2.0")
implementation("com.google.firebase:firebase-ai-ondevice:16.0.0-beta08")
implementation("com.google.firebase:firebase-appcheck-debug:20.1.0")

@OptIn(PublicPreviewAPI::class)
val model = Firebase.ai(backend = GenerativeBackend.googleAI()).generativeModel(
  modelName = "gemini-3.5-flash-lite",
  generationConfig = generationConfig { responseMimeType = "application/json"; responseSchema = … },
  onDeviceConfig = OnDeviceConfig(mode = InferenceMode.ONLY_ON_DEVICE, maxOutputTokens = 256,
                                  modelOption = OnDeviceModelOption.STABLE),
)
val r = model.generateContent(prompt); r.inferenceSource  // ON_DEVICE | IN_CLOUD
FirebaseAIOnDevice.checkStatus()   // OnDeviceModelStatus.UNAVAILABLE | DOWNLOADABLE | DOWNLOADING | AVAILABLE
FirebaseAIOnDevice.download().collect { DownloadStarted | DownloadInProgress | DownloadCompleted | DownloadFailed }
onDeviceExtension?.warmUp()
```

- SDK ≥ 17.10.0 (BoM 34.10.0). Supported devices: ML Kit GenAI device list.
- Foreground only. English + Korean validated. **4000-token** total request limit; avoid outputs
  > 256 tokens. `ErrorCode.BUSY` on bursts (exponential backoff);
  > `ErrorCode.PER_APP_BATTERY_USE_QUOTA_EXCEEDED` for long-window quota.
- SDK does **not** trigger the download; the app must.
- Multi-turn on-device concatenates history and does not fall back → Tandem is single-turn only.
- TODO (on hardware): confirm exception class names that carry `ErrorCode`; confirm whether on-device
  honours `responseSchema` (docs page `hybrid/android/generate-structured-output`).

## Apple — Swift (re-verified 2026-11-30 on macOS 27.2.1, Xcode 27.2, firebase-ios-sdk 13.2.0)

**The Nov 25 notes for Apple are obsolete.** firebase-ios-sdk **13.0.0 removed**
`GenerativeModelSession`, `SystemLanguageModel`, `HybridModel` and the interim Foundation Models
integration (CHANGELOG 13.0.0). The module is now `FirebaseAILogic`. Firebase now plugs Gemini
_into Apple's_ framework instead:

```swift
import FoundationModels
import FirebaseAILogic
let ai = FirebaseAI.firebaseAI(backend: .googleAI())
let cloud = ai.geminiLanguageModel(name: "gemini-3.5-flash-lite")   // conforms to Apple's LanguageModel (iOS/macOS 27+)
let device = LanguageModelSession(model: SystemLanguageModel.default, instructions: system)
let remote = LanguageModelSession(model: cloud, instructions: system)
```

So on Apple the on-device side of hybrid inference _is_ Apple's `SystemLanguageModel`, and the
fallback choice is the app's (Tandem's policy). Verified in the macOS 27.2 SDK swiftinterface:

- `SystemLanguageModel.default.availability`: `.available` or
  `.unavailable(.deviceNotEligible | .appleIntelligenceNotEnabled | .modelNotReady)`.
- `LanguageModelSession(model:instructions:)`; `respond(to:)` and
  `respond(to:schema: GenerationSchema, options:)` → `Response<GeneratedContent>`;
  `GeneratedContent.jsonString`.
- `DynamicGenerationSchema(name:properties:)`, `(name:anyOf: [String])`, `(type:)`,
  `(arrayOf:)`; `Property(name:schema:isOptional:)`; `representNilExplicitlyInGeneratedContent:
true` makes optional fields come back as `null`. `GenerationSchema(root:dependencies:)`.
- `LanguageModelSession.GenerationError`: `exceededContextWindowSize`, `assetsUnavailable`,
  `guardrailViolation`, `unsupportedGuide`, `unsupportedLanguageOrLocale`, `decodingFailure`,
  `rateLimited`.
- **macOS 27 also has `PrivateCloudComputeLanguageModel`**, Apple's server model, a separate
  type. Tandem's Apple runner only constructs `SystemLanguageModel` and its helper has no network
  code, which is what makes its `ON_DEVICE` label true by construction.
- Measured on the M1: first call about 4.5 s (model load), then about 1.3–1.6 s per triage job
  with schema-constrained decoding. Sessions keep history, so the runner opens one per job.
- `ios:` in a Tandem model id means "Apple platforms"; the Mac runner reports `ios:afm-27.2`
  (the system model ships with the OS release).

## App Check

Enforced for AI Logic in all projects since **Nov 2, 2026**. Debug providers:
web `self.FIREBASE_APPCHECK_DEBUG_TOKEN = true` before `initializeAppCheck`; Android
`DebugAppCheckProviderFactory.getInstance()`; iOS `AppCheckDebugProviderFactory()`. Tokens are
registered in Console → Security → App Check → Apps → ⋮ → Manage debug tokens.

## Remote Config

- **Web, verified** in `@firebase/remote-config` 0.10.0 typings: `getRemoteConfig(app)`,
  `rc.settings.{minimumFetchIntervalMillis, fetchTimeoutMillis}`, `fetchAndActivate(rc)`,
  `activate(rc)`, `getValue(rc, key).asString()`, `setCustomSignals(rc, { [k]: string | number | null })`,
  `onConfigUpdate(rc, { next(update), error(e), complete() }) → Unsubscribe` where
  `update.getUpdatedKeys(): Set<string>`. Real-time updates are **fetched but not active** until
  `activate(rc)` is called — the runtime activates, then reloads only the updated keys.
- **Node (Counter for Mac), verified 2026-11-30** against `@firebase/remote-config` 0.10.0 and
  `@firebase/installations` 0.6.24 source, then live against production. Neither SDK runs in
  Node, so `apps/apple-runner/src/firebase.ts` makes their two REST calls:
  `POST https://firebaseinstallations.googleapis.com/v1/projects/{pid}/installations` with header
  `x-goog-api-key` and body `{fid, authVersion: "FIS_v2", appId, sdkVersion}` →
  `{fid, authToken: {token, expiresIn}}`; then
  `POST https://firebaseremoteconfig.googleapis.com/v1/projects/{pid}/namespaces/firebase:fetch?key=…`
  with `If-None-Match: *` and body `{sdk_version, app_instance_id, app_instance_id_token, app_id,
language_code}` → `{entries: {key: value}}`. There is no real-time stream on this path, so the
  Mac Counter polls every 10 s (backoff on errors). App Check in Node: a `CustomProvider` whose
  `getToken` exchanges a registered debug token via
  `POST https://firebaseappcheck.googleapis.com/v1/projects/{pid}/apps/{appId}:exchangeDebugToken?key=…`
  → `{token, ttl}` (development only).
- Android (`setCustomSignals { put(...) }`, `addOnConfigUpdateListener`) and iOS
  (`setCustomSignals`, `addOnConfigUpdateListener`): still to verify from installed artifacts.
- Firestore (4.20.0): `writeBatch(db)`, `doc(db, ...path)`, `Timestamp.fromMillis(ms)`,
  `runTransaction`, `onSnapshot`, `query/where/orderBy/limit`, `connectFirestoreEmulator` — verified.
  A listener **ends on its first error** (e.g. a rules denial while a just-created parent document
  is still committing); the console resubscribes (`resilient()` in `apps/console/src/data/repo.ts`).
- Auth 1.13.11: `signInAnonymously`, `signInWithPopup` + `GoogleAuthProvider`, `onAuthStateChanged`,
  `connectAuthEmulator`. App Check 0.13.2: `initializeAppCheck(app, { provider: new
ReCaptchaEnterpriseProvider(key), isTokenAutoRefreshEnabled })`; the SDK reads
  `self.FIREBASE_APPCHECK_DEBUG_TOKEN` (string or `true`). Functions 0.14.0: `getFunctions`,
  `httpsCallable`, `connectFunctionsEmulator`.

## Cloud Functions (firebase-functions 7.4.0, firebase-admin 14.5.1) — verified in typings

- `onCall(opts, handler)` from `firebase-functions/v2/https` (`enforceAppCheck`), `HttpsError(code, msg)`;
  `onSchedule({ schedule, region }, handler)` from `firebase-functions/v2/scheduler`.
- Admin Remote Config: `getRemoteConfig().getTemplate()`, `validateTemplate(t)`, `publishTemplate(t)`
  (ETag-guarded, 412 on a concurrent publish); parameter `{ defaultValue: { value }, valueType: "JSON" }`.
- Remote Config has **no emulator**: locally `publishPolicy` records the version in Firestore only.
  Scheduled functions need the Pub/Sub emulator (`"pubsub": { "port": 8085 }` in `firebase.json`).
  Verified 2026-11-26 with firebase-tools: publishing to `firebase-schedule-<fn>` does **not** run
  a v2 `onSchedule` function ("Unsupported trigger signature: http"); the emulator exposes it as
  HTTP at `POST http://127.0.0.1:5001/<project>/us-central1/<fn>-0`, which runs it once.
- Tandem resolves the policy JSON on the client by `modelId`, so it works without conditions;
  custom-signal conditions are only a canary optimisation.

## Production findings (project `tandem-hybrid-ai-c67bd`, verified 2026-11-29/30)

Things the emulator does not show. Each one broke a real call before it was fixed.

- **AI Logic enforces App Check.** Without a token, cloud calls fail with 401 "Firebase App Check
  token is invalid". Both web apps use reCAPTCHA Enterprise; local development uses a registered
  debug token from `.env.development.local`, which Vite never puts in a production build (checked
  by grepping `dist/`).
- **New projects' compute service account** (`<number>-compute@developer.gserviceaccount.com`)
  needs, for Functions v2 builds: `roles/cloudbuild.builds.builder`, `roles/logging.logWriter`,
  `roles/artifactregistry.writer`, `roles/storage.objectViewer`; at runtime for `publishPolicy`:
  `roles/datastore.user` and `roles/cloudconfig.admin`. (`roles/firebaseremoteconfig.admin` is not
  a valid role name.) Missing runtime roles surface to the client only as `INTERNAL`.
- **Composite index** `policies (featureId ASC, version DESC)` is required for "latest policy per
  feature". The emulator does not enforce indexes; production returned `FAILED_PRECONDITION`, and
  for a few minutes after `firestore:indexes` reported READY.
- **Remote Config deploy through the CLI** failed with 403 "requires a quota project" even with an
  ADC quota project set. Publishing the template with REST (`PUT
https://firebaseremoteconfig.googleapis.com/v1/projects/<id>/remoteConfig`, `If-Match: *`,
  header `x-goog-user-project`) works. The Admin SDK inside `publishPolicy` is unaffected.
- **Firestore TTL policies** need Blaze (403 "billing disabled" before).
- **Real-time apply, measured:** the Reply policy publish at 23:07:04 UTC Nov 29 reached the
  running Counter tab (`onConfigUpdate` → activate → flash) by 23:07:07 UTC — about 3 s.
- **Counter's first call must wait for `tandem.ready`** (first RC fetch), or it runs on the bundled
  v0 policy. Telemetry showed exactly that (`policyVersion 0` events) before the fix.
- **Chrome Prompt API on a fresh launch:** `LanguageModel.availability()` can hang for about a
  minute after Chrome starts, then returns `"available"`. Runners should not treat a slow first
  answer as unavailable.
- **Budget alerts** on an INR billing account must be created in INR (`450INR`); a USD amount is
  `INVALID_ARGUMENT`.
