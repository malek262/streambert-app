import { readFile, writeFile, appendFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { createCookieJar, request } from "../src/ipc/arabicHttp.js";
import { probeProvider, fingerprint, trusted, guardRoute } from "../src/ipc/providerPolicy.js";
import parsers from "../src/ipc/arabicParsers.js";
import { verifyDirectory } from "../src/ipc/providerSignature.js";
import { BUILT_IN } from "../src/ipc/arabicProviders.js";
import { PLAYER_SOURCES, sourceHosts } from "../src/utils/playerSources.mjs";

const directory = new URL("../src/ipc/arabicProviders.json", import.meta.url);
const hour = 3600000;
export const states = new Set(["matched", "reachable", "placeholder", "changed", "restricted", "inconclusive", "untrusted", "offline", "deferred"]);
const bad = new Set(["placeholder", "changed", "untrusted", "offline"]);
const catalogueStates = new Set(["parsed", "empty", "unavailable", "skipped"]);
const hosts = new Set();
export const targets = [
  ...Object.values(BUILT_IN.providers).filter(p => p.enabled).map(({ id, seeds }) => ({ id, seeds, kind: "catalogue" })),
  ...PLAYER_SOURCES.filter(s => s.group === "foreign" && !s.disabled && !s.async).flatMap(s => {
    const seeds = sourceHosts(s.id).filter(origin => !hosts.has(origin));
    seeds.forEach(origin => hosts.add(origin));
    return seeds.length ? [{ id: s.id, seeds, kind: "web" }] : [];
  }),
];

export function trialPhase(start, now = Date.now()) {
  const at = Date.parse(start);
  if (!Number.isFinite(at) || at > now) return "inactive";
  return now - at < 7 * 24 * hour ? "observe" : "review";
}

// One metadata query on the first compatible catalogue per provider. No
// browser, credentials, watch page, player link or media request is needed.
async function catalogueCheck(id, base, jar, get) {
  const query = id === "alooytv" ? "مسلسل" : "Hero";
  const ajax = "/wp-admin/admin-ajax.php";
  const endpoints = {
    cinemana: [ajax, parsers.parseCinemanaSearch, { action: "typesense_search", q: query, page: "1" }],
    akwam: [`/search?q=${query}`, parsers.parseAkwamSearch],
    alooytv: [`/home/autocompleteajax?term=${encodeURIComponent(query)}`, parsers.parseAlooyAutocomplete],
    wecima: [`/wp-json/wp/v2/search?search=${query}&per_page=5`, parsers.parseWecimaRestSearch],
    mycima: ["/filtering/", parsers.parseMycimaSearch, { keywords: query }],
    faselhd: [ajax, parsers.parseFaselSearch, { action: "dtc_live", trsearch: query }],
    shahid4u: [`/search?s=${query}`, parsers.parseShahidSearch],
  };
  const [path, parse, form] = endpoints[id];
  const headers = { Referer: `${base}/` };
  if (id === "alooytv" || form) headers["X-Requested-With"] = "XMLHttpRequest";
  if (form) headers["Content-Type"] = "application/x-www-form-urlencoded; charset=UTF-8";
  const response = await get(base + path, {
    jar, headers, timeoutMs: 8000, maxBytes: 3 * 1024 * 1024, maxRedirects: 2,
    method: form ? "POST" : "GET", body: form ? new URLSearchParams(form).toString() : null,
    guard: url => guardRoute(id, url),
  });
  if (response.status !== 200) return { value: "unavailable", response };
  const items = parse(response.body, base);
  return { value: items.some(item => item.title && trusted(id, item.url)) ? "parsed" : "empty", response };
}

async function checkSeed(target, origin, get, checkCatalogue) {
  const start = Date.now();
  let state;
  let retryAt = 0;
  let catalogue = "skipped";
  try {
    const jar = createCookieJar();
    let response = target.kind === "catalogue" || target.id === "vidsrc"
      ? await probeProvider(get, target.id, origin, jar)
      : await get(`${origin}/`, { followRedirects: false, timeoutMs: 8000, maxBytes: 1024 * 1024 });
    state = response.verdict || fingerprint(target.id, response);
    if (!response.verdict && state === "changed") state = "reachable";
    if (checkCatalogue && state === "matched" && target.kind === "catalogue" && !response.headers?.["retry-after"]) {
      try {
        const result = await catalogueCheck(target.id, new URL(response.url).origin, jar, get);
        catalogue = result.value;
        response = result.response;
      } catch { catalogue = "unavailable"; }
    }
    const after = response.headers?.["retry-after"];
    if (after) retryAt = /^\d+$/.test(after) ? start + Number(after) * 1000 : Date.parse(after);
    if (response.status === 429) retryAt = Math.max(start + hour, retryAt || 0);
  } catch (error) {
    state = error.code === "UNAPPROVED_ORIGIN" ? "untrusted" : "offline";
  }
  return { state, catalogue, ms: Date.now() - start, retryAt: Number.isSafeInteger(retryAt) ? retryAt : 0 };
}

// Read only fixed fields. A runner response, an exception message or page
// content must never reach an artifact, an issue, or an AI prompt.
export async function inspect(target, get = request, pauseUntil = 0) {
  const results = [];
  for (const origin of target.seeds) {
    const check = pauseUntil > Date.now() ? { state: "deferred", catalogue: "skipped", ms: 0, retryAt: pauseUntil }
      : await checkSeed(target, origin, get, results.every(row => row.catalogue === "skipped"));
    results.push(check);
    if (check.retryAt > Date.now()) pauseUntil = check.retryAt;
  }
  return { id: target.id, results };
}

export async function scan(pauses = {}) {
  const signed = JSON.parse(await readFile(directory, "utf8"));
  if (!await verifyDirectory(signed, Date.now())) throw new Error("Check the directory signature or expiry");
  const rows = [];
  let next = 0;
  const worker = async () => {
    while (next < targets.length) {
      const index = next++;
      const target = targets[index];
      rows[index] = await inspect(target, request, Number(pauses[target.id]) || 0);
    }
  };
  await Promise.all([worker(), worker()]);
  return { version: signed.version, checkedAt: Date.now(), rows };
}

export function summarize(report, previous, start, now = Date.now()) {
  if (trialPhase(start, now) !== "observe" || report.version !== BUILT_IN.version ||
      !Number.isSafeInteger(report.checkedAt) || Math.abs(now - report.checkedAt) > hour ||
      report.rows?.length !== targets.length) throw new Error("Invalid observation");
  const recent = previous?.start === start && previous.version === report.version &&
    Number.isSafeInteger(previous.checkedAt) && previous.checkedAt < report.checkedAt;
  const gap = recent ? report.checkedAt - previous.checkedAt : Infinity;
  const rows = targets.map(({ id, seeds, kind }, i) => {
    const row = report.rows[i];
    if (row?.id !== id || row.results?.length !== seeds.length || row.results.some(r =>
      !states.has(r.state) || !catalogueStates.has(r.catalogue) || !Number.isSafeInteger(r.ms) || r.ms < 0 || !Number.isSafeInteger(r.retryAt))) {
      throw new Error("Invalid probe result");
    }
    const old = recent && previous.rows?.find(r => r.id === id);
    const checks = row.results.map(r => r.state);
    const state = checks[0];
    const fallback = row.results.findIndex(r => r.state === "matched" && r.catalogue === "parsed");
    const catalogue = row.results.find(r => r.catalogue !== "skipped")?.catalogue ?? "skipped";
    const same = old && old.state === state && old.fallback === fallback && gap < 14 * hour;
    const streak = same && Number.isSafeInteger(old.streak) ? old.streak + Number(gap >= 3 * hour) : 1;
    const repeated = bad.has(state) && streak >= 2;
    // Only suggest a permutation. An identity mismatch requires review even
    // when another seed looks compatible. Web players stay observation-only.
    const suggestion = repeated && state !== "untrusted" && kind === "catalogue" && fallback > 0
      ? [fallback, ...seeds.map((_, n) => n).filter(n => n !== fallback)] : null;
    const incident = repeated || state === "untrusted";
    const transition = incident && (!old?.incident || old.state !== state) ? "review"
      : old?.incident && ["matched", "reachable"].includes(state) ? "recovered" : null;
    return { id, state, checks, catalogue, fallback, streak, incident, transition, suggestion,
      retryAt: Math.max(...row.results.map(r => r.retryAt)),
      passes: (Number.isSafeInteger(old?.passes) ? old.passes : 0) + Number(["matched", "reachable"].includes(state)),
    };
  });
  return { start, checkedAt: report.checkedAt, version: report.version,
    runs: (recent && Number.isSafeInteger(previous.runs) ? previous.runs : 0) + 1, rows };
}

export function readState(body) {
  const match = String(body).match(/<!-- streambert-health:([^\n]+) -->/);
  try { return match ? JSON.parse(match[1]) : null; } catch { return null; }
}

export function dashboard(state, complete) {
  const end = new Date(Date.parse(state.start) + 168 * hour).toISOString();
  return ["## Source health · " + (complete ? "Seven days complete — review required" : "Observation only"),
    `Window: ${state.start} to ${end}. Last observation: ${new Date(state.checkedAt).toISOString()}.`,
    `Directory ${state.version} · ${state.runs} observations. No changes are published.`,
    "Matched = homepage fingerprint. Reachable = web host responded. Playback is tested separately.",
    "", "| Source | Seeds in configured order | Search | Primary passes | Recommendation |", "|---|---|---|---:|---|",
    ...state.rows.map(row => `| ${row.id} | ${row.checks.join(", ")} | ${row.catalogue} | ${row.passes}/${state.runs} | ${
      row.suggestion ? `Review seed #${row.fallback + 1} first` : row.incident ? "Investigate" : "Keep"} |`),
    "", "Restricted or deferred responses are inconclusive. A recommendation requires independent confirmation.",
    `<!-- streambert-health:${JSON.stringify({ ...state, complete })} -->`,
  ].join("\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const report = await scan(JSON.parse(process.env.PAUSES || "{}"));
  const output = JSON.stringify(report);
  if (process.env.GITHUB_OUTPUT) {
    await writeFile("provider-health.json", output);
    await appendFile(process.env.GITHUB_OUTPUT, `report=${output}\n`);
  } else console.log(output);
}
