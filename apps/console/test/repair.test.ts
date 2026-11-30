import { describe, expect, it } from "vitest";
import type { Case, Job, ModelId, Verdict } from "@tandem/core";
import type { InferenceBackend } from "@tandem/runtime";
import { counterDemo } from "../src/data/seed.js";
import { failureReport, gateRun, nextVariantId, parseProposal, proposeRepair, proposeRepairs, repairPrompt, rewrittenStableRules, trainFailures } from "../src/repair.js";

const seed = await counterDemo();
const triage = seed[0]!;
const cases = new Map<string, Case>(triage.cases.map((c) => [c.id, c]));
const trainCase = triage.cases.find((c) => c.split === "train")!;
const holdoutCase = triage.cases.find((c) => c.split === "holdout")!;

const job = (caseId: string, variantId: string, target: ModelId, verdict: Verdict, split: "train" | "holdout", sample = 0): Job => ({
  id: `${caseId}-${variantId}-${target}-${sample}`,
  runId: "r",
  caseId,
  variantId,
  target,
  split,
  sample,
  state: "done",
  attempt: 1,
  verdict,
  result: { backend: "ON_DEVICE", latencyMs: 900, modelId: target, inputChars: 10, outputText: '{"language":"other"}' },
  checks: [{ id: "assert:2:equals", pass: verdict === "pass", detail: 'expected "en", got "other"' }],
});

describe("trainFailures", () => {
  it("shows only train failures of the variant on the target — never holdout", () => {
    const jobs = [
      job(trainCase.id, "v1", "chrome:158", "fail", "train"),
      job(holdoutCase.id, "v1", "chrome:158", "fail", "holdout"),
      job(trainCase.id, "v1", "chrome:158", "pass", "train", 1),
      job(trainCase.id, "v1", "cloud:m", "fail", "train"),
    ];
    const f = trainFailures(jobs, cases, "v1", "chrome:158");
    expect(f).toHaveLength(1);
    expect(f[0]!.input).toBe(trainCase.input.text);
    expect(f[0]!.failed[0]).toContain('expected "en"');
    expect(repairPrompt(triage.feature, triage.variants[0]!, "chrome:158", f)).not.toContain(holdoutCase.input.text);
  });
});

describe("proposals", () => {
  const good = JSON.stringify({ systemInstruction: "Answer JSON only, always.", promptTemplate: "Rules...\nMessage:\n{{input}}", rationale: "Defines language codes." });
  it("accepts only schema-valid proposals with exactly one {{input}}", () => {
    expect(parseProposal(good)?.rationale).toBe("Defines language codes.");
    expect(parseProposal(good.replace("{{input}}", "nothing here"))).toBeUndefined();
    expect(parseProposal(JSON.stringify({ systemInstruction: "x" }))).toBeUndefined();
    expect(parseProposal("{{input}} {{input}}")).toBeUndefined();
  });

  it("returns an immutable repair variant pinned to its target", async () => {
    const backend: InferenceBackend = { availability: async () => "unavailable", generate: async () => ({ text: good, backend: "IN_CLOUD" }) };
    const v = await proposeRepair({ backend, model: "gemini-4-hydrogen", feature: triage.feature, parent: triage.variants[0]!, target: "chrome:158", failures: [{ input: "x", failed: ["a"] }], existingIds: ["v1", "v3"] });
    expect(v).toMatchObject({ id: "v4", origin: "repair", parentId: "v1", targetModelId: "chrome:158", featureId: "triage" });
    expect(v.sha256).toMatch(/^[a-f0-9]{64}$/);
    await expect(proposeRepair({ backend, model: "m", feature: triage.feature, parent: triage.variants[0]!, target: "chrome:158", failures: [], existingIds: [] })).rejects.toThrow(/no train failures/);
    const bad: InferenceBackend = { ...backend, generate: async () => ({ text: "sure", backend: "IN_CLOUD" }) };
    await expect(proposeRepair({ backend: bad, model: "m", feature: triage.feature, parent: triage.variants[0]!, target: "chrome:158", failures: [{ input: "x", failed: [] }], existingIds: [] })).rejects.toThrow(/unusable/);
    expect(nextVariantId([])).toBe("v1");
  });
});

