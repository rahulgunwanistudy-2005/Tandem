import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import type { ModelId } from "@tandem/core";
import { pkgDir } from "./firebase.js";

const sh = (cmd: string, args: string[]) => execFileSync(cmd, args, { encoding: "utf8" }).trim();
export const osVersion = sh("sw_vers", ["-productVersion"]);
export const chip = sh("sysctl", ["-n", "machdep.cpu.brand_string"]);
const [major = "0", minor = "0"] = osVersion.split(".");
/** The system model ships with the OS, so the OS release names the model. `ios:` = Apple platforms. */
export const modelId = `ios:afm-${major}.${minor}` as ModelId;
export const label = `Apple Foundation Models · macOS ${osVersion} · ${chip}`;
export const helperPath = process.env.TANDEM_AFM ?? resolve(pkgDir, "swift/.build/release/tandem-afm");
