import { useEffect, useMemo, useState } from "react";
import {
  DEFAULT_GATES,
  DEFAULT_SETTINGS,
  type Case,
  type Feature,
  type Job,
  type Variant,
} from "@tandem/core";
import type { Run } from "../data/repo.js";
import { evidenceOf, orderTargets, type Cell } from "../data/plan.js";
import { gateRun } from "../repair.js";
import { href } from "./hooks.js";
import { GatesPanel } from "./RepairPanel.js";
import { SiteNav } from "./Landing.js";
import { CellDrawer, EvidenceTable, MatrixTable, Progress } from "./RunPage.js";

/** One run exported read-only from production Firestore (apps/console/public/results). */
export interface RunSnapshot {
  meta: { slug: string; title: string; description: string; exportedAt: string; source: string };
  run: Run;
  feature: Feature;
  settings: { tau?: number; minN?: number };
  cases: Case[];
  variants: (Variant & { rationale?: string; targetModelId?: string })[];
  jobs: Job[];
}

interface IndexEntry {
  slug: string;
  title: string;
  description: string;
  runId: string;
}

const base = `${import.meta.env.BASE_URL}results/`;
const fetchJson = async <T,>(path: string): Promise<T> => {
  const r = await fetch(base + path);
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return (await r.json()) as T;
};

/**
 * Public, read-only results: real runs exported from the production project, recomputed in the
 * browser with the same evidence and gate code the console uses before a publish. No sign-in.
 */
export function ResultsPage({ slug }: { slug: string | undefined }) {
  const [index, setIndex] = useState<IndexEntry[]>();
  const [snap, setSnap] = useState<RunSnapshot>();
  const [err, setErr] = useState<string>();
  const current = slug ?? index?.[0]?.slug;

  useEffect(() => {
    fetchJson<IndexEntry[]>("index.json").then(setIndex, (e: Error) => setErr(e.message));
  }, []);
  useEffect(() => {
    if (!current) return;
    setSnap(undefined);
    fetchJson<RunSnapshot>(`${current}.json`).then(setSnap, (e: Error) => setErr(e.message));
  }, [current]);

  const entry = index?.find((e) => e.slug === current);
  return (
    <div className="site results">
      <SiteNav current="results" />
      <div className="results-wrap">
        <header className="results-intro">
          <h1>Which prompts have earned the device?</h1>
          <p>
            Counter&apos;s triage feature: 40 hand-written cases, run on two on-device models on one
            Apple M1 and a cloud reference through Firebase AI Logic. Every number below is
            recomputed in your browser from the raw job records with the same code that gates a
            publish. A prompt earns the device when the Wilson 95% lower bound clears τ = 0.85.
          </p>
        </header>
        <nav className="results-tabs" aria-label="Runs">
          {(index ?? []).map((e) => (
            <a
              key={e.slug}
              className={e.slug === current ? "active" : ""}
              aria-current={e.slug === current ? "page" : undefined}
              href={href("results", e.slug)}
            >
              {e.title}
            </a>
          ))}
        </nav>
        {err && (
          <p className="error-text small">
            These results could not load ({err}). Reload the page to try again.
          </p>
        )}
        {snap ? (
          <SnapshotView snap={snap} title={entry?.title ?? snap.meta.title} />
        ) : (
          !err && <p className="muted">Loading the run…</p>
        )}
      </div>
    </div>
  );
}

function SnapshotView({ snap, title }: { snap: RunSnapshot; title: string }) {
  const { run, feature, jobs, cases, variants } = snap;
  const [open, setOpen] = useState<Cell>();
  const settings = {
    ...DEFAULT_SETTINGS,
    ...snap.settings,
    latencyBudgetMs: feature.latencyBudgetMs,
  };
  const parentId = feature.defaultVariantId ?? "v1";
  const targets = useMemo(() => orderTargets(run.targets), [run]);
  const evidence = useMemo(() => evidenceOf(jobs), [jobs]);
  const verdicts = useMemo(
    () => gateRun(jobs, parentId, undefined, { ...DEFAULT_GATES, tau: settings.tau }),
    [jobs, parentId, settings.tau],
  );
  const shown = variants
    .filter((v) => run.variantIds.includes(v.id))
    .sort((a, b) => a.id.localeCompare(b.id));
  const byId = new Map(cases.map((c) => [c.id, c]));

  return (
    <>
      <section className="results-run">
        <h2>{title}</h2>
        <div>
          <p>{snap.meta.description}</p>
          <p className="results-meta">
            Run <span className="mono">{run.id.slice(0, 8)}</span>: {run.caseCount} cases,{" "}
            {run.samples} samples each, {run.variantIds.length} prompts on {targets.length} targets.
            Exported from production Firestore on {snap.meta.exportedAt.slice(0, 10)}.{" "}
            <a href={`${base}${snap.meta.slug}.json`} download>
              Download the raw job records
            </a>
          </p>
        </div>
      </section>

      <Progress jobs={jobs} targets={targets} />

      <div className="card" style={{ margin: "16px 0" }}>
        <div className="card-head">
          <h2>Evidence</h2>
          <span className="faint small">
            Route to device only if n ≥ {settings.minN}, no integrity failures, Wilson 95% lower
            bound ≥ τ = {settings.tau}, p95 ≤ {settings.latencyBudgetMs / 1000}s
          </span>
        </div>
        <EvidenceTable evidence={evidence} settings={settings} />
      </div>

      <GatesPanel verdicts={verdicts} />

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="card-head">
          <h2>Prompts</h2>
          <span className="faint small">
            {parentId} is the human prompt; the others were proposed by the repair model from train
            failures only.
          </span>
        </div>
        <div className="stack">
          {shown.map((v) => (
            <details key={v.id} open={shown.length <= 2}>
              <summary>
                <span className="mono">{v.id}</span>{" "}
                <span className="faint small">
                  {v.id === parentId
                    ? "human"
                    : `repair${v.targetModelId ? ` · for ${v.targetModelId}` : ""}`}
                </span>
              </summary>
              {v.rationale && <p className="small muted">{v.rationale}</p>}
              <pre className="codebox">
                {v.systemInstruction}
                {"\n\n"}
                {v.promptTemplate}
              </pre>
            </details>
          ))}
        </div>
      </div>

      <MatrixTable
        jobs={jobs}
        cases={cases}
        targets={targets}
        variantIds={run.variantIds}
        onOpen={setOpen}
      />
      {open && (
        <CellDrawer
          cell={open}
          testCase={byId.get(open.caseId)}
          jobs={jobs}
          onClose={() => setOpen(undefined)}
        />
      )}
    </>
  );
}
