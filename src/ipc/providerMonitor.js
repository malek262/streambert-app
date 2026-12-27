"use strict";

// Public status is advisory. It is separate from the signed update channel
// and never supplies a host, a label, or a playback decision.
const { BUILT_IN } = require("./arabicProviders");
const dashboardUrl = "https://api.github.com/repos/malek262/streambert-app/issues/6";
const verdicts = new Set(["matched", "reachable", "changed", "restricted", "offline", "placeholder", "deferred", "untrusted", "inconclusive"]);

function publicStatus(issue, now) {
  if (issue?.id !== 7304368853 || issue.user?.login !== "malek262") return null;
  try {
    const match = String(issue.body).match(/<!-- streambert-health:([^\n]+) -->/);
    if (!match) return null;
    const { checkedAt, rows, complete, version } = JSON.parse(match[1]);
    if (!Number.isSafeInteger(checkedAt) || checkedAt < 1 || checkedAt > now + 300000 ||
        !Array.isArray(rows) || typeof version !== "string" || version.length > 24) return null;
    const providers = {};
    for (const { id, state } of rows) {
      if (typeof id === "string" && Object.hasOwn(BUILT_IN.providers, id) && verdicts.has(state)) providers[id] = state;
    }
    return { checkedAt, providers, complete: complete === true, version };
  } catch { return null; }
}

function createMonitor(request, now = Date.now) {
  let checked = 0;
  let latest = null;
  let inflight;
  return function read(force = false) {
    if (inflight) return inflight;
    if (!force && checked && now() - checked < 3600000) return Promise.resolve(latest);
    inflight = request(dashboardUrl, { followRedirects: false, timeoutMs: 4500, maxBytes: 64000,
      headers: { Accept: "application/vnd.github+json" } })
      .then(res => {
        if (res.status === 200) latest = publicStatus(JSON.parse(res.body), now()) || latest;
        return latest;
      }).catch(() => latest).finally(() => { checked = now(); inflight = null; });
    return inflight;
  };
}

module.exports = { publicStatus, createMonitor };
