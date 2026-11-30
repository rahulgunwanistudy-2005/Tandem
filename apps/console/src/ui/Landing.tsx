import type React from "react";
import { href } from "./hooks.js";
import { APPLE, BLIND, MATRIX_EXCERPT, NANO, TAU } from "./landingFacts.js";

export const REPO = "https://github.com/rahulgunwanistudy-2005/Tandem";
const base = import.meta.env.BASE_URL;
const pct = (x: number) => `${Math.round(x * 100)}%`;

/** In-page links: the console routes on the hash, so scroll instead of changing it. */
const jump = (id: string) => (e: React.MouseEvent) => {
  const el = document.getElementById(id);
  if (!el) return; // not on the landing page: follow the link to #/home
  e.preventDefault();
  el.scrollIntoView({ behavior: "smooth", block: "start" });
};

export function Mark() {
  return (
    <span className="brand-mark" aria-hidden>
      <i />
      <i />
    </span>
  );
}

/** Top bar shared by the public pages (landing and results). */
export function SiteNav({ current }: { current: "home" | "results" }) {
  return (
    <header className="site-nav">
      <a className="site-brand" href={href("home")}>
        <Mark /> Tandem
      </a>
      <nav className="site-links" aria-label="Site">
        <a href={current === "home" ? "#how" : href("home")} onClick={jump("how")}>
          How it works
        </a>
        <a href={href("results")} aria-current={current === "results" ? "page" : undefined}>
          Results
        </a>
        <a href={REPO} target="_blank" rel="noreferrer">
          GitHub
        </a>
      </nav>
      <div className="site-actions">
        <a className="site-btn quiet" href={href("signin")}>
          Sign in
        </a>
        {current === "home" ? (
          <a className="site-btn ink" href={href("results")}>
            See the results
          </a>
        ) : (
          <a className="site-btn ink" href={href("signin")}>
            Open the console
          </a>
        )}
      </div>
    </header>
  );
}

/** Four samples of one case on one target: filled = pass (device or cloud colour), hollow = fail. */
function Samples({ bits, kind }: { bits: string; kind: "device" | "cloud" }) {
  const passed = [...bits].filter((b) => b === "1").length;
  return (
    <span className="lp-samples" aria-label={`${passed} of 4 passed`}>
      {[...bits].map((b, i) => (
        <i key={i} className={b === "1" ? kind : "fail"} />
      ))}
    </span>
  );
}

function Step({
  n,
  title,
  children,
  artifact,
}: {
  n: number;
  title: string;
  children: React.ReactNode;
  artifact: React.ReactNode;
}) {
  return (
    <li className="lp-step">
      <div className="lp-step-text">
        <span className="lp-step-n">{n}</span>
        <h3>{title}</h3>
        {children}
      </div>
      <div className="lp-step-art">{artifact}</div>
    </li>
  );
}

/**
 * Public front door (signed out at `#/`, always at `#/home`), after the Metafi layout: grid hero
 * with the real console framed, then the pipeline as numbered steps beside the real artifacts.
 * Every number is from landingFacts.ts, which test/landing.test.ts recomputes from the published runs.
 */
