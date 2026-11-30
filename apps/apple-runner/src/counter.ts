/**
 * Counter for Mac: the Counter support inbox in a terminal, on this Mac's Apple Foundation Models.
 *
 * The app never decides where a prompt runs. It reads the same Remote Config parameters as Counter
 * on the web (`tandem_policy_<feature>`), and the published rule for this model id (`ios:afm-27.2`)
 * decides: on the device through tandem-afm, in the cloud through Firebase AI Logic, with the
 * runtime's verified fallback. A new publish is picked up while it runs — no release.
 *
 *   node dist/counter.mjs            # inbox, then type messages; Enter alone re-runs the inbox
 */
import { createInterface } from "node:readline";
import { getAI, GoogleAIBackend } from "firebase/ai";
import { getFirestore } from "firebase/firestore";
import { compilePolicy, DEFAULT_SETTINGS, type Policy } from "@tandem/core";
import {
  FirebaseAIBackend,
  FirestoreTelemetrySink,
  PolicyStore,
  policyKey,
  TandemEngine,
  TelemetryQueue,
  type GenerateResult,
  type InferenceBackend,
} from "@tandem/runtime";
import { counterDemo } from "../../console/src/data/seed.js";
import { AppleFMBackend } from "./backend.js";
import { helperPath, label, modelId } from "./device.js";
import { connect, fetchRemoteConfig, readJson, stateDir } from "./firebase.js";
import { join } from "node:path";

const INBOX = [
  { from: "Priya S.", text: "Hi, my order CT-48213 arrived with the mug smashed. I need a replacement before Friday, it's a gift." },
  { from: "Tomás R.", text: "Hola, mi pedido CT-81234 todavía no ha llegado. ¿Me pueden decir dónde está?" },
  { from: "Sam K.", text: "I was charged twice for the same order (CT-55031). Please fix this today." },
  { from: "Ana P.", text: "Do the linen napkins shrink in the wash?" },
];
const FEATURES = ["triage"] as const;
const POLL_MS = 10_000;

const c = { dim: "\x1b[2m", bold: "\x1b[1m", green: "\x1b[32m", blue: "\x1b[34m", reset: "\x1b[0m" };
const where = (backend: string) =>
  backend === "ON_DEVICE" ? `${c.green}● on device${c.reset}` : `${c.blue}● cloud${c.reset}`;

interface Triage {
  intent: string;
  urgency: string;
  orderId: string | null;
  language: string;
}

/** What the app ships with: policy v0, compiled with no evidence — every model on the cloud. */
async function bundled(): Promise<Record<string, Policy>> {
  const out: Record<string, Policy> = {};
  for (const { feature, variants } of await counterDemo()) {
    out[feature.id] = compilePolicy({
      feature,
      defaultVariantId: "v1",
      variants: Object.fromEntries(
        variants.map((v) => [v.id, { systemInstruction: v.systemInstruction, promptTemplate: v.promptTemplate, sha256: v.sha256 }]),
      ),
      evidence: [],
      settings: DEFAULT_SETTINGS,
      version: 0,
      sourceRunIds: [],
      now: new Date(0),
    });
  }
  return out;
}

async function main() {
  const fb = await connect("counter");
  const device = new AppleFMBackend(helperPath);
  const cloud = new FirebaseAIBackend(getAI(fb.app, { backend: new GoogleAIBackend() }));
  // Each target has its own backend; the engine owns the order and the fallback.
  const backend: InferenceBackend = {
    availability: () => device.availability(),
    generate: (req) => (req.target === "device" ? device.generate(req) : cloud.generate(req)),
  };

  const store = new PolicyStore(await bundled());
  const refresh = async () => {
    const entries = await fetchRemoteConfig(fb);
    for (const f of FEATURES) store.applyRaw(f, entries[policyKey(f)] ?? "");
  };
  await refresh();

  // Content-free telemetry to the Tandem project this Mac is paired with (Observe page).
  const pid = process.env.TANDEM_PROJECT ?? (readJson(join(stateDir, "apple-runner.json")).pid as string | undefined);
  const telemetry = pid ? new TelemetryQueue(new FirestoreTelemetrySink(getFirestore(fb.app), pid)) : undefined;
  const engine = new TandemEngine({ modelId, backend, policies: store, ...(telemetry ? { telemetry } : {}) });

  const status = () =>
    FEATURES.map((f) => {
      const r = engine.route(f);
      const first = r.order[0] ?? "cloud";
      return `${f} v${r.policyVersion} → ${first === "device" ? `${c.green}on device${c.reset}` : `${c.blue}cloud${c.reset}`} ${c.dim}(${r.rule.mode}, ${r.rule.reason ?? r.matchedBy})${c.reset}`;
    }).join("   ");

  console.log(`${c.bold}Counter for Mac${c.reset}  ${c.dim}${modelId} · ${label} · ${await device.availability()}${c.reset}`);
  console.log(`policy  ${status()}`);
  if (pid) console.log(`${c.dim}telemetry → project ${pid} (no message text)${c.reset}`);

  const triage = async (from: string, text: string) => {
    console.log(`\n${c.bold}${from}${c.reset}  ${text}`);
    try {
      const r: GenerateResult<Triage> = await engine.generate<Triage>("triage", text);
      const v = r.value;
      console.log(`  intent ${c.bold}${v.intent}${c.reset} · urgency ${v.urgency} · order ${v.orderId ?? "—"} · language ${v.language}`);
      console.log(
        `  ${where(r.backend)} ${c.dim}· ${r.variantId} · policy v${r.policyVersion} · ${Math.round(r.latencyMs)} ms${r.escalated ? ` · escalated (${r.escalationReason ?? "fallback"})` : ""}${c.reset}`,
      );
    } catch (e) {
      console.log(`  error: ${e instanceof Error ? e.message : String(e)}`);
    }
  };
  const inbox = async () => {
    for (const m of INBOX) await triage(m.from, m.text);
  };

  // Remote Config has no real-time listener without the web SDK, so poll; a new version is applied
  // between calls, exactly as the web runtime does on onConfigUpdate.
  store.subscribe((ch) =>
    console.log(`\n${c.bold}${ch.featureId} policy v${ch.policy.version} applied — no release${c.reset}\npolicy  ${status()}`),
  );
  let delay = POLL_MS;
  const poll = () =>
    setTimeout(() => {
      refresh().then(
        () => (delay = POLL_MS),
        () => (delay = Math.min(delay * 2, 120_000)),
      ).finally(poll);
    }, delay);
  poll();

  await inbox();
  console.log(`\n${c.dim}Type a customer message and press Enter (Enter alone re-runs the inbox, Ctrl-C quits).${c.reset}`);
  const rl = createInterface({ input: process.stdin });
  for await (const line of rl) {
    if (line.trim()) await triage("You", line.trim());
    else await inbox();
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
