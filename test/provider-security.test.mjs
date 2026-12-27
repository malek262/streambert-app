import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createDomainResolver } from "../src/ipc/arabicDomains.js";
import { createProviderRegistry } from "../src/ipc/arabicProviders.js";
import { trusted, fingerprint, probeProvider } from "../src/ipc/providerPolicy.js";
import { verifyDirectory, validateScope } from "../src/ipc/providerSignature.js";
import { publicStatus } from "../src/ipc/providerMonitor.js";

const directory = JSON.parse(await readFile(new URL("../src/ipc/arabicProviders.json", import.meta.url)));
const now = Date.parse(directory.updatedAt) + 1000;

test("public observations cannot inject labels or change trusted hosts", () => {
  const rows = [{ id: "wecima", state: "placeholder", url: "https://untrusted.test" },
    { id: "akwam", state: "untrusted value" }, { id: "fake", state: "matched" }];
  const report = { checkedAt: now, rows, version: directory.version };
  const issue = { id: 7304368853, user: { login: "malek262" }, body: `<!-- streambert-health:${JSON.stringify(report)} -->` };
  assert.deepEqual(publicStatus(issue, now).providers, { wecima: "placeholder" });
  assert.equal(publicStatus({ ...issue, id: 12 }, now), null);
  assert.equal(publicStatus({ ...issue, body: "invalid" }, now), null);
});

test("a signed directory is scoped and cannot be extended by a new revision", async () => {
  assert.ok(validateScope(directory));
  assert.ok(await verifyDirectory(directory, now));
  assert.equal(await verifyDirectory(directory, Date.parse(directory.expiresAt)), false);
  const tampered = structuredClone(directory);
  tampered.providers.akwam.seeds.reverse();
  assert.equal(validateScope(tampered), true);
  assert.equal(await verifyDirectory(tampered, now), false);
  tampered.providers.akwam.seeds[0] = "https://unexpected.test";
  assert.equal(validateScope(tampered), false);
  tampered.version = "2027-01-01.8";
  const registry = createProviderRegistry({ now: () => now,
    store: { get: () => JSON.stringify({ file: tampered, etag: '"old"' }) },
    request: async () => ({ status: 200, body: JSON.stringify(tampered) }),
  });
  await registry.ready;
  assert.equal(registry.status().source, "built-in");
  assert.equal((await registry.refresh({ force: true })).ok, false);
  assert.deepEqual(registry.seedsFor("akwam"), directory.providers.akwam.seeds);
});

test("verified updates survive restart and failed refresh without losing the last good list", async () => {
  let saved;
  const store = { get: () => saved, set: (_, value) => { saved = value; } };
  const builtIn = { ...directory, version: "2026-12-01.1" };
  const registry = createProviderRegistry({ store, builtIn, now: () => now,
    request: async () => ({ status: 200, body: JSON.stringify(directory) }) });
  assert.ok((await registry.refresh()).updated);
  const again = createProviderRegistry({ store, builtIn, now: () => now,
    request: async () => ({ status: 503 }) });
  await again.ready;
  assert.equal(again.version(), directory.version);
  assert.equal((await again.refresh({ force: true })).ok, false);
  assert.equal(again.version(), directory.version);
});

test("a matching copy cannot authorize an unrelated destination or intermediate redirect", async () => {
  const body = "FaselHD /wp-content/ ajax";
  const seed = "https://faselhd.pro";
  assert.ok(trusted("faselhd", "https://web12270x.faselhdx.life/"));
  for (const url of ["https://web12270x.faselhdx.life.example.org/", "http://faselhd.pro/", "https://user@faselhd.pro/", "https://faselhd.pro:88/", "https://akwam.ss/"]) {
    assert.equal(trusted("faselhd", url), false);
  }
  await assert.rejects(probeProvider(async (_, { guard }) => {
    guard("https://faselhd.club/");
    guard("https://unexpected.test/");
  }, "faselhd", seed), /review/);
  await assert.rejects(probeProvider(async () => ({ url: "https://faselhd.club/", status: 200, body }), "faselhd", seed), /review/);
  assert.equal(fingerprint("faselhd", { status: 200, body }), "matched");
  assert.equal(fingerprint("faselhd", { status: 200, body: "<title>Welcome to nginx!</title>" }), "placeholder");
  for (const status of [403, 429]) assert.equal(fingerprint("faselhd", { status, body }), "restricted");
});

test("reject an unapproved persisted origin and skip a parked seed before remembering a replacement", async () => {
  const seen = [];
  const resolver = createDomainResolver({ store: { get: () => "https://unexpected.test" },
    request: async url => {
      seen.push(url);
      return { status: 200, url, body: url.includes("digital") ? "<title>Welcome to nginx!</title>" : "WecimaPro wp-json /category/" };
    },
  });
  assert.equal(await resolver.resolveBase("wecima"), "https://wecima.energy");
  assert.deepEqual(seen, ["https://wecima.digital/", "https://wecima.energy/"]);
  resolver.remember("wecima", "https://unexpected.test");
  assert.equal(resolver.knownOrigin("wecima"), "https://wecima.energy");
});
