import {
  canonicalJson,
  DEFAULT_GATES,
  evaluateRepair,
  isDeviceTarget,
  parseOutput,
  validateOutput,
  variantHash,
  type Case,
  type Evidence,
  type Feature,
  type GateSettings,
  type Job,
  type ModelId,
  type OutputSchema,
  type Policy,
  type RepairEvaluation,
  type Variant,
} from "@tandem/core";
import type { InferenceBackend } from "@tandem/runtime";
import { evidenceOf } from "./data/plan.js";

/**
 * Repair: a cloud model proposes a new prompt variant for a (feature, device model) pair that
 * failed, from TRAIN failures only — holdout cases are never shown to it, so the holdout gate stays
 * an honest test (ADR 0003). The candidate then runs beside its parent in one run, on every target,
 * and the three gates decide.
 */

export const REPAIR_SCHEMA: OutputSchema = {
  type: "object",
  properties: {
    systemInstruction: { type: "string", minLength: 10, maxLength: 4000 },
    promptTemplate: { type: "string", minLength: 10, maxLength: 8000 },
    rationale: { type: "string", maxLength: 600 },
  },
  required: ["systemInstruction", "promptTemplate", "rationale"],
};

export const REPAIR_SYSTEM = [
  "You improve prompts for a small on-device language model (much weaker than you).",
  "You get the current system instruction and prompt template, the output schema, a per-check failure report on the training cases, and failing examples with what was expected.",
  "Write a new system instruction and prompt template that fix the failing checks for the small model without overfitting to the examples:",
  "- make the smallest change that fixes the failing checks; keep the structure and order of the current prompt;",
  "- copy every line about a STABLE field verbatim: those rules already work on this model, and rewording them breaks them;",
  "- describe rules and definitions, never copy example messages or their answers into the prompt;",
  "- small models follow short, explicit rules; if latency is the failing check, shorten wording but keep every rule;",
  "- the template must contain the placeholder {{input}} exactly once.",
  "rationale: one or two sentences on which failing check each change addresses.",
].join("\n");

/** One strategy per candidate, so the candidates differ in approach rather than by chance. */
export const REPAIR_STRATEGIES = [
  "Strategy: add one-line definitions for the labels the model confuses, stating the boundary between them.",
  "Strategy: add explicit tie-break rules for the confused cases, phrased as 'if … choose …'.",
  "Strategy: reword only the failing field's rule so the most common decision comes first and exceptions follow.",
] as const;

export interface Failure {
  input: string;
  output?: string;
  failed: string[];
}

/** Train-split failures of `variantId` on `target`, most common failure first. Holdout is excluded. */
export function trainFailures(jobs: readonly Job[], cases: ReadonlyMap<string, Case>, variantId: string, target: ModelId, max = 12): Failure[] {
  const out: Failure[] = [];
  for (const j of jobs) {
    if (j.variantId !== variantId || j.target !== target || j.state !== "done") continue;
    if (j.verdict === "pass" || j.verdict === "pending_judge") continue;
    const c = cases.get(j.caseId);
    if (!c || c.split !== "train" || j.split === "holdout") continue;
    out.push({
      input: c.input.text,
      ...(j.result?.outputText !== undefined ? { output: j.result.outputText } : {}),
      failed: (j.checks ?? []).filter((k) => !k.pass).map((k) => `${k.id}${k.detail ? `: ${k.detail}` : ""}`),
    });
  }
  return out.slice(0, max);
}

export interface CheckStat {
  /** Check id, e.g. `assert:0:equals` or `latency`. */
  check: string;
  /** The output field an assertion checks, when the check is an assertion. */
  field?: string;
  failures: number;
}

/** What failed on the train split, per check, and which fields never failed. Holdout is excluded. */
export interface FailureReport {
  /** Train samples of the variant on the target. */
  samples: number;
  /** Checks that failed at least once, most failures first. */
  failing: CheckStat[];
  /** Asserted fields whose checks passed on every train sample: their rules must not change. */
  stable: string[];
  /** Failing examples, one per case. */
  failures: Failure[];
}

const fieldOf = (c: Case | undefined, check: string): string | undefined => {
  const m = /^assert:(\d+):/.exec(check);
  if (!m || !c) return undefined;
  const a = (c.asserts ?? [])[Number(m[1])] as { path?: string } | undefined;
  return a?.path;
};

