import { appendFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { assertPublicUrl } from "../src/ipc/arabicHttp.js";
import { targets, states } from "./provider-health.mjs";

// No free-form page content, URLs, tools, or write privileges. The response
// is displayed as plain text in the Actions summary, never consumed as data.
export async function diagnose(env, send = fetch, guard = assertPublicUrl) {
  const { PROVIDER_AI_BASE_URL: base, PROVIDER_AI_API_KEY: key, PROVIDER_AI_MODEL: model } = env;
  if (!base || !key?.trim() || !model?.trim()) return "Diagnosis is not configured.";
  const url = new URL(base);
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) throw new Error("Invalid endpoint");
  url.pathname = url.pathname.replace(/\/+$/, "");
  if (!url.pathname.endsWith("/chat/completions")) url.pathname = url.pathname.replace(/\/$/, "") + "/chat/completions";
  const input = JSON.parse(env.DIAGNOSTICS);
  if (!Array.isArray(input) || !input.length || input.length > targets.length) throw new Error("Invalid incidents");
  const rows = input.map(({ id, state, checks }) => {
    const target = targets.find(t => t.id === id);
    if (!target || !states.has(state) || !Array.isArray(checks) || checks.length !== target.seeds.length ||
        !checks.every(code => states.has(code))) throw new Error("Invalid incident");
    return { id, state, checks };
  });
  await guard(url.href);
  const response = await send(url.href, {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(25000),
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model, stream: false, messages: [
      { role: "system", content: "Summarize persistent provider homepage observations in Arabic in under 160 words. Distinguish evidence from uncertainty, suggest one offline regression test per issue. Matched means homepage compatibility only. Never recommend domains or publish changes. No links, code or credentials." },
      { role: "user", content: JSON.stringify(rows) },
    ] }),
  });
  if (!response.ok) throw new Error("Diagnosis unavailable");
  const text = (await response.json()).choices?.[0]?.message?.content;
  if (typeof text !== "string" || !text.trim() || text.includes(key) || text.includes(url.hostname) || /https?:\/\//i.test(text)) {
    throw new Error("Unexpected response");
  }
  return text.slice(0, 1800).replace(/\p{Cc}/gu, " ");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const note = await diagnose(process.env).catch(() => "Diagnosis unavailable. Review the deterministic report.");
  await appendFile(process.env.GITHUB_STEP_SUMMARY, `### Advisory\n\n    ${note}\n`);
}
