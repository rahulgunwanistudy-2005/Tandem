import type React from "react";
import { href } from "./hooks.js";
import { APPLE, BLIND, MATRIX_EXCERPT, NANO, TAU } from "./landingFacts.js";

const REPO = "https://github.com/rahulgunwanistudy-2005/Tandem";
const base = import.meta.env.BASE_URL;
const pct = (x: number) => `${Math.round(x * 100)}%`;
/** In-page links: the console routes on the hash, so scroll instead of changing it. */
const jump = (id: string) => (e: React.MouseEvent) => {
  e.preventDefault();
  document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
};

function Mark() {
  return (
    <span className="brand-mark" aria-hidden>
      <i />
      <i />
    </span>
  );
}

/** Four samples of one case on one target: filled = pass (device or cloud colour), hollow = fail. */
function Samples({ bits, kind }: { bits: string; kind: "device" | "cloud" }) {
  return (
    <span
      className="samples"
      aria-label={`${[...bits].filter((b) => b === "1").length} of 4 passed`}
    >
      {[...bits].map((b, i) => (
        <i key={i} className={`s ${b === "1" ? `pass ${kind}` : "fail"}`} />
      ))}
    </span>
  );
}

/**
 * Public front door (signed out at `#/`, always at `#/home`). Light, after the Metafi layout:
 * grid hero, the real console in a browser frame, then a bento of how it works. Every number is
 * from landingFacts.ts, which test/landing.test.ts recomputes from the published runs.
 */
