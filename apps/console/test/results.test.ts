import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEFAULT_GATES, type Job } from "@tandem/core";
import { evidenceOf } from "../src/data/plan.js";
import { gateRun } from "../src/repair.js";
import type { RunSnapshot } from "../src/ui/ResultsPage.js";

/** The public results page and the README quote these runs; recompute them from the snapshots. */
const load = (slug: string) =>
  JSON.parse(
    readFileSync(new URL(`../public/results/${slug}.json`, import.meta.url), "utf8"),
  ) as RunSnapshot;
const ev = (jobs: Job[], variant: string, target: string) =>
  evidenceOf(jobs).find((e) => e.variantId === variant && e.target === target)!;
const verdict = (s: RunSnapshot, candidate: string, target: string) =>
  gateRun(s.jobs, "v1", undefined, { ...DEFAULT_GATES, tau: 0.85 }).find(
    (v) => v.candidate === candidate && v.target === target,
  )!;

describe("published results snapshots", () => {
  it("Apple confirmation run: v4 151/160 on device, accepted by every gate", () => {
    const s = load("apple-accepted");
    expect(ev(s.jobs, "v4", "ios:afm-27.2")).toMatchObject({
      n: 160,
      passes: 151,
      integrityFailures: 0,
    });
    expect(ev(s.jobs, "v4", "ios:afm-27.2").lb).toBeCloseTo(0.897, 3);
    expect(ev(s.jobs, "v1", "ios:afm-27.2")).toMatchObject({ n: 160, passes: 132 });
    expect(ev(s.jobs, "v1", "cloud:gemini-3.5-flash-lite")).toMatchObject({ passes: 146 });
    expect(verdict(s, "v4", "ios:afm-27.2").evaluation.accepted).toBe(true);
  });

  it("blind rewrite: better in the cloud, worse on Apple, rejected", () => {
    const s = load("apple-blind-rejected");
    expect(ev(s.jobs, "v2", "ios:afm-27.2").passes).toBe(58);
    expect(ev(s.jobs, "v1", "ios:afm-27.2").passes).toBe(68);
    expect(ev(s.jobs, "v2", "cloud:gemini-3.5-flash-lite").passes).toBe(74);
    expect(verdict(s, "v2", "ios:afm-27.2").evaluation.accepted).toBe(false);
  });

  it("Nano confirmation run: repair helps but is rejected", () => {
    const s = load("nano-rejected");
    expect(ev(s.jobs, "v4", "chrome:158").passes).toBe(136);
    expect(ev(s.jobs, "v1", "chrome:158").passes).toBe(130);
    expect(verdict(s, "v4", "chrome:158").evaluation.accepted).toBe(false);
  });

  it("carries no user ids", () => {
    for (const slug of ["apple-accepted", "apple-blind-rejected", "nano-rejected"]) {
      const raw = readFileSync(new URL(`../public/results/${slug}.json`, import.meta.url), "utf8");
      expect(raw).not.toMatch(/leaseOwner|createdBy|memberUids|"uid"/);
    }
  });
});
