import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  classifyWebError,
  runDeterministicChecks,
  type Case,
  type Feature,
  type OutputSchema,
} from "@tandem/core";
import {
  AppleFMBackend,
  ON_DEVICE_MODEL,
  constraintFor,
  toAvailability,
  toResponse,
} from "../src/backend.js";

describe("toResponse", () => {
  it("labels an answer ON_DEVICE only when the helper names the on-device system model", () => {
    expect(toResponse({ id: "1", ok: true, text: "{}", model: ON_DEVICE_MODEL })).toEqual({
      text: "{}",
      backend: "ON_DEVICE",
    });
    expect(
      toResponse({ id: "1", ok: true, text: "{}", model: "private-cloud-compute" }).backend,
    ).toBe("UNKNOWN");
    expect(toResponse({ id: "1", ok: true, text: "{}" }).backend).toBe("UNKNOWN");
  });

  it("keeps the shared error taxonomy and maps anything else to UNKNOWN", () => {
    const err = (code: string) => {
      try {
        toResponse({ id: "1", ok: false, code, message: "m" });
      } catch (e) {
        return classifyWebError(e);
      }
    };
    expect(err("GUARDRAIL")).toBe("GUARDRAIL");
    expect(err("INPUT_TOO_LONG")).toBe("INPUT_TOO_LONG");
    expect(err("something-new")).toBe("UNKNOWN");
  });

  it("rejects a success with no text", () => {
    expect(() => toResponse({ id: "1", ok: true, model: ON_DEVICE_MODEL })).toThrow();
  });
});

describe("constraints and availability", () => {
  const schema: OutputSchema = {
    type: "object",
    properties: { a: { type: "string", enum: ["x"] } },
    required: ["a"],
  };
  it("gives the device the same constraint shapes as Chrome's responseConstraint", () => {
    expect(constraintFor("text", undefined)).toBeUndefined();
    expect(constraintFor("enum", { type: "string", enum: ["a", "b"] })).toEqual({
      type: "string",
      enum: ["a", "b"],
    });
    expect(constraintFor("json", schema)).toBe(schema);
  });
  it("only `available` is available", () => {
    expect(toAvailability("available")).toBe("available");
    expect(toAvailability("downloading")).toBe("downloading");
    expect(toAvailability("unavailable:apple-intelligence-off")).toBe("unavailable");
    expect(toAvailability(undefined)).toBe("unavailable");
  });
});

/** A stand-in helper speaking the JSON-lines protocol, so the process plumbing is tested in CI. */
function fakeHelper(model: string): string {
  const dir = mkdtempSync(join(tmpdir(), "tandem-afm-"));
  const p = join(dir, "fake-afm.mjs");
  writeFileSync(
    p,
    `#!/usr/bin/env node
import { createInterface } from "node:readline";
createInterface({ input: process.stdin }).on("line", (l) => {
  const r = JSON.parse(l);
  const out = r.op === "availability"
    ? { id: r.id, ok: true, availability: "available" }
    : { id: r.id, ok: true, text: JSON.stringify({ intent: "billing", seen: r.prompt }), model: ${JSON.stringify(model)} };
  process.stdout.write(JSON.stringify(out) + "\\n");
});
`,
  );
  chmodSync(p, 0o755);
  return p;
}

describe("AppleFMBackend over the helper protocol", () => {
  const feature = {
    id: "f",
    outputKind: "json",
    outputSchema: {
      type: "object",
      properties: { intent: { type: "string" } },
      required: ["intent"],
    },
  } as unknown as Feature;
  const testCase = { id: "c", input: { text: "x" }, asserts: [] } as unknown as Case;

  it("runs requests in order and reports the device answer", async () => {
    const b = new AppleFMBackend(fakeHelper(ON_DEVICE_MODEL));
    try {
      expect(await b.availability()).toBe("available");
      const req = {
        target: "device",
        systemInstruction: "s",
        outputKind: "json",
        cloudModel: "m",
      } as const;
      const [r1, r2] = await Promise.all([
        b.generate({ ...req, prompt: "one" }),
        b.generate({ ...req, prompt: "two" }),
      ]);
      expect(JSON.parse(r1.text).seen).toBe("one");
      expect(JSON.parse(r2.text).seen).toBe("two");
      expect(r1.backend).toBe("ON_DEVICE");
    } finally {
      b.dispose();
    }
  });

  it("an answer not from the on-device model fails the integrity check on a device job", async () => {
    const b = new AppleFMBackend(fakeHelper("private-cloud-compute"));
    try {
      const r = await b.generate({
        target: "device",
        systemInstruction: "",
        prompt: "p",
        outputKind: "json",
        cloudModel: "m",
      });
      const det = runDeterministicChecks(feature, testCase, "ios:afm-27.2", {
        modelId: "ios:afm-27.2",
        inputChars: 1,
        outputText: r.text,
        backend: r.backend,
        latencyMs: 1,
      });
      expect(det.integrityFailure).toBe(true);
      expect(det.pass).toBe(false);
    } finally {
      b.dispose();
    }
  });

  it("refuses cloud jobs: this backend has no cloud path", async () => {
    const b = new AppleFMBackend(fakeHelper(ON_DEVICE_MODEL));
    await expect(
      b.generate({
        target: "cloud",
        systemInstruction: "",
        prompt: "p",
        outputKind: "text",
        cloudModel: "m",
      }),
    ).rejects.toThrow();
    b.dispose();
  });
});
