import { useState } from "react";
import { variantHash, type Case, type Feature, type OutputSchema, type Variant } from "@tandem/core";
import type { PublishedPolicy, Run } from "../data/repo.js";
import { cloudAvailable } from "../firebase.js";
import { go, href, timeAgo, useLive, useRepo } from "./hooks.js";
import { referenceModel } from "./models.js";
import { useRunner } from "./runner.js";

/** Features the live Counter sample apps read from Remote Config; their routing has one owner. */
const DEMO_FEATURES = new Set(["triage", "reply"]);

export function Overview({ pid, name, features }: { pid: string; name: string; features: Feature[] | undefined }) {
  const runner = useRunner();
  const [adding, setAdding] = useState(false);
  const isDemo = (features ?? []).some((f) => DEMO_FEATURES.has(f.id));
  const empty = features !== undefined && features.length === 0;

  return (
    <div className="page">
      <header className="ov-head">
        <div>
          <h1>{name}</h1>
          <div className="ov-meta">
            <span className="chip mono">{pid}</span>
            <span>
              {features?.length ?? "…"} feature{features?.length === 1 ? "" : "s"}
            </span>
          </div>
          <p className="ov-about">
            {isDemo
              ? "Counter is the sample app: the support inbox of a small homeware shop. Triage classifies each message; Reply draft writes a first answer. Test them on the on-device models, then publish the routing the evidence supports."
              : "Each feature is one prompt in your app, with its test cases. Tandem runs it on the on-device models and a cloud reference, and publishes the routing the evidence supports."}
          </p>
        </div>
        <div className="row">
          <a className="btn" href={href("p", pid, "devices")}>
            Devices & runner
          </a>
          <button className="btn primary" onClick={() => setAdding(true)}>
            New feature
          </button>
        </div>
      </header>

      {(adding || empty) && <NewFeature pid={pid} taken={(features ?? []).map((f) => f.id)} onClose={features?.length ? () => setAdding(false) : undefined} />}

      <div className="ov-grid">
        <section className="card ov-card">
          <div className="card-head">
            <h2>Features</h2>
            <span className="faint small">Open one to run it, read the evidence and publish</span>
          </div>
          {features && features.length > 0 ? (
            <table>
              <thead>
                <tr>
                  <th>Feature</th>
                  <th className="num">Cases</th>
                  <th>Latest run</th>
                  <th>Live routing</th>
                </tr>
              </thead>
              <tbody>
                {features.map((f) => (
                  <FeatureRow key={f.id} pid={pid} feature={f} />
                ))}
              </tbody>
            </table>
          ) : (
            <div className="ov-empty">{features ? "No features yet. Create one above to start." : "Loading…"}</div>
          )}
        </section>

        <aside className="ov-side">
          <div className="card">
            <h3>Runners in this tab</h3>
            <div className="ov-status">
              <div>
                <span>
                  <span className={`dot ${runner.deviceOn ? "device live" : ""}`} /> Device
                </span>
                <span className="mono small">{runner.isChrome ? `${runner.modelId} · ${runner.availability}` : "no on-device model"}</span>
              </div>
              <div>
                <span>
                  <span className={`dot ${runner.cloudOn ? "cloud live" : ""}`} /> Cloud reference
                </span>
                <span className="mono small">{cloudAvailable ? `cloud:${referenceModel()}` : "local mode"}</span>
              </div>
              <div>
                <span>Jobs done</span>
                <span className="mono small">
                  {runner.done.device} device · {runner.done.cloud} cloud · {runner.done.judge} judged
                </span>
              </div>
            </div>
            <p className="small faint" style={{ margin: "12px 0 0" }}>
              Runners start by themselves when you start a run, and work only on runs.
            </p>
          </div>
          <Checklist pid={pid} features={features} />
        </aside>
      </div>
    </div>
  );
}

