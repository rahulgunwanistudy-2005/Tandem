/**
 * Firebase for the Mac processes (runner and Counter): config from the console's untracked env
 * files, App Check through a registered debug token (development only), and an anonymous user kept
 * in a file so a process keeps its uid across restarts. Remote Config and Installations have no
 * Node SDK, so their two REST calls are made directly (shapes checked against @firebase/remote-config
 * 0.10.0 and @firebase/installations 0.6.24 source — see docs/PLATFORM_NOTES.md).
 */
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { initializeApp, type FirebaseApp } from "firebase/app";
import { CustomProvider, initializeAppCheck } from "firebase/app-check";
import { initializeAuth, signInAnonymously, type Auth, type Persistence, type User } from "firebase/auth";

const here = dirname(fileURLToPath(import.meta.url));
export const pkgDir = resolve(here, "..");
const envDir = process.env.TANDEM_ENV_DIR ?? resolve(pkgDir, "../console");
for (const f of [".env.local", ".env.development.local"]) {
  const p = join(envDir, f);
  if (existsSync(p)) process.loadEnvFile(p);
}

export const env = (k: string): string => {
  const v = process.env[k];
  if (!v) throw new Error(`${k} is not set (looked in ${envDir})`);
  return v;
};

export const stateDir = join(homedir(), ".tandem");
mkdirSync(stateDir, { recursive: true });

export const readJson = (p: string): Record<string, unknown> => {
  try {
    return JSON.parse(readFileSync(p, "utf8")) as Record<string, unknown>;
  } catch {
    return {};
  }
};

/** File-backed Auth persistence (one file per process role). */
function filePersistence(file: string): Persistence {
  class FilePersistence {
    static type = "LOCAL" as const;
    readonly type = "LOCAL" as const;
    async _isAvailable() {
      return true;
    }
    async _set(key: string, value: unknown) {
      writeFileSync(file, JSON.stringify({ ...readJson(file), [key]: value }), { mode: 0o600 });
    }
    async _get(key: string) {
      return readJson(file)[key] ?? null;
    }
    async _remove(key: string) {
      const all = readJson(file);
      delete all[key];
      writeFileSync(file, JSON.stringify(all), { mode: 0o600 });
    }
    _addListener() {}
    _removeListener() {}
  }
  return FilePersistence as unknown as Persistence;
}

export interface Connected {
  app: FirebaseApp;
  auth: Auth;
  user: User;
  projectId: string;
  apiKey: string;
  appId: string;
}

export async function connect(role: "runner" | "counter"): Promise<Connected> {
  const apiKey = env("VITE_FIREBASE_API_KEY");
  const projectId = env("VITE_FIREBASE_PROJECT_ID");
  const appId = env("VITE_FIREBASE_APP_ID");
  const app = initializeApp({ apiKey, projectId, appId, authDomain: `${projectId}.firebaseapp.com` });

  const debugToken = env("VITE_APPCHECK_DEBUG_TOKEN");
  initializeAppCheck(app, {
    isTokenAutoRefreshEnabled: true,
    provider: new CustomProvider({
      getToken: async () => {
        const res = await fetch(
          `https://firebaseappcheck.googleapis.com/v1/projects/${projectId}/apps/${appId}:exchangeDebugToken?key=${apiKey}`,
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ debugToken }),
          },
        );
        if (!res.ok) throw new Error(`App Check exchange failed: ${res.status} ${await res.text()}`);
        const j = (await res.json()) as { token: string; ttl: string };
        return { token: j.token, expireTimeMillis: Date.now() + parseFloat(j.ttl) * 1000 };
      },
    }),
  });

  const file = join(stateDir, role === "runner" ? "apple-runner-auth.json" : "apple-counter-auth.json");
  const auth = initializeAuth(app, { persistence: filePersistence(file) });
  await auth.authStateReady();
  const user = auth.currentUser ?? (await signInAnonymously(auth)).user;
  return { app, auth, user, projectId, apiKey, appId };
}

/** A Firebase Installations id + auth token (what Remote Config fetches are tied to). */
async function installation(c: Connected): Promise<{ fid: string; token: string }> {
  const file = join(stateDir, "apple-counter-installation.json");
  const saved = readJson(file) as { fid?: string; token?: string; expiresAt?: number };
  if (saved.fid && saved.token && (saved.expiresAt ?? 0) > Date.now() + 60_000)
    return { fid: saved.fid, token: saved.token };
  const bytes = randomBytes(17);
  bytes[0] = 0b01110000 + (bytes[0]! % 0b00010000); // FID header, as the SDK does
  const fid = saved.fid ?? bytes.toString("base64url").slice(0, 22);
  const res = await fetch(`https://firebaseinstallations.googleapis.com/v1/projects/${c.projectId}/installations`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": c.apiKey },
    body: JSON.stringify({ fid, authVersion: "FIS_v2", appId: c.appId, sdkVersion: "w:0.6.24" }),
  });
  if (!res.ok) throw new Error(`Installations: ${res.status} ${await res.text()}`);
  const j = (await res.json()) as { fid?: string; authToken: { token: string; expiresIn: string } };
  const out = { fid: j.fid ?? fid, token: j.authToken.token, expiresAt: Date.now() + parseFloat(j.authToken.expiresIn) * 1000 };
  writeFileSync(file, JSON.stringify(out), { mode: 0o600 });
  return out;
}

/** One Remote Config fetch: the parameter values this app would activate now. */
export async function fetchRemoteConfig(c: Connected): Promise<Record<string, string>> {
  const { fid, token } = await installation(c);
  const res = await fetch(
    `https://firebaseremoteconfig.googleapis.com/v1/projects/${c.projectId}/namespaces/firebase:fetch?key=${c.apiKey}`,
    {
      method: "POST",
      headers: { "content-type": "application/json", "If-None-Match": "*" },
      body: JSON.stringify({
        sdk_version: "0.10.0",
        app_instance_id: fid,
        app_instance_id_token: token,
        app_id: c.appId,
        language_code: "en-US",
      }),
    },
  );
  if (!res.ok) throw new Error(`Remote Config fetch: ${res.status} ${await res.text()}`);
  const j = (await res.json()) as { entries?: Record<string, string> };
  return j.entries ?? {};
}
