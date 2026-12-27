import test from "node:test";
import assert from "node:assert/strict";
import { targets, trialPhase, summarize, dashboard, readState, inspect } from "../scripts/provider-health.mjs";
import { BUILT_IN } from "../src/ipc/arabicProviders.js";

const start = "2026-12-27T00:00:00Z";
const now = Date.parse(start);
const hours = n => now + n * 3600000;
const report = (n, state = "offline") => ({
  version: BUILT_IN.version, checkedAt: hours(n),
  rows: targets.map(({ id, seeds }) => ({ id, results: seeds.map((_, i) => ({
    state: id === "wecima" && i === 0 ? state : "matched", catalogue: "parsed", ms: 10, retryAt: 0,
  })) })),
});
const source = snapshot => snapshot.rows.find(row => row.id === "wecima");

test("the seven-day trial never promotes itself to a write mode", () => {
  assert.equal(trialPhase("", now), "inactive");
  assert.equal(trialPhase(start, now - 1), "inactive");
  assert.equal(trialPhase(start, hours(168) - 1), "observe");
  assert.equal(trialPhase(start, hours(168)), "review");
  assert.throws(() => summarize(report(168), null, start, hours(168)));
  assert.ok(!targets.some(t => t.id === "lodynet"));
  assert.ok(targets.some(t => t.id === "vidsrc" && t.seeds.length === 2));
});

test("independent rounds suggest a permutation only; incidents open once and recover once", () => {
  const first = summarize(report(0), null, start, now);
  assert.equal(source(first).suggestion, null);
  const repeated = summarize(report(1), first, start, hours(1));
  assert.equal(source(repeated).transition, null);
  const stale = report(6);
  stale.rows.find(r => r.id === "wecima").results[1].catalogue = "empty";
  assert.equal(source(summarize(stale, first, start, hours(6))).suggestion, null);
  const next = summarize(report(6), readState(dashboard(first, false)), start, hours(6));
  assert.deepEqual(source(next).suggestion, [1, 0]);
  assert.equal(source(next).transition, "review");
  assert.equal(source(summarize(report(12), next, start, hours(12))).transition, null);
  const restored = summarize(report(12, "matched"), next, start, hours(12));
  assert.equal(source(restored).transition, "recovered");
  assert.equal(source(restored).suggestion, null);
  assert.equal(readState(dashboard(restored, true)).complete, true);
  assert.equal(source(summarize(report(24), next, start, hours(24))).streak, 1);
});

test("an unfamiliar origin, unavailable history or restricted responses cannot reorder sources", () => {
  for (const reason of ["restricted", "untrusted", "inconclusive"]) {
    const first = summarize(report(0, reason), null, start, now);
    const second = summarize(report(6, reason), first, start, hours(6));
    assert.equal(source(second).suggestion, null);
  }
  assert.equal(readState("invalid"), null);
  assert.throws(() => summarize(report(0, "https://outside.test"), null, start, now));
});

test("probe output excludes network input and honors Retry-After across seeds", async () => {
  let requests = 0;
  const target = targets.find(t => t.id === "faselhd");
  const result = await inspect(target, async url => {
    requests++;
    return { url, status: 429, headers: { "retry-after": "3600" }, body: "private" };
  });
  assert.equal(requests, 1);
  assert.deepEqual(result.results.map(r => r.state), ["restricted", "deferred"]);
  assert.doesNotMatch(JSON.stringify(result), /private|https:/);
  const failed = await inspect(target, async () => { throw new Error("private"); });
  assert.doesNotMatch(JSON.stringify(failed), /private/);
});