export function Landing() {
  return (
    <div className="lp">
      <header className="lp-nav">
        <a className="brand" href={href("home")}>
          <Mark /> Tandem
        </a>
        <nav className="lp-links">
          <a href="#how" onClick={jump("how")}>
            How it works
          </a>
          <a href="#results" onClick={jump("results")}>
            Results
          </a>
          <a href={REPO} target="_blank" rel="noreferrer">
            GitHub
          </a>
        </nav>
        <div className="lp-actions">
          <a className="lp-btn ghost" href={href("signin")}>
            Sign in
          </a>
          <a className="lp-btn dark" href={href("results")}>
            See the results
          </a>
        </div>
      </header>

      <section className="lp-hero">
        <div className="lp-grid" aria-hidden />
        <span className="lp-pill">
          <Mark /> Firebase AI Logic · hybrid inference
        </span>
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
          <a className="lp-btn dark lg" href={href("results")}>
            See the results
          </a>
          <a className="lp-btn outline lg" href={href("signin")}>
            Open the console
          </a>
        </div>
        <p className="lp-note">No sign-in needed for the results.</p>

        <div className="lp-shot">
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
              alt={`Tandem console, run u3om3R2q: Apple Foundation Models with the repaired prompt v4 passes ${APPLE.v4.passes}/${APPLE.v4.n} and is routed to the device.`}
            />
          </div>
          <div className="lp-proof">
            <span className="lp-proof-k">
              <span className="dot device" /> Apple Foundation Models · triage
            </span>
            <b>
              {APPLE.v4.passes}
              <small>/{APPLE.v4.n}</small>
            </b>
            <span>
              Wilson LB {APPLE.v4.lb} ≥ τ {TAU} → <em className="t-device">on device</em>
            </span>
          </div>
          <div className="lp-term" aria-label="Counter for Mac terminal output">
            <div>
              <b>triage policy v3 applied — no release</b>
            </div>
            <div>
              policy triage v3 → <span className="t-device">on device</span>{" "}
              <span className="t-dim">(PREFER_ON_DEVICE, PASSED)</span>
            </div>
            <div>
              <span className="t-device">● on device</span>{" "}
              <span className="t-dim">· v4 · 1484 ms</span>
            </div>
          </div>
        </div>
      </section>

      <section className="lp-strip">
        <p>Built on Firebase, tested on two on-device models on one Apple M1</p>
        <ul>
          <li>Firebase AI Logic</li>
          <li>Remote Config</li>
          <li>Cloud Functions</li>
          <li>App Check</li>
          <li>Gemini Nano in Chrome</li>
          <li>Apple Foundation Models</li>
        </ul>
      </section>

      <section className="lp-section" id="how">
        <span className="lp-label">How it works</span>
        <h2>
          Test on the device. Let the cloud judge.
          <br /> Publish what the evidence supports.
        </h2>
        <p className="lp-sub">
          Hybrid inference gives your app a fallback. It doesn't tell you whether the on-device
          model is good enough for your prompt. Tandem answers that with a test, per model.
        </p>

        <div className="lp-bento">
          <article className="lp-card wide">
            <h3>Run every case on the real models</h3>
            <p>
              Each case runs several times on the device and on a cloud reference, through the same
              deterministic checks. These are real rows from the Apple run.
            </p>
            <div className="lp-mini">
              <div className="lp-mtx head">
                <span>case</span>
                <span>Apple · v1</span>
                <span>Apple · v4</span>
                <span>cloud · v4</span>
              </div>
              {MATRIX_EXCERPT.map((r) => (
                <div className="lp-mtx" key={r.caseId}>
                  <span className="lp-case">{r.text}</span>
                  <Samples bits={r.v1} kind="device" />
                  <Samples bits={r.v4} kind="device" />
                  <Samples bits={r.cloud} kind="cloud" />
                </div>
              ))}
            </div>
          </article>

          <article className="lp-card ink">
            <h3>Route on the lower bound, not the average</h3>
            <p>A prompt earns the device only when the Wilson 95% lower bound clears τ.</p>
            <div className="lp-bars lp-mini">
              {[
                { k: "v1 · human", lb: APPLE.v1.lb, ok: APPLE.v1.lb >= TAU },
                { k: "v4 · repaired", lb: APPLE.v4.lb, ok: APPLE.v4.lb >= TAU },
              ].map((b) => (
                <div key={b.k} className="lp-bar">
                  <span>{b.k}</span>
                  <div className="lp-track">
                    <i className={b.ok ? "device" : ""} style={{ width: pct(b.lb) }} />
                    <em style={{ left: pct(TAU) }} />
                  </div>
                  <b>{b.lb.toFixed(3)}</b>
                </div>
              ))}
              <div className="lp-bar lp-tau-row" aria-hidden>
                <span />
                <div className="lp-track bare">
                  <span className="lp-tau" style={{ left: pct(TAU) }}>
                    τ {TAU}
                  </span>
                </div>
                <b />
              </div>
              <p className="lp-foot">
                Apple · {APPLE.v1.passes} vs {APPLE.v4.passes} of {APPLE.v4.n} passes
              </p>
            </div>
          </article>

          <article className="lp-card">
            <h3>An answer from the cloud is never a device pass</h3>
            <p>
              Every device job checks the answer&apos;s <code>inferenceSource</code>.
            </p>
            <div className="lp-mini lp-rows">
              <div>
                <span className="dot device" /> <code>ON_DEVICE</code>
                <span className="lp-tag">counted</span>
              </div>
              <div>
                <span className="dot cloud" /> <code>IN_CLOUD</code>
                <span className="lp-tag strong">INTEGRITY_CLOUD_ANSWER</span>
              </div>
              <p className="lp-foot">0 integrity failures in every published run.</p>
            </div>
          </article>

          <article className="lp-card">
            <h3>Failure-aware repair, behind gates</h3>
            <p>
              A blind cloud rewrite scored {BLIND.cloudV2}/{BLIND.n} on the cloud and dropped Apple
              from {BLIND.appleV1} to {BLIND.appleV2}. Tandem's repair has to pass three gates.
            </p>
            <div className="lp-mini lp-rows">
              <div>
                <span className="lp-gate">✓</span> Train LB ≥ τ
              </div>
              <div>
                <span className="lp-gate">✓</span> Holdout, no overfit
              </div>
              <div>
                <span className="lp-gate">✓</span> No regression on the cloud
              </div>
              <p className="lp-foot">
                v4 accepted for Apple · {APPLE.v1.passes} → {APPLE.v4.passes} of {APPLE.v4.n}
              </p>
            </div>
          </article>

          <article className="lp-card">
            <h3>Publish through Remote Config, no release</h3>
            <p>
              A Cloud Function writes the per-model policy; the app picks it up live and keeps the
              cloud as its verified fallback.
            </p>
            <div className="lp-mini lp-code">
              <div>
                <b>triage policy v3 applied — no release</b>
              </div>
              <div>
                <span className="t-device">● on device</span> · v4 · 1415 ms
              </div>
              <div>
                <span className="t-device">● on device</span> · v4 · 1208 ms
              </div>
            </div>
          </article>

          <article className="lp-card full">
            <div>
              <h3>Content-free telemetry, auto-rollback</h3>
              <p>
                Apps report how each call went, never what was said. If a device route starts
                failing in the field, the same statistic demotes it and logs an incident.
              </p>
            </div>
            <div className="lp-mini lp-code">
              <div>{'{ "featureId": "triage", "backend": "ON_DEVICE",'}</div>
              <div>{'  "latencyMs": 1484, "validation": "pass",'}</div>
              <div>{'  "escalated": false }'}</div>
            </div>
          </article>
        </div>
      </section>

      <section className="lp-section" id="results">
        <span className="lp-label">Results</span>
        <h2>Three real runs, all public</h2>
        <p className="lp-sub">
          Every number is recomputed in your browser from the raw job records, with the same code
          that gates a publish.
        </p>
        <div className="lp-results">
          <a className="lp-card lp-result" href={href("results", APPLE.slug)}>
            <span className="chip device">routed to device</span>
            <h3>Apple Foundation Models earns triage</h3>
            <b className="lp-big">
              {APPLE.v4.passes}/{APPLE.v4.n}
            </b>
            <p>
              Repaired prompt v4, Wilson LB {APPLE.v4.lb}. The human prompt had {APPLE.v1.passes}.
            </p>
            <span className="lp-more">Open the run →</span>
          </a>
          <a className="lp-card lp-result" href={href("results", BLIND.slug)}>
            <span className="chip">rejected</span>
            <h3>A blind cloud rewrite makes the device worse</h3>
            <b className="lp-big">
              {BLIND.appleV1} → {BLIND.appleV2}
            </b>
            <p>
              Better on the cloud ({BLIND.cloudV2}/{BLIND.n}), worse on Apple. The train gate
              rejects it.
            </p>
            <span className="lp-more">Open the run →</span>
          </a>
          <a className="lp-card lp-result" href={href("results", NANO.slug)}>
            <span className="chip cloud">stays in the cloud</span>
            <h3>Gemini Nano is close, not there</h3>
            <b className="lp-big">
              {NANO.v4.passes}/{NANO.v4.n}
            </b>
            <p>
              Up from {NANO.v1.passes}, but a quarter of cases flip between samples: LB {NANO.v4.lb}{" "}
              &lt; τ.
            </p>
            <span className="lp-more">Open the run →</span>
          </a>
        </div>
      </section>

      <section className="lp-final">
        <h2>Every number here comes from a real run.</h2>
        <p>Check them yourself, or read the code. Open source, Apache-2.0.</p>
        <div className="lp-cta">
          <a className="lp-btn light lg" href={href("results")}>
            See the results
          </a>
          <a className="lp-btn outline-light lg" href={REPO} target="_blank" rel="noreferrer">
            Read the code
          </a>
        </div>
      </section>

      <footer className="lp-foot-bar">
        <span className="brand">
          <Mark /> Tandem
        </span>
        <span>#BuildHybridAI 2026 · Firebase AI Logic hybrid inference</span>
      </footer>
    </div>
  );
}
