import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Job } from "@tandem/core";
import { evidenceOf } from "../src/data/plan.js";
import type { RunSnapshot } from "../src/ui/ResultsPage.js";
import { APPLE, BLIND, MATRIX_EXCERPT, NANO } from "../src/ui/landingFacts.js";

/** The landing page quotes these numbers; recompute every one from the published snapshots. */
const load = (slug: string) =>
  JSON.parse(
    readFileSync(new URL(`../public/results/${slug}.json`, import.meta.url), "utf8"),
  ) as RunSnapshot;
const ev = (jobs: Job[], variant: string, target: string) =>
  evidenceOf(jobs).find((e) => e.variantId === variant && e.target === target)!;
const CLOUD = "cloud:gemini-3.5-flash-lite";

describe("landing page facts", () => {
  it("Apple numbers match the confirmation run", () => {
    const { jobs } = load(APPLE.slug);
    for (const v of ["v1", "v4"] as const) {
      const e = ev(jobs, v, APPLE.target);
      expect({ passes: e.passes, n: e.n }).toEqual({ passes: APPLE[v].passes, n: APPLE[v].n });
      expect(e.lb).toBeCloseTo(APPLE[v].lb, 3);
    }
    expect(ev(jobs, "v4", CLOUD)).toMatchObject(APPLE.cloudV4);
  });

  it("blind rewrite and Nano numbers match their runs", () => {
    const b = load(BLIND.slug).jobs;
    expect(ev(b, "v1", "ios:afm-27.2")).toMatchObject({ passes: BLIND.appleV1, n: BLIND.n });
    expect(ev(b, "v2", "ios:afm-27.2").passes).toBe(BLIND.appleV2);
    expect(ev(b, "v2", CLOUD).passes).toBe(BLIND.cloudV2);
    const n = load(NANO.slug).jobs;
    expect(ev(n, "v1", NANO.target)).toMatchObject(NANO.v1);
    expect(ev(n, "v4", NANO.target)).toMatchObject({ passes: NANO.v4.passes, n: NANO.v4.n });
    expect(ev(n, "v4", NANO.target).lb).toBeCloseTo(NANO.v4.lb, 3);
  });

  it("the matrix excerpt is real rows of the Apple run", () => {
    const s = load(APPLE.slug);
    const row = (caseId: string, target: string, variant: string) =>
      s.jobs
        .filter((j) => j.caseId === caseId && j.target === target && j.variantId === variant)
        .sort((a, b) => a.sample - b.sample)
        .map((j) => (j.verdict === "pass" ? "1" : "0"))
        .join("");
    for (const r of MATRIX_EXCERPT) {
      const c = s.cases.find((x) => x.id === r.caseId)!;
      expect(c.input.text.startsWith(r.text.replace(/…$/, ""))).toBe(true);
      expect(row(r.caseId, APPLE.target, "v1")).toBe(r.v1);
      expect(row(r.caseId, APPLE.target, "v4")).toBe(r.v4);
      expect(row(r.caseId, CLOUD, "v4")).toBe(r.cloud);
    }
  });
});