function FeatureRow({ pid, feature }: { pid: string; feature: Feature }) {
  const repo = useRepo();
  const cases = useLive<Case[]>((cb) => repo.watchCases(pid, feature.id, cb), [pid, feature.id]);
  const runs = useLive<Run[]>((cb) => repo.watchRuns(pid, feature.id, cb), [pid, feature.id]);
  const policies = useLive<PublishedPolicy[]>((cb) => repo.watchPolicies(pid, feature.id, cb), [pid, feature.id]);
  const last = runs?.[0];
  const live = policies?.[0];
  const onDevice = live ? Object.entries(live.policy.rules).filter(([, r]) => r.mode !== "ONLY_IN_CLOUD") : [];
  return (
    <tr onClick={() => go("p", pid, "f", feature.id)}>
      <td className="ov-feat">
        <b>{feature.name}</b>
        <span>{feature.description}</span>
      </td>
      <td className="num">{cases?.length ?? "…"}</td>
      <td>
        {last ? (
          <span className="small">
            {last.status === "running" ? <><span className="dot live" /> running</> : last.status} · {timeAgo(last.createdAt?.toMillis())}
          </span>
        ) : (
          <span className="faint small">No runs</span>
        )}
      </td>
      <td>
        {!live ? (
          <span className="faint small">Not published</span>
        ) : (
          <div className="row">
            <span className="small faint">v{live.version}</span>
            {onDevice.length ? (
              onDevice.map(([m]) => (
                <span key={m} className="chip device mono">
                  {m}
                </span>
              ))
            ) : (
              <span className="chip cloud">cloud only</span>
            )}
          </div>
        )}
      </td>
    </tr>
  );
}

/** What a new project still has to do, ticked off from live data. */
function Checklist({ pid, features }: { pid: string; features: Feature[] | undefined }) {
  const repo = useRepo();
  const first = features?.find((f) => f.id === "triage") ?? features?.[0];
  const fid = first?.id ?? "";
  const cases = useLive<Case[]>((cb) => (fid ? repo.watchCases(pid, fid, cb) : () => undefined), [pid, fid]);
  const runs = useLive<Run[]>((cb) => (fid ? repo.watchRuns(pid, fid, cb) : () => undefined), [pid, fid]);
  const policies = useLive<PublishedPolicy[]>((cb) => (fid ? repo.watchPolicies(pid, fid, cb) : () => undefined), [pid, fid]);
  const n = cases?.length ?? 0;
  const finished = runs?.find((r) => r.status === "complete");
  const steps = [
    { done: !!first, text: <>Add a feature: the prompt your app sends, and the shape of its answer.</> },
    { done: n >= 30, text: <>Add test cases with checks. Routing to a device needs at least 30 ({n} so far).</> },
    {
      done: !!runs?.length,
      text: (
        <>
          {first ? <a href={href("p", pid, "f", fid)}><b>Start a run</b></a> : <b>Start a run</b>} on this browser's model and the cloud reference.
        </>
      ),
    },
    {
      done: !!finished,
      text: (
        <>
          {finished ? <a href={href("p", pid, "f", fid, "r", finished.id)}><b>Read the evidence</b></a> : <b>Read the evidence</b>}: pass rate per model and the Wilson lower bound against τ.
        </>
      ),
    },
    { done: !!policies?.length, text: <><b>Publish</b> the routing to Remote Config. Your app picks it up with no release.</> },
  ];
  return (
    <div className="card">
      <h3>Getting started{first ? ` · ${first.name}` : ""}</h3>
      <ol className="ov-check">
        {steps.map((s, i) => (
          <li key={i} className={s.done ? "done" : ""}>
            <i>{s.done ? "✓" : i + 1}</i>
            <span>{s.text}</span>
          </li>
        ))}
      </ol>
      {first && DEMO_FEATURES.has(first.id) && (
        <p className="small faint" style={{ margin: "14px 0 0" }}>
          Triage and Reply draft are the live Counter app's Remote Config keys, owned by the project that published
          them, so a publish from this copy is refused with the owner's name. Your own features publish freely.
        </p>
      )}
    </div>
  );
}

