import assert from "node:assert/strict";
import test from "node:test";
import * as updates from "../src/utils/updates.js";
import { createElectronBridge } from "../src/platform/tv/electron-shim.js";
import { bridge } from "../src/platform/tv/bridge.js";
import { fetchWithTimeout } from "../src/utils/fetchWithTimeout.mjs";
import {
  clearGamepadFocus,
  focusDialogControl,
  getGamepadFocus,
  setGamepadFocus,
} from "../src/utils/gamepadSpatialNav.js";

const url =
  "https://github.com/malek262/streambert-app/releases/download/v2.7.5/streambert-2.7.5-android.apk";
const digest = "a".repeat(64);

test("startup and Settings share the enabled default and respect explicit opt-out", () => {
  for (const value of [null, undefined, true, 1])
    assert.equal(updates.autoCheckEnabled(value), true);
  for (const value of [false, 0]) assert.equal(updates.autoCheckEnabled(value), false);
});

test("older TV WebViews can check releases and select the exact release APK", async (t) => {
  const old = globalThis.window;
  t.after(() => {
    globalThis.window = old;
  });
  globalThis.window = { electron: { getAppVersion: async () => "2.7.4" } };
  t.mock.method(AbortSignal, "timeout", () => {
    throw new Error("unsupported");
  });
  t.mock.method(globalThis, "fetch", async (_, options) => {
    assert.ok(options.signal instanceof AbortSignal);
    return {
      ok: true,
      json: async () => [
        {
          tag_name: "v2.7.5",
          assets: [
            {
              name: "streambert-2.7.5-android.apk",
              browser_download_url: url,
              digest: `sha256:${digest}`,
            },
            { name: "other.apk", browser_download_url: "https://example.org/app.apk" },
            { name: "app.deb", browser_download_url: "deb" },
          ],
        },
      ],
    };
  });
  const result = await updates.checkForUpdates();
  assert.equal(result.hasUpdate, true);
  assert.equal(result.assets.apk, url);
  assert.equal(result.apkDigest, digest);
  assert.equal(result.assets.deb, "deb");
});

test("TV only enables native APK updates on supported hosts and disposes progress listeners", async (t) => {
  const calls = [];
  const boot = { capabilities: { updates: false } };
  t.mock.method(bridge, "boot", () => boot);
  t.mock.method(bridge, "call", async (method, params) => {
    calls.push({ method, params });
    return { ok: true };
  });
  const api = createElectronBridge();
  assert.equal(await api.detectUpdateFormat(), null);
  boot.capabilities.updates = true;
  assert.equal(await api.detectUpdateFormat(), "apk");
  const values = [];
  let emit;
  t.mock.method(bridge, "on", (event, fn) => {
    assert.equal(event, "update.progress");
    emit = fn;
    return () => {
      emit = null;
    };
  });
  const subscription = api.onUpdateProgress((p) => values.push(p.percent));
  emit({ percent: 32 });
  api.offUpdateProgress(subscription);
  assert.equal(emit, null);
  assert.deepEqual(values, [32]);
  await api.downloadAndInstallUpdate({ url, format: "apk", digest, version: "2.7.5" });
  await api.cancelUpdate();
  assert.deepEqual(
    calls.map((c) => c.method),
    ["update.install", "update.cancel"],
  );
  assert.equal(calls[0].params.digest, digest);
  assert.equal(calls[0].params.url, url);
  assert.equal(calls[0].params.version, "2.7.5");
  assert.equal((await api.startDownload()).ok, false);
});

test("timeout remains active when the response body stalls after headers", async (t) => {
  t.mock.method(globalThis, "fetch", async (_, { signal }) => ({
    json: () =>
      new Promise((_, reject) =>
        signal.addEventListener("abort", () => reject(signal.reason)),
      ),
  }));
  await assert.rejects(
    fetchWithTimeout("https://test.example", {}, 10, (res) => res.json()),
    { name: "AbortError" },
  );
});

test("mouse opens and closes without virtual focus; remote restores it until pointer takeover", (t) => {
  const old = globalThis.document;
  t.after(() => {
    clearGamepadFocus();
    globalThis.document = old;
  });
  const button = () => ({
    isConnected: true,
    classList: { add() {}, remove() {} },
    focus() {
      document.activeElement = this;
    },
  });
  const trigger = button(),
    row = button();
  globalThis.document = {
    activeElement: trigger,
    contains: (node) => node.isConnected,
  };
  const close = focusDialogControl(row, false);
  assert.equal(document.activeElement, row);
  assert.equal(getGamepadFocus(), null);
  close();
  assert.equal(document.activeElement, trigger);
  assert.equal(getGamepadFocus(), null);
  setGamepadFocus(trigger, { scroll: false });
  const remoteClose = focusDialogControl(row, true);
  assert.equal(getGamepadFocus(), row);
  remoteClose();
  assert.equal(getGamepadFocus(), trigger);
  const mixedClose = focusDialogControl(row, false);
  clearGamepadFocus();
  mixedClose();
  assert.equal(getGamepadFocus(), null);
});