export function failureReport(jobs: readonly Job[], cases: ReadonlyMap<string, Case>, variantId: string, target: ModelId, max = 12): FailureReport {
  const stats = new Map<string, CheckStat>();
  const asserted = new Set<string>();
  const failedFields = new Set<string>();
  const seen = new Set<string>();
  const failures: Failure[] = [];
  let samples = 0;
  for (const j of jobs) {
    if (j.variantId !== variantId || j.target !== target || j.state !== "done") continue;
    const c = cases.get(j.caseId);
    if (!c || c.split !== "train" || j.split === "holdout") continue;
    if (j.verdict === "pending_judge") continue;
    samples++;
    for (const a of c.asserts ?? []) if ((a as { path?: string }).path) asserted.add((a as { path: string }).path);
    for (const k of j.checks ?? []) {
      if (k.pass) continue;
      const field = fieldOf(c, k.id);
      if (field) failedFields.add(field);
      const s = stats.get(k.id) ?? { check: k.id, ...(field ? { field } : {}), failures: 0 };
      s.failures++;
      stats.set(k.id, s);
    }
    if (j.verdict !== "pass" && !seen.has(c.id) && failures.length < max) {
      seen.add(c.id);
      failures.push({
        input: c.input.text,
        ...(j.result?.outputText !== undefined ? { output: j.result.outputText } : {}),
        failed: (j.checks ?? []).filter((k) => !k.pass).map((k) => `${fieldOf(c, k.id) ?? k.id}${k.detail ? `: ${k.detail}` : ""}`),
      });
    }
  }
  return {
    samples,
    failing: [...stats.values()].sort((a, b) => b.failures - a.failures),
    stable: [...asserted].filter((f) => !failedFields.has(f)).sort(),
    failures,
  };
}

export function repairPrompt(
  feature: Pick<Feature, "name" | "description" | "outputSchema" | "outputKind">,
  parent: Pick<Variant, "systemInstruction" | "promptTemplate">,
  target: ModelId,
  report: FailureReport | readonly Failure[],
  strategy?: string,
): string {
  const r: FailureReport = Array.isArray(report)
    ? { samples: 0, failing: [], stable: [], failures: report as Failure[] }
    : (report as FailureReport);
  return [
    `Feature: ${feature.name}${feature.description ? ` — ${feature.description}` : ""}`,
    `Target model: ${target} (small on-device model)`,
    `Output kind: ${feature.outputKind}; schema: ${canonicalJson(feature.outputSchema)}`,
    "",
    "Current system instruction:",
    "<<<",
    parent.systemInstruction,
    ">>>",
    "Current prompt template:",
    "<<<",
    parent.promptTemplate,
    ">>>",
    "",
    ...(r.samples > 0
      ? [
          `Failure report on ${r.samples} training samples:`,
          ...r.failing.map((s) => `- ${s.field ? `field "${s.field}"` : s.check}: failed ${s.failures} times`),
          `STABLE fields (passed on every training sample, copy their lines verbatim): ${r.stable.join(", ") || "none"}`,
          "",
        ]
      : []),
    `Failing examples (${r.failures.length}):`,
    ...r.failures.map((f, i) =>
      [`#${i + 1} input: ${f.input}`, `   output: ${f.output ?? "(none)"}`, `   failed: ${f.failed.join(" | ") || "unknown"}`].join("\n"),
    ),
    ...(strategy ? ["", strategy] : []),
  ].join("\n");
}

/**
 * Lines of the parent that state a stable field's rule (`field: …`) and are missing from the
 * candidate. A candidate that rewrites a rule that already works is rejected before it costs a run.
 */
export function rewrittenStableRules(
  parent: Pick<Variant, "systemInstruction" | "promptTemplate">,
  candidate: Pick<Variant, "systemInstruction" | "promptTemplate">,
  stable: readonly string[],
): string[] {
  const lines = (v: Pick<Variant, "systemInstruction" | "promptTemplate">) =>
    `${v.systemInstruction}\n${v.promptTemplate}`.split("\n").map((l) => l.trim()).filter(Boolean);
  const have = new Set(lines(candidate));
  return lines(parent).filter((l) => stable.some((f) => l.startsWith(`${f}:`)) && !have.has(l));
}

export interface Proposal {
  systemInstruction: string;
  promptTemplate: string;
  rationale: string;
}

export function parseProposal(text: string): Proposal | undefined {
  const p = parseOutput("json", text);
  if (!p.ok || validateOutput(REPAIR_SCHEMA, p.value).length > 0) return undefined;
  const v = p.value as Proposal;
  if (v.promptTemplate.split("{{input}}").length !== 2) return undefined;
  return v;
}