const SCHEMA_EXAMPLE = JSON.stringify(
  { type: "object", properties: { sentiment: { type: "string", enum: ["positive", "neutral", "negative"] } }, required: ["sentiment"] },
  null,
  2,
);

function NewFeature({ pid, taken, onClose }: { pid: string; taken: string[]; onClose: (() => void) | undefined }) {
  const repo = useRepo();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [system, setSystem] = useState("You classify customer reviews. Answer with JSON only.");
  const [template, setTemplate] = useState("What is the sentiment of this review?\n\nReview:\n{{input}}");
  const [schema, setSchema] = useState(SCHEMA_EXAMPLE);
  const [budget, setBudget] = useState(4);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string>();

  const id = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40);
  const create = async () => {
    setErr(undefined);
    try {
      if (!id) throw new Error("Give the feature a name.");
      if (taken.includes(id)) throw new Error(`A feature with the id ${id} already exists.`);
      if (!template.includes("{{input}}")) throw new Error("The prompt template must contain {{input}}, where each test case's text goes.");
      let outputSchema: OutputSchema;
      try {
        outputSchema = JSON.parse(schema) as OutputSchema;
      } catch {
        throw new Error("The output schema is not valid JSON.");
      }
      setBusy(true);
      const feature: Feature = {
        id,
        name: name.trim(),
        ...(description.trim() ? { description: description.trim() } : {}),
        outputKind: "json",
        outputSchema,
        genConfig: { temperature: 0.2, maxOutputTokens: 256 },
        latencyBudgetMs: Math.round(budget * 1000),
        cloudModel: referenceModel(),
        defaultVariantId: "v1",
      };
      const v1: Variant = { id: "v1", featureId: id, systemInstruction: system, promptTemplate: template, sha256: await variantHash(system, template), origin: "human" };
      await repo.seed(pid, [{ feature, variants: [v1], cases: [] }]);
      go("p", pid, "f", id, "cases");
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  return (
    <section className="card" style={{ marginBottom: 20 }}>
      <div className="card-head">
        <h2>New feature</h2>
        {onClose && (
          <button className="btn ghost sm" onClick={onClose}>
            Cancel
          </button>
        )}
      </div>
      <p className="small muted" style={{ marginTop: 0 }}>
        A feature is one prompt your app sends. Next you add test cases with checks; then run, read the evidence and
        publish. It is saved as <span className="mono">tandem_policy_{id || "…"}</span> in Remote Config.
      </p>
      <div className="nf-grid">
        <label className="field">
          Name
          <input type="text" value={name} placeholder="Review sentiment" onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="field">
          Latency budget (seconds)
          <input type="number" min={1} max={30} value={budget} onChange={(e) => setBudget(Math.max(1, Math.min(30, Number(e.target.value) || 4)))} />
        </label>
        <label className="field wide">
          Description
          <input type="text" value={description} placeholder="What the feature does in your app" onChange={(e) => setDescription(e.target.value)} />
        </label>
        <label className="field">
          System instruction
          <textarea value={system} onChange={(e) => setSystem(e.target.value)} />
        </label>
        <label className="field">
          Prompt template ({"{{input}}"} is the message)
          <textarea value={template} onChange={(e) => setTemplate(e.target.value)} />
        </label>
        <label className="field wide">
          Output schema (JSON Schema the answer must match)
          <textarea value={schema} onChange={(e) => setSchema(e.target.value)} />
        </label>
      </div>
      <div className="row" style={{ marginTop: 16 }}>
        <button className="btn primary" disabled={busy} onClick={create}>
          Create feature
        </button>
        {err && <span className="small error-text">{err}</span>}
      </div>
    </section>
  );
}
