import { isLocalPlaybackUrl, samePlaybackLocation } from "./embedwaveSelection.mjs";

// A guest can log arbitrary strings. Accept only the current local player's
// small, fixed vocabulary and a bounded playback position, never a URL.
export function readRefreshSignal(message, guestUrl, playerUrl) {
  if (typeof message !== "string" || !samePlaybackLocation(guestUrl, playerUrl)) return null;
  const match = /^__streambert_refresh:(error|retry|resume):(\d{1,6})$/.exec(message);
  if (!match) return null;
  return { reason: match[1], position: Number(match[2]) };
}

// One budget per selection or explicit retry. A fresh URL is still the same attempt.
export function createPlaybackRecovery() {
  let refreshed = false;
  let expiries = 0;
  let lastToken = null;
  let remaining = [];
  return {
    open(servers) {
      remaining = [...new Set(servers)].slice(1);
    },
    failed(error) {
      if (!refreshed && (error === "token-expired" || error === "no-config")) {
        refreshed = true;
        return "refresh";
      }
      return remaining.shift() ?? null;
    },
    expired(playerUrl, token, reason = "error") {
      if (!token || !isLocalPlaybackUrl(playerUrl)) return "ignore";
      if (new URL(playerUrl).searchParams.get("t") !== token) return "ignore";
      // The proxy and the media element can both report the same failure.
      if (token === lastToken) return "ignore";
      lastToken = token;
      if (reason === "retry" || reason === "resume") expiries = 0;
      if (expiries >= 2) return "exhausted";
      expiries += 1;
      return "refresh";
    },
  };
}

export const EXPIRED = "__expired__";

// A navigation can leave executeJavaScript pending indefinitely. Keep an
// independent deadline and cancel the poll as soon as the selection changes.
export function waitForPlayerFile(
  read,
  { timeoutMs = 30000, intervalMs = 500, signal } = {},
) {
  return new Promise((resolve) => {
    let stopped = false;
    let poll;
    const stop = () => finish(null);
    const deadline = setTimeout(stop, timeoutMs);
    function finish(value) {
      stopped = true;
      clearTimeout(deadline);
      clearTimeout(poll);
      signal?.removeEventListener("abort", stop);
      resolve(value);
    }
    async function check() {
      let file;
      try {
        file = await read();
      } catch {
        // Guest navigation interrupted this read.
      }
      if (stopped) return;
      if (
        file === EXPIRED ||
        (typeof file === "string" && /^https?:\/\//i.test(file))
      ) {
        finish(file);
        return;
      }
      poll = setTimeout(check, intervalMs);
    }
    if (signal?.aborted) return stop();
    signal?.addEventListener("abort", stop, { once: true });
    check();
  });
}
