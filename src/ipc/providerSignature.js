"use strict";

const { webcrypto } = require("crypto");
const bundled = require("./arabicProviders.json");
const PUBLIC_KEY = "MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEhxbeokxJdz9jczTQVm+d97/90rAZOTCkY6mLNiz4Lb/kNAnA4ihTMLkSdmwyekgMJozWFp5R6Jc3JTZON2IrNw==";

// A directory may reorder existing seeds, or disable a provider. New trust
// roots, names, discovery rules and code require a reviewed app update.
function validateScope(file, base = bundled) {
  const ids = Object.keys(base.providers);
  if (!file?.providers || file.schema !== 1 || Object.keys(file.providers).length !== ids.length ||
      Object.keys(file).some(k => !["schema", "version", "updatedAt", "expiresAt", "providers", "signature"].includes(k))) return false;
  return ids.every(id => {
    const item = file.providers[id];
    const original = base.providers[id];
    return item && Object.keys(item).every(k => Object.hasOwn(original, k)) &&
      item.home === original.home && item.name === original.name &&
      typeof item.enabled === "boolean" && (original.enabled || !item.enabled) &&
      JSON.stringify(item.landings) === JSON.stringify(original.landings) &&
      Array.isArray(item.seeds) && item.seeds.length === original.seeds.length &&
      original.seeds.every(seed => item.seeds.includes(seed));
  });
}

function signedBytes(file) {
  const { signature: _signature, ...payload } = file;
  return new TextEncoder().encode("streambert:providers:v1\n" + JSON.stringify(payload));
}

async function verifyDirectory(file, now, publicKey = PUBLIC_KEY) {
  const issued = Date.parse(file?.updatedAt);
  const expiry = Date.parse(file?.expiresAt);
  if (!Number.isFinite(issued) || !Number.isFinite(expiry) || issued > now + 300000 ||
      expiry <= now || expiry <= issued || expiry - issued > 366 * 86400000 ||
      !/^[A-Za-z0-9+/]{86}==$/.test(file?.signature || "")) return false;
  const key = await webcrypto.subtle.importKey("spki", Buffer.from(publicKey, "base64"),
    { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
  return webcrypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, key,
    Buffer.from(file.signature, "base64"), signedBytes(file));
}

module.exports = { signedBytes, validateScope, verifyDirectory };
