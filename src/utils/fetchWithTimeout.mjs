// Android TV WebViews before Chromium 103 lack AbortSignal.timeout().
export async function fetchWithTimeout(
  url,
  options,
  timeoutMs,
  read = (response) => response,
) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    return await read(response);
  } finally {
    clearTimeout(timer);
  }
}
