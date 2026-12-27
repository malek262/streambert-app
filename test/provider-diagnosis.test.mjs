import assert from "node:assert/strict";
import test from "node:test";
import { diagnose } from "../scripts/provider-diagnosis.mjs";

const env = {
  PROVIDER_AI_BASE_URL: "https://api.example.test/v1/",
  PROVIDER_AI_API_KEY: "fixture-only-key",
  PROVIDER_AI_MODEL: "provider/model",
  DIAGNOSTICS: JSON.stringify([{ id: "wecima", state: "placeholder", checks: ["placeholder", "restricted"], raw: "omit this" }]),
};

test("chat completions uses the configured model and sends only allowlisted fields", async () => {
  const send = async (url, options) => {
    assert.equal(url, "https://api.example.test/v1/chat/completions");
    assert.equal(options.redirect, "error");
    assert.equal(options.headers.Authorization, `Bearer ${env.PROVIDER_AI_API_KEY}`);
    assert.doesNotMatch(options.body, /fixture-only-key|omit this|api.example/);
    const { model, messages } = JSON.parse(options.body);
    assert.equal(model, env.PROVIDER_AI_MODEL);
    assert.deepEqual(messages.map(m => m.role), ["system", "user"]);
    return Response.json({ choices: [{ message: { content: "راجع الصفحة" } }] });
  };
  for (const suffix of ["", "chat/completions"]) {
    assert.equal(await diagnose({ ...env, PROVIDER_AI_BASE_URL: env.PROVIDER_AI_BASE_URL + suffix }, send, () => {}), "راجع الصفحة");
  }
});

test("insecure or private endpoints, untrusted data and reflected credentials stay out of logs", async () => {
  const fail = () => assert.fail("unexpected network call");
  for (const base of ["http://example.test", "https://localhost/", "https://127.0.0.1/v1", "https://user@example.test", "https://example.test/?secret=1"]) {
    await assert.rejects(diagnose({ ...env, PROVIDER_AI_BASE_URL: base }, fail), /Invalid endpoint|Blocked address/);
  }
  await assert.rejects(diagnose({ ...env, DIAGNOSTICS: '[{"id":"other"}]' }, fail), /Invalid incident/);
  assert.match(await diagnose({}, fail), /not configured/);
  await assert.rejects(diagnose(env, async () => Response.json({ choices: [{ message: { content: env.PROVIDER_AI_API_KEY } }] }), () => {}), /Unexpected response/);
});
