import { appendFile } from "node:fs/promises";
import { dashboard, readState, summarize, targets, trialPhase } from "./provider-health.mjs";

const start = process.env.TRIAL_START;
const phase = trialPhase(start);
const issue = "https://api.github.com/repos/malek262/streambert-app/issues/6";
async function github(method = "GET", body, path = "") {
  const res = await fetch(issue + path, {
    method, redirect: "error", signal: AbortSignal.timeout(15000),
    headers: { Authorization: `Bearer ${process.env.GH_TOKEN}`, "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Dashboard HTTP ${res.status}`);
  return res.json();
}
const output = (key, value) => appendFile(process.env.GITHUB_OUTPUT, `${key}=${JSON.stringify(value)}\n`);
const record = await github();
if (record.id !== 7304368853 || record.user.login !== "malek262") throw new Error("Unexpected dashboard");
const previous = readState(record.body);
if (process.argv[2] === "plan") {
  if (phase === "inactive") throw new Error("Set PROVIDER_TRIAL_START to a UTC timestamp on main");
  await output("scan", phase === "observe");
  await output("finish", phase === "review" && !previous?.complete && previous?.start === start);
  const pauses = {};
  for (const { id } of targets) {
    const until = previous?.rows?.find(row => row.id === id)?.retryAt;
    if (Number.isSafeInteger(until) && until > Date.now()) pauses[id] = until;
  }
  await output("pauses", pauses);
} else if (process.argv[2] === "publish" && phase !== "inactive") {
  const complete = phase === "review";
  if (complete && (previous?.start !== start || previous.complete)) process.exit(0);
  const state = complete ? previous : summarize(JSON.parse(process.env.REPORT), previous, start);
  const body = dashboard(state, complete);
  await github("PATCH", { body });
  await appendFile(process.env.GITHUB_STEP_SUMMARY, body.split("<!--")[0]);
  const changes = state.rows.filter(row => row.transition);
  if (complete || changes.length) {
    const message = complete
      ? `Seven-day observation ended after ${state.runs} checks. Review this dashboard before approving any changes. Monitoring is paused.`
      : changes.map(row => `${row.id}: ${row.transition} (${row.state})`).join("\n");
    await github("POST", { body: message }, "/comments");
  }
  const diagnostics = state.rows.filter(row => row.incident && row.streak === 2 &&
    previous?.rows?.find(old => old.id === row.id)?.streak !== 2)
    .map(({ id, state, checks }) => ({ id, state, checks }));
  if (!complete && diagnostics.length) await output("diagnostics", diagnostics);
}