describe("gateRun", () => {
  const many = (variantId: string, target: ModelId, split: "train" | "holdout", n: number, passes: number) =>
    Array.from({ length: n }, (_, i) => job(`${split}${i}`, variantId, target, i < passes ? "pass" : "fail", split));

  it("accepts a candidate that passes train, holdout and regression", () => {
    const jobs = [
      ...many("v1", "chrome:158", "train", 40, 12),
      ...many("v2", "chrome:158", "train", 40, 40),
      ...many("v2", "chrome:158", "holdout", 20, 20),
      ...many("v1", "cloud:m", "train", 40, 38),
      ...many("v2", "cloud:m", "train", 40, 39),
    ];
    const [r] = gateRun(jobs, "v1", undefined);
    expect(r).toMatchObject({ candidate: "v2", target: "chrome:158" });
    expect(r!.evaluation.accepted).toBe(true);
    expect(r!.evaluation.gates.map((g) => g.gate)).toEqual(["train", "holdout", "regression"]);
  });

  it("stops at the first failing gate", () => {
    const weak = gateRun([...many("v2", "chrome:158", "train", 40, 30), ...many("v1", "chrome:158", "train", 40, 10)], "v1", undefined);
    expect(weak[0]!.evaluation).toMatchObject({ accepted: false, failedAt: "train" });
    const noHoldout = gateRun(many("v2", "chrome:158", "train", 40, 40), "v1", undefined);
    expect(noHoldout[0]!.evaluation.failedAt).toBe("holdout");
    const regress = gateRun(
      [
        ...many("v2", "chrome:158", "train", 40, 40),
        ...many("v2", "chrome:158", "holdout", 20, 20),
        ...many("v1", "android:nano", "train", 40, 40),
        ...many("v2", "android:nano", "train", 40, 20),
      ],
      "v1",
      { rules: { "android:nano": { mode: "PREFER_ON_DEVICE" } } } as never,
    );
    const chrome = regress.find((r) => r.target === "chrome:158")!;
    expect(chrome.evaluation.failedAt).toBe("regression");
  });
});

describe("edge cases", () => {
  it("handles failures without output or checks, missing cases and pending samples", () => {
    const bare: Job = { ...job(trainCase.id, "v1", "chrome:158", "error", "train"), result: { backend: "UNKNOWN", latencyMs: 0, modelId: "chrome:158", inputChars: 1, errorCode: "BUSY" }, checks: undefined };
    const jobs = [
      bare,
      job("gone", "v1", "chrome:158", "fail", "train"),
      job(trainCase.id, "v1", "chrome:158", "pending_judge", "train", 2),
      { ...job(trainCase.id, "v1", "chrome:158", "fail", "train", 3), state: "leased" as const },
    ];
    const f = trainFailures(jobs, cases, "v1", "chrome:158");
    expect(f).toEqual([{ input: trainCase.input.text, failed: [] }]);
    const p = repairPrompt({ ...triage.feature, description: undefined }, triage.variants[0]!, "chrome:158", [{ input: "x", failed: [] }]);
    expect(p).toContain("output: (none)");
    expect(p).toContain("failed: unknown");
  });

  it("gates a candidate with no measurements as a train failure", () => {
    const r = gateRun([job("a", "v2", "cloud:m", "pass", "train"), job("a", "v1", "chrome:158", "pass", "train")], "v1", undefined);
    expect(r).toEqual([expect.objectContaining({ candidate: "v2", target: "chrome:158", train: undefined })]);
    expect(r[0]!.evaluation.failedAt).toBe("train");
  });
});