/** Ask the cloud repair model for a candidate; returns an immutable repair variant ready to save. */
export async function proposeRepair(o: {
  backend: InferenceBackend;
  model: string;
  feature: Feature;
  parent: Variant;
  target: ModelId;
  failures: readonly Failure[] | FailureReport;
  existingIds: readonly string[];
  strategy?: string;
}): Promise<Variant> {
  const examples = Array.isArray(o.failures) ? o.failures : (o.failures as FailureReport).failures;
  if (examples.length === 0) throw new Error("no train failures to repair");
  const res = await o.backend.generate({
    target: "cloud",
    cloudModel: o.model,
    systemInstruction: REPAIR_SYSTEM,
    prompt: repairPrompt(o.feature, o.parent, o.target, o.failures, o.strategy),
    outputKind: "json",
    outputSchema: REPAIR_SCHEMA,
  });
  const p = parseProposal(res.text);
  if (!p) throw new Error("repair model returned an unusable proposal");
  return {
    id: nextVariantId(o.existingIds),
    featureId: o.feature.id,
    systemInstruction: p.systemInstruction,
    promptTemplate: p.promptTemplate,
    sha256: await variantHash(p.systemInstruction, p.promptTemplate),
    parentId: o.parent.id,
    origin: "repair",
    targetModelId: o.target,
    rationale: p.rationale.slice(0, 600),
  };
}

/**
 * Several candidates at once, one per strategy. Unusable proposals, duplicates, and candidates that
 * rewrite a stable field's rule are dropped here, before any device time is spent on them. Every
 * survivor then runs beside the parent and faces the same three gates.
 */
export async function proposeRepairs(o: {
  backend: InferenceBackend;
  model: string;
  feature: Feature;
  parent: Variant;
  target: ModelId;
  report: FailureReport;
  existingIds: readonly string[];
  strategies?: readonly string[];
}): Promise<{ candidates: Variant[]; dropped: string[] }> {
  const strategies = o.strategies ?? REPAIR_STRATEGIES;
  const settled = await Promise.allSettled(
    strategies.map((strategy) =>
      proposeRepair({ ...o, failures: o.report, existingIds: o.existingIds, strategy }),
    ),
  );
  const candidates: Variant[] = [];
  const dropped: string[] = [];
  const ids = [...o.existingIds];
  const hashes = new Set<string>([o.parent.sha256]);
  settled.forEach((s, i) => {
    const label = `candidate ${i + 1}`;
    if (s.status === "rejected") {
      dropped.push(`${label}: ${s.reason instanceof Error ? s.reason.message : String(s.reason)}`);
      return;
    }
    const v = s.value;
    if (hashes.has(v.sha256)) {
      dropped.push(`${label}: duplicate prompt`);
      return;
    }
    const rewritten = rewrittenStableRules(o.parent, v, o.report.stable);
    if (rewritten.length > 0) {
      dropped.push(`${label}: rewrote a stable rule (${rewritten[0]!.split(":")[0]})`);
      return;
    }
    hashes.add(v.sha256);
    const id = nextVariantId(ids);
    ids.push(id);
    candidates.push({ ...v, id });
  });
  return { candidates, dropped };
}

export function nextVariantId(existing: readonly string[]): string {
  return `v${Math.max(0, ...existing.map((v) => Number(v.replace(/\D/g, "")) || 0)) + 1}`;
}

export interface CandidateVerdict {
  candidate: string;
  parent: string;
  target: ModelId;
  evaluation: RepairEvaluation;
  train: Evidence | undefined;
  holdout: Evidence | undefined;
}

/**
 * Gate every (candidate, device target) pair in a run that also measured the parent. Parent and
 * candidate ran side by side, so the regression gate compares like with like.
 */
export function gateRun(jobs: readonly Job[], parentId: string, live: Policy | undefined, settings: GateSettings = DEFAULT_GATES): CandidateVerdict[] {
  const all = evidenceOf(jobs);
  const train = evidenceOf(jobs, "train");
  const holdout = evidenceOf(jobs, "holdout");
  const find = (ev: Evidence[], v: string, t: ModelId) => ev.find((e) => e.variantId === v && e.target === t);
  const variants = [...new Set(jobs.map((j) => j.variantId))].filter((v) => v !== parentId);
  const targets = [...new Set(jobs.map((j) => j.target))];
  const out: CandidateVerdict[] = [];
  for (const candidate of variants)
    for (const target of targets.filter(isDeviceTarget)) {
      const tr = find(train, candidate, target);
      const ho = find(holdout, candidate, target);
      const regression = targets
        .filter((t) => t !== target)
        .map((t) => ({
          target: t,
          parent: find(all, parentId, t) ?? { n: 0, passes: 0 },
          candidate: find(all, candidate, t) ?? { n: 0, passes: 0 },
          parentOnDevice: (live?.rules[t]?.mode ?? "ONLY_IN_CLOUD").includes("DEVICE"),
        }));
      out.push({
        candidate,
        parent: parentId,
        target,
        train: tr,
        holdout: ho,
        evaluation: evaluateRepair(
          { train: tr ?? { n: 0, passes: 0 }, ...(ho ? { holdout: ho } : {}), regression },
          settings,
        ),
      });
    }
  return out;
}