export function Landing() {
  return (
    <div className="site lp">
      <SiteNav current="home" />

      <section className="lp-hero">
        <div className="lp-grid" aria-hidden />
        <p className="lp-pill">
          <Mark /> For Firebase AI Logic hybrid inference
        </p>
        <h1>
          Ship on-device AI only
          <br /> where it has earned it
        </h1>
        <p className="lp-lede">
          Tandem runs your prompts on the real on-device models, has a cloud model judge and repair
          the failures, and publishes per-model routing to your app through Remote Config, with no
          app release.
        </p>
        <div className="lp-cta">
          <a className="site-btn ink lg" href={href("results")}>
            See the results
          </a>
          <a className="site-btn line lg" href={href("signin")}>
            Open the console
          </a>
        </div>

        <figure className="lp-shot">
          <div className="lp-frame">
            <div className="lp-chrome" aria-hidden>
              <i />
              <i />
              <i />
              <span>tandem-hybrid-ai-c67bd.web.app</span>
            </div>
            <img
              src={`${base}img/run-apple-accepted.webp`}
              width={1440}
              height={1020}
              alt={`Tandem console, run u3om3R2q: Apple Foundation Models with the repaired prompt v4 passes ${APPLE.v4.passes} of ${APPLE.v4.n} and is routed to the device.`}
            />
          </div>
          <figcaption className="lp-proof">
            <span className="lp-proof-k">
              <i className="lp-dot device" /> Apple Foundation Models, triage
            </span>
            <b>
              {APPLE.v4.passes}
              <small> of {APPLE.v4.n}</small>
            </b>
            <span>
              Lower bound {APPLE.v4.lb} clears τ {TAU}, so triage runs{" "}
              <em className="t-device">on device</em>.
            </span>
          </figcaption>
        </figure>
      </section>

      <p className="lp-setup">
        Tested on one Apple M1 with Gemini Nano in Chrome 158 and Apple Foundation Models on macOS
        27.2. The cloud reference is gemini-3.5-flash-lite through Firebase AI Logic.
      </p>

      <section className="lp-section" id="how">
        <header className="lp-head">
          <h2>How Tandem decides</h2>
          <p>
            Hybrid inference gives your app a fallback. It doesn&apos;t tell you whether the
            on-device model is good enough for your prompt. Tandem answers that with a test, per
            model, and every step below is shown with the real run.
          </p>
        </header>

        <ol className="lp-steps">
          <Step
            n={1}
            title="Run every case on the real models"
            artifact={
              <div className="lp-art lp-matrix">
                <div className="lp-mrow lp-mhead">
                  <span>Customer message</span>
                  <span>Apple, v1</span>
                  <span>Apple, v4</span>
                  <span>Cloud, v4</span>
                </div>
                {MATRIX_EXCERPT.map((r) => (
                  <div className="lp-mrow" key={r.caseId}>
                    <span className="lp-case">{r.text}</span>
                    <Samples bits={r.v1} kind="device" />
                    <Samples bits={r.v4} kind="device" />
                    <Samples bits={r.cloud} kind="cloud" />
                  </div>
                ))}
              </div>
            }
          >
            <p>
              Each of 40 hand-written cases runs four times on the device and on a cloud reference,
              through the same deterministic checks. These six rows are from the Apple run,
              including the one case the repair made worse.
            </p>
          </Step>

          <Step
            n={2}
            title="Count only answers the device gave"
            artifact={
              <div className="lp-art lp-source">
                <div>
                  <i className="lp-dot device" />
                  <code>ON_DEVICE</code>
                  <span>counted as a device result</span>
                </div>
                <div>
                  <i className="lp-dot cloud" />
                  <code>IN_CLOUD</code>
                  <span>
                    fails as <code>INTEGRITY_CLOUD_ANSWER</code>
                  </span>
                </div>
              </div>
            }
          >
            <p>
              Hybrid inference can quietly fall back to the cloud. Every device job checks where its
              answer came from, so a cloud answer can never pass as an on-device one. None of the
              published runs had one.
            </p>
          </Step>

          <Step
            n={3}
            title="Route on the lower bound, not the average"
            artifact={
              <div className="lp-art lp-bounds">
                {[
                  { k: "Human prompt v1", e: APPLE.v1 },
                  { k: "Repaired prompt v4", e: APPLE.v4 },
                ].map(({ k, e }) => (
                  <div key={k} className="lp-bound">
                    <div className="lp-bound-k">
                      <span>{k}</span>
                      <b>{e.lb.toFixed(3)}</b>
                    </div>
                    <div className="lp-track">
                      <i className={e.lb >= TAU ? "device" : ""} style={{ width: pct(e.lb) }} />
                      <em style={{ left: pct(TAU) }} />
                    </div>
                    <span className="lp-bound-n">
                      {e.passes} of {e.n} passes on Apple Foundation Models
                    </span>
                  </div>
                ))}
                <div className="lp-tau-row" aria-hidden>
                  <span style={{ left: pct(TAU) }}>τ {TAU}</span>
                </div>
              </div>
            }
          >
            <p>
              A prompt earns the device only when the Wilson 95% lower bound of its pass rate clears
              τ. A lucky average on a few samples is not enough.
            </p>
          </Step>

          <Step
            n={4}
            title="Repair the prompt, behind three gates"
            artifact={
              <div className="lp-art lp-gates">
                <div className="lp-gate-row">
                  <span>Train lower bound clears τ</span>
                  <b>passed</b>
                </div>
                <div className="lp-gate-row">
                  <span>Holdout cases, no overfitting</span>
                  <b>passed</b>
                </div>
                <div className="lp-gate-row">
                  <span>No regression on the cloud model</span>
                  <b>passed</b>
                </div>
                <p>
                  v4 accepted for Apple: {APPLE.v1.passes} to {APPLE.v4.passes} of {APPLE.v4.n}.
                </p>
              </div>
            }
          >
            <p>
              A blind cloud rewrite scored {BLIND.cloudV2} of {BLIND.n} on the cloud and took Apple
              from {BLIND.appleV1} down to {BLIND.appleV2}. Tandem&apos;s repair reads the per-field
              failures, protects what the device already gets right, and has to pass every gate.
            </p>
          </Step>

          <Step
            n={5}
            title="Publish through Remote Config, with no release"
            artifact={
              <pre className="lp-art lp-term">
                <b>triage policy v3 applied — no release</b>
                {"\n"}policy triage v3 → <span className="t-device">on device</span>{" "}
                <span className="t-dim">(PREFER_ON_DEVICE, PASSED)</span>
                {"\n\n"}
                <span className="t-device">●</span> on device <span className="t-dim">v4</span> 1415
                ms
                {"\n"}
                <span className="t-device">●</span> on device <span className="t-dim">v4</span> 1208
                ms
              </pre>
            }
          >
            <p>
              A Cloud Function writes the per-model policy. The app picks it up live and keeps the
              cloud as its verified fallback. This is Counter for Mac switching while it runs.
            </p>
          </Step>

          <Step
            n={6}
            title="Watch the field, roll back on the same statistic"
            artifact={
              <pre className="lp-art lp-term">
                {`{
  "featureId": "triage",
  "backend": "ON_DEVICE",
  "latencyMs": 1484,
  "validation": "pass",
  "escalated": false
}`}
              </pre>
            }
          >
            <p>
              Apps report how each call went, never what was said. If a device route starts failing
              in the field, the same lower bound demotes it and logs an incident.
            </p>
          </Step>
        </ol>
      </section>

      <section className="lp-section" id="results">
        <header className="lp-head">
          <h2>Three runs, all public</h2>
          <p>
            Every number is recomputed in your browser from the raw job records, with the same code
            that gates a publish. Open a run to see each answer and where it came from.
          </p>
        </header>
        <ul className="lp-runs">
          <li>
            <a href={href("results", APPLE.slug)}>
              <span className="lp-verdict device">Routed to device</span>
              <b className="lp-num">
                {APPLE.v4.passes}
                <small>/{APPLE.v4.n}</small>
              </b>
              <span className="lp-run-text">
                <strong>Apple Foundation Models earns triage.</strong> The repaired prompt v4
                reaches a lower bound of {APPLE.v4.lb}; the human prompt had {APPLE.v1.passes}.
              </span>
              <span className="lp-open">Open the run</span>
            </a>
          </li>
          <li>
            <a href={href("results", BLIND.slug)}>
              <span className="lp-verdict">Rejected</span>
              <b className="lp-num">
                {BLIND.appleV1}
                <small> to </small>
                {BLIND.appleV2}
              </b>
              <span className="lp-run-text">
                <strong>A blind cloud rewrite makes the device worse.</strong> Better on the cloud (
                {BLIND.cloudV2} of {BLIND.n}), worse on Apple, so the train gate rejects it.
              </span>
              <span className="lp-open">Open the run</span>
            </a>
          </li>
          <li>
            <a href={href("results", NANO.slug)}>
              <span className="lp-verdict cloud">Stays in the cloud</span>
              <b className="lp-num">
                {NANO.v4.passes}
                <small>/{NANO.v4.n}</small>
              </b>
              <span className="lp-run-text">
                <strong>Gemini Nano is close, not there.</strong> Up from {NANO.v1.passes}, but a
                quarter of cases flip between samples, so the lower bound stays at {NANO.v4.lb}.
              </span>
              <span className="lp-open">Open the run</span>
            </a>
          </li>
        </ul>
      </section>

      <section className="lp-close">
        <h2>Every number on this page comes from a real run.</h2>
        <div className="lp-cta">
          <a className="site-btn ink lg" href={href("results")}>
            Check the results
          </a>
          <a className="site-btn line lg" href={REPO} target="_blank" rel="noreferrer">
            Read the code
          </a>
        </div>
      </section>

      <footer className="site-foot">
        <span className="site-brand">
          <Mark /> Tandem
        </span>
        <span>Open source under Apache-2.0. Built for #BuildHybridAI 2026.</span>
      </footer>
    </div>
  );
}
