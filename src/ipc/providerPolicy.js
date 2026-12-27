"use strict";

// Only the packaged application can expand trust. Intermediaries on the
// observed seed routes cannot become catalogue hosts or receive a POST.
const directory = require("./arabicProviders.json");
const routes = {
  faselhd: ["faselhd.club", "www.faselhd.cc"],
  shahid4u: ["shiid4u.info", "shhed4u.com", "shahidfuryu.day", "shahied4u.info", "shahid4u2.net", "shahed4u.mobile"],
};
const destinations = {
  mycima: ["mycima.services", "mycima.fly"],
  shahid4u: ["shed4u.live"],
  vidsrc: ["vidsrc.sh", "vsembed.ru"],
};

function trusted(id, value, { transit = false } = {}) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return false;
    if (!Object.hasOwn(directory.providers, id) && id !== "vidsrc") return false;
    const host = url.hostname;
    return !!(directory.providers[id]?.seeds.includes(url.origin) || destinations[id]?.includes(host) ||
      (id === "faselhd" && /^web\d{3,9}x\.faselhdx\.life$/.test(host)) ||
      (id === "alooytv" && /^[a-z0-9-]+\.ilooytv\.xyz$/.test(host)) ||
      (transit && routes[id]?.includes(host)));
  } catch { return false; }
}

// These are compatibility checks, never evidence for approving a new host.
const signals = {
  cinemana: [/سينمانا|cinemana/i, /\/cinemana\//i, /\/ajax\/|watch=/i],
  akwam: [/اكوام|أكوام|akwam/i, /\/groups\//i, /search/i],
  alooytv: [/alooytv|joootv/i, /\/watch\//i, /\/genre\/|\/ajax\//i],
  wecima: [/wecima|وي سيما/i, /WecimaPro|wp-json/i, /\/category\/|\/episodes\//i],
  mycima: [/mycima|ماي سيما/i, /\/episodes\//i, /\/(?:movies|series)\//i],
  faselhd: [/faselhd|فاصل إعلاني/i, /wp-content/i, /ajax/i],
  shahid4u: [/shahid4u|شاهد فور يو/i, /show-card/i, /\/(?:episode|film)\//i],
  vidsrc: [/vidsrc/i, /\/embed\//i],
};

function fingerprint(id, response) {
  const { status, body } = response;
  if ([401, 403, 429, 451].includes(status)) return "restricted";
  if (status >= 500) return "offline";
  if (status !== 200 || typeof body !== "string" || !body.trim()) return "inconclusive";
  if (/<title[^>]*>\s*(?:welcome to nginx!|apache2 .*default page|domain for sale|domain parked|coming soon)/i.test(body)) return "placeholder";
  if (/<title[^>]*>\s*(?:just a moment|access denied|captcha|attention required)/i.test(body)) return "restricted";
  const rules = signals[id];
  return Array.isArray(rules) && rules.every(re => re.test(body)) ? "matched" : "changed";
}

function guardRoute(id, url, transit = false) {
  if (!trusted(id, url, { transit })) {
    throw Object.assign(new Error("Provider address needs review"), { code: "UNAPPROVED_ORIGIN" });
  }
}

async function probeProvider(request, id, origin, jar) {
  guardRoute(id, origin);
  const response = await request(`${origin}/`, {
    jar, maxBytes: 2 * 1024 * 1024, timeoutMs: 8000, maxRedirects: 10,
    guard: url => guardRoute(id, url, true),
  });
  guardRoute(id, response.url);
  return { ...response, verdict: fingerprint(id, response) };
}

module.exports = { trusted, fingerprint, guardRoute, probeProvider };
