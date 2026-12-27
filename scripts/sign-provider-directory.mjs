import { readFile, writeFile, rename } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { sign } from "node:crypto";
import { execFileSync } from "node:child_process";
import { normalizeProviders, compareVersions } from "../src/ipc/arabicProviders.js";
import { signedBytes, validateScope, verifyDirectory } from "../src/ipc/providerSignature.js";

const path = "src/ipc/arabicProviders.json";
const file = JSON.parse(await readFile(path, "utf8"));
const baseline = JSON.parse(execFileSync("git", ["show", `android/main:${path}`], { encoding: "utf8" }));
if (!normalizeProviders(file) || !validateScope(file, baseline) || compareVersions(file.version, baseline.version) !== 1) {
  throw new Error("Expected a new revision with only reviewed seed order or disable changes");
}
file.updatedAt = new Date().toISOString();
file.expiresAt = new Date(Date.now() + 365 * 86400000).toISOString();
const key = await readFile(join(homedir(), ".config/streambert-signing/provider-directory-1.pem"));
file.signature = sign("sha256", signedBytes(file), { key, dsaEncoding: "ieee-p1363" }).toString("base64");
if (!await verifyDirectory(file, Date.now())) throw new Error("Directory signature verification failed");
await writeFile(path + ".tmp", JSON.stringify(file, null, 2) + "\n", { flag: "wx" });
await rename(path + ".tmp", path);