describe("failure report (repair v2)", () => {
  const intentFail = (caseId: string, split: "train" | "holdout", sample = 0): Job => ({
    ...job(caseId, "v1", "ios:afm-27.2", "fail", split, sample),
    checks: [
      { id: "assert:0:equals", pass: false, detail: 'expected "other", got "product_question"' },
      { id: "assert:1:equals", pass: true },
      { id: "assert:2:equals", pass: true },
    ],
  });
  const pass = (caseId: string, sample = 0): Job => ({
    ...job(caseId, "v1", "ios:afm-27.2", "pass", "train", sample),
    checks: [
      { id: "assert:0:equals", pass: true },
      { id: "assert:1:equals", pass: true },
      { id: "assert:2:equals", pass: true },
    ],
  });
  const train = triage.cases.filter((c) => c.split === "train");

  it("counts failures per field on train only, names stable fields, one example per case", () => {
    const jobs = [intentFail(train[0]!.id, "train"), intentFail(train[0]!.id, "train", 1), pass(train[1]!.id), intentFail(holdoutCase.id, "holdout")];
    const r = failureReport(jobs, cases, "v1", "ios:afm-27.2");
    expect(r.samples).toBe(3);
    expect(r.failing).toEqual([{ check: "assert:0:equals", field: "intent", failures: 2 }]);
    expect(r.stable).toEqual(expect.arrayContaining(["orderId", "language"]));
    expect(r.stable).not.toContain("intent");
    expect(r.failures).toHaveLength(1);
    expect(r.failures[0]!.failed[0]).toMatch(/^intent: expected "other"/);
    const prompt = repairPrompt(triage.feature, triage.variants[0]!, "ios:afm-27.2", r, "Strategy: X");
    expect(prompt).toContain('field "intent": failed 2 times');
    expect(prompt).toMatch(/STABLE fields .*language/);
    expect(prompt).toContain("Strategy: X");
    expect(prompt).not.toContain(holdoutCase.input.text);
  });

  it("flags a candidate that rewrote a stable field's rule", () => {
    const parent = { systemInstruction: "JSON only.", promptTemplate: "intent: a | b\nurgency: high if angry\n{{input}}" };
    expect(rewrittenStableRules(parent, { ...parent, promptTemplate: "intent: a | b (a means x)\nurgency: high if angry\n{{input}}" }, ["urgency"])).toEqual([]);
    expect(rewrittenStableRules(parent, { ...parent, promptTemplate: "intent: a | b\nurgency: high when upset\n{{input}}" }, ["urgency"])).toEqual(["urgency: high if angry"]);
  });

  it("proposes one candidate per strategy and drops unusable, duplicate and rule-breaking ones", async () => {
    const parent = triage.variants[0]!;
    const keep = parent.promptTemplate.replace("intent:", "intent (other = not about an order or a product):");
    const prompts: string[] = [];
    const replies = [
      { systemInstruction: parent.systemInstruction, promptTemplate: keep, rationale: "defines other" },
      { systemInstruction: parent.systemInstruction, promptTemplate: keep, rationale: "same again" },
      { systemInstruction: parent.systemInstruction, promptTemplate: keep.replace(/urgency:.*\n/, "urgency: decide\n"), rationale: "touches urgency" },
    ];
    const backend: InferenceBackend = {
      availability: async () => "unavailable",
      generate: async (req) => {
        prompts.push(req.prompt);
        return { text: JSON.stringify(replies[prompts.length - 1]), backend: "IN_CLOUD" };
      },
    };
    const report = { samples: 52, failing: [{ check: "assert:0:equals", field: "intent", failures: 10 }], stable: ["language", "orderId", "urgency"], failures: [{ input: "x", failed: ["intent"] }] };
    const r = await proposeRepairs({ backend, model: "m", feature: triage.feature, parent, target: "ios:afm-27.2", report, existingIds: ["v1", "v2"] });
    expect(prompts).toHaveLength(3);
    expect(new Set(prompts.map((p) => p.split("Strategy:")[1])).size).toBe(3);
    expect(r.candidates.map((c) => c.id)).toEqual(["v3"]);
    expect(r.dropped).toEqual(["candidate 2: duplicate prompt", "candidate 3: rewrote a stable rule (urgency)"]);
  });
  it("skips jobs it must not learn from, keeps non-assert checks, and caps examples", () => {
    const t = train.slice(0, 3).map((c) => c.id);
    const latency = (caseId: string): Job => ({
      ...job(caseId, "v1", "ios:afm-27.2", "fail", "train"),
      result: { backend: "ON_DEVICE", latencyMs: 9000, modelId: "ios:afm-27.2", inputChars: 10 },
      checks: [{ id: "latency", pass: false }],
    });
    const jobs: Job[] = [
      latency(t[0]!),
      latency(t[1]!),
      latency(t[2]!),
      { ...latency(t[0]!), variantId: "v9" },
      { ...latency(t[0]!), target: "chrome:158" },
      { ...latency(t[0]!), state: "queued" },
      { ...latency(t[0]!), verdict: "pending_judge" },
      { ...latency("missing-case") },
    ];
    const r = failureReport(jobs, cases, "v1", "ios:afm-27.2", 2);
    expect(r.samples).toBe(3);
    expect(r.failing).toEqual([{ check: "latency", failures: 3 }]);
    expect(r.failures).toHaveLength(2);
    expect(r.failures[0]).toEqual({ input: trainCase.input.text, failed: ["latency"] });
    const prompt = repairPrompt({ ...triage.feature, description: "" }, triage.variants[0]!, "ios:afm-27.2", { ...r, stable: [] });
    expect(prompt).toContain("- latency: failed 3 times");
    expect(prompt).toContain("copy their lines verbatim): none");
    expect(prompt).toContain("output: (none)");
    expect(prompt.startsWith(`Feature: ${triage.feature.name}\n`)).toBe(true);
  });

  it("reports why each candidate was dropped when the repair model fails", async () => {
    const parent = triage.variants[0]!;
    let n = 0;
    const backend: InferenceBackend = {
      availability: async () => "unavailable",
      generate: async () => {
        n++;
        if (n === 1) throw "quota"; // a non-Error rejection
        if (n === 2) throw new Error("429");
        return { text: "not json", backend: "IN_CLOUD" };
      },
    };
    const report = { samples: 4, failing: [], stable: [], failures: [{ input: "x", failed: [] }] };
    const r = await proposeRepairs({ backend, model: "m", feature: triage.feature, parent, target: "ios:afm-27.2", report, existingIds: ["v1"] });
    expect(r.candidates).toEqual([]);
    expect(r.dropped).toEqual(["candidate 1: quota", "candidate 2: 429", "candidate 3: repair model returned an unusable proposal"]);
    await expect(
      proposeRepair({ backend, model: "m", feature: triage.feature, parent, target: "ios:afm-27.2", failures: { ...report, failures: [] }, existingIds: ["v1"] }),
    ).rejects.toThrow("no train failures");
  });
});
