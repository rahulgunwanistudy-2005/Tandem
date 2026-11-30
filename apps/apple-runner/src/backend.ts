import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { createInterface } from "node:readline";
import { TandemError, type ErrorCode, type OutputKind, type OutputSchema } from "@tandem/core";
import type {
  DeviceAvailability,
  InferenceBackend,
  InferenceRequest,
  InferenceResponse,
} from "@tandem/runtime";

/** The only model name tandem-afm reports: Apple's on-device system model. */
export const ON_DEVICE_MODEL = "apple-system-language-model";

const CODES: readonly ErrorCode[] = [
  "MODEL_UNAVAILABLE",
  "MODEL_DOWNLOADING",
  "BUSY",
  "QUOTA",
  "GUARDRAIL",
  "SCHEMA_INVALID",
  "INPUT_TOO_LONG",
  "INTEGRITY_CLOUD_ANSWER",
  "OFFLINE",
  "UNKNOWN",
];

export type HelperReply =
  | { id: string; ok: true; availability?: string; text?: string; model?: string; ms?: number }
  | { id: string; ok: false; code: string; message?: string };

/** tandem-afm availability string → the runner's availability vocabulary. */
export function toAvailability(a: string | undefined): DeviceAvailability {
  if (a === "available") return "available";
  if (a === "downloading") return "downloading";
  return "unavailable";
}

/** What constrained decoding the device gets: the same shapes Chrome's responseConstraint gets. */
export function constraintFor(
  kind: OutputKind,
  schema: OutputSchema | undefined,
): object | undefined {
  if (kind === "text" || !schema) return undefined;
  if (kind === "enum")
    return { type: "string", ...(schema.enum ? { enum: [...schema.enum] } : {}) };
  return schema;
}

/**
 * A helper reply → an inference response. The backend is ON_DEVICE only when the helper names the
 * on-device system model; anything else is recorded as UNKNOWN, which the checks turn into an
 * integrity failure on a device job (never a pass).
 */
export function toResponse(r: HelperReply): InferenceResponse {
  if (!r.ok) {
    const code = (CODES as readonly string[]).includes(r.code) ? (r.code as ErrorCode) : "UNKNOWN";
    throw new TandemError(code, r.message ?? r.code);
  }
  if (typeof r.text !== "string") throw new TandemError("UNKNOWN", "helper returned no text");
  return { text: r.text, backend: r.model === ON_DEVICE_MODEL ? "ON_DEVICE" : "UNKNOWN" };
}

/**
 * Apple Foundation Models through the tandem-afm helper (JSON lines over stdio). One request at a
 * time, matching on-device inference; the helper opens a fresh session per request.
 * Device only: this backend has no cloud path at all.
 */
export class AppleFMBackend implements InferenceBackend {
  private child: ChildProcessWithoutNullStreams | undefined;
  private readonly waiting = new Map<string, (r: HelperReply) => void>();
  private seq = 0;
  private chain: Promise<unknown> = Promise.resolve();

  constructor(private readonly helperPath: string) {}

  async availability(): Promise<DeviceAvailability> {
    const r = await this.call({ op: "availability" });
    return r.ok ? toAvailability(r.availability) : "unavailable";
  }

  async generate(req: InferenceRequest): Promise<InferenceResponse> {
    if (req.target !== "device")
      throw new TandemError("UNKNOWN", "the Apple runner only runs device jobs");
    const schema = constraintFor(req.outputKind, req.outputSchema);
    return toResponse(
      await this.call({
        op: "generate",
        system: req.systemInstruction,
        prompt: req.prompt,
        ...(schema ? { schema } : {}),
      }),
    );
  }

  dispose(): void {
    this.child?.kill();
    this.child = undefined;
  }

  private call(body: Record<string, unknown>): Promise<HelperReply> {
    const run = () =>
      new Promise<HelperReply>((resolve, reject) => {
        const child = this.ensure();
        const id = String(++this.seq);
        this.waiting.set(id, resolve);
        child.stdin.write(`${JSON.stringify({ id, ...body })}\n`, (e) => {
          if (e) {
            this.waiting.delete(id);
            reject(e);
          }
        });
      });
    const next = this.chain.then(run, run);
    this.chain = next.catch(() => undefined);
    return next;
  }

  private ensure(): ChildProcessWithoutNullStreams {
    if (this.child) return this.child;
    const child = spawn(this.helperPath, [], { stdio: ["pipe", "pipe", "pipe"] });
    createInterface({ input: child.stdout }).on("line", (line) => {
      let r: HelperReply;
      try {
        r = JSON.parse(line) as HelperReply;
      } catch {
        return;
      }
      const done = this.waiting.get(r.id);
      this.waiting.delete(r.id);
      done?.(r);
    });
    child.stderr.on("data", (d: Buffer) => process.stderr.write(d));
    child.on("exit", () => {
      this.child = undefined;
      for (const [id, done] of this.waiting)
        done({ id, ok: false, code: "UNKNOWN", message: "tandem-afm exited" });
      this.waiting.clear();
    });
    this.child = child;
    return child;
  }
}
