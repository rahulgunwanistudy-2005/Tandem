/**
 * Tandem Apple runner: leases a project's jobs whose target is this Mac's Apple Foundation Models
 * id, runs them on the on-device model through tandem-afm, grades them with the same
 * deterministic checks as every other runner (@tandem/core), and completes the lease.
 *
 *   node dist/main.mjs --pair ABC234   # once: code from the console's Devices page
 *   node dist/main.mjs                 # afterwards
 *
 * Firebase config comes from the console's untracked env files (apps/console/.env.local and the
 * App Check debug token in .env.development.local); nothing secret is stored in the repo.
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { getFirestore } from "firebase/firestore";
import { getFunctions, httpsCallable } from "firebase/functions";
import { Repo } from "../../console/src/data/repo.js";
import { FirestoreJobQueue } from "../../console/src/runner/firestoreQueue.js";
import { executeJob } from "../../console/src/runner/execute.js";
import { RunnerLoop } from "../../console/src/runner/loop.js";
import { AppleFMBackend } from "./backend.js";
import { helperPath, label, modelId, osVersion } from "./device.js";
import { connect, readJson, stateDir } from "./firebase.js";

const STATE = join(stateDir, "apple-runner.json");

async function main() {
  const { app, user } = await connect("runner");
  const db = getFirestore(app);
  const repo = new Repo(db);
  const backend = new AppleFMBackend(helperPath);

  const availability = await backend.availability();
  console.log(`runner ${user.uid}\nmodel  ${modelId} (${availability})\n       ${label}`);

  const pairAt = process.argv.indexOf("--pair");
  let pid = readJson(STATE).pid as string | undefined;
  if (pairAt > 0) {
    const code = process.argv[pairAt + 1];
    if (!code) throw new Error("--pair needs the code from the console's Devices page");
    const claim = httpsCallable<unknown, { pid: string }>(
      getFunctions(app, "us-central1"),
      "claimPairing",
    );
    const r = await claim({ code, device: { platform: "ios", modelId, label, osVersion } });
    pid = r.data.pid;
    writeFileSync(STATE, JSON.stringify({ pid }));
    console.log(`paired with project ${pid}`);
  }
  if (!pid)
    throw new Error("not paired: run with --pair <code> (console → Devices → Pair a device)");

  const register = (a: string) =>
    repo.registerDevice(pid, user.uid, {
      platform: "ios",
      modelId,
      osVersion,
      availability: a,
      label,
    });
  await register(availability);
  const seen = setInterval(
    () =>
      void backend
        .availability()
        .then(register)
        .catch(() => undefined),
    60_000,
  );

  const queue = new FirestoreJobQueue(db, pid, (e) => console.error(`queue: ${e.message}`));
  let done = 0;
  // Several lease loops share one helper. Job execution is serialized behind a lock, so a job's
  // measured latency is its own inference and never time spent waiting behind another job; only the
  // Firestore round trips (next, claim, complete) overlap with the running inference.
  let lock: Promise<unknown> = Promise.resolve();
  const serialExecute: typeof executeJob = (input) => {
    const run = lock.then(() => executeJob(input));
    lock = run.catch(() => undefined);
    return run;
  };
  const loops = Array.from(
    { length: Number(process.env.TANDEM_LOOPS ?? 3) },
    () =>
      new RunnerLoop({
        owner: user.uid,
        accept: (t) => t === modelId,
        execute: serialExecute,
        queue,
        catalog: repo.catalog(pid),
        backend,
        onEvent: (e) => {
          if (e.type === "done") {
            const r = e.execution.result;
            done++;
            console.log(
              `${String(done).padStart(4)}  ${e.execution.verdict.padEnd(14)} ${String(Math.round(r.latencyMs)).padStart(6)} ms  ${r.backend.padEnd(9)} ${e.job.job.caseId} · ${e.job.job.variantId}`,
            );
          } else if (e.type === "lost") console.log(`lease lost ${e.job.job.caseId}`);
          else if (e.type === "error")
            console.error(`error ${e.error instanceof Error ? e.error.message : String(e.error)}`);
        },
      }),
  );
  loops.forEach((l) => l.start());
  console.log(`waiting for ${modelId} jobs in project ${pid} … (Ctrl-C to stop)`);

  const stop = async () => {
    clearInterval(seen);
    await Promise.all(loops.map((l) => l.stop()));
    queue.dispose();
    backend.dispose();
    process.exit(0);
  };
  process.on("SIGINT", () => void stop());
  process.on("SIGTERM", () => void stop());
}

// A crash (e.g. a network blip during a token refresh) exits non-zero; run.sh restarts the runner and
// reapLeases requeues whatever it held.
process.on("uncaughtException", (e) => {
  console.error(`fatal: ${e.message}`);
  process.exit(1);
});
process.on("unhandledRejection", (e) => {
  console.error(`fatal: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
