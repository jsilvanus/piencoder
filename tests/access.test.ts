import { test } from "node:test";
import assert from "node:assert/strict";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { decide, readAccessKeys, readEnforceMode, routeLevel, levelFromAuthorization } from "../src/access.js";

const KEYS = {
  PIENCODER_KEY_VIEW: "key-view",
  PIENCODER_KEY_CONTENT_CREATION: "key-content",
  PIENCODER_KEY_OPERATE: "key-operate",
  PIENCODER_KEY_SETUP: "key-setup",
  PIENCODER_KEY_ADMIN: "key-admin",
};

function appFor(mode: "off" | "log" | "on") {
  const config = { ...loadConfig({ ...KEYS }), access: { mode, keys: readAccessKeys(KEYS, "PIENCODER") } };
  return buildApp({ config }).app;
}

const bearer = (key: string) => ({ authorization: `Bearer ${key}` });

test("piencoder access: flag, keys, classes", () => {
  assert.equal(readEnforceMode({}, "PIENCODER"), "off");
  const keys = readAccessKeys(KEYS, "PIENCODER");
  assert.equal(levelFromAuthorization("Bearer key-operate", keys), "operate");
  assert.equal(routeLevel("POST", "/api/v1/encoder/:number/start"), "operate");
  assert.equal(routeLevel("PUT", "/api/v1/encoder/:number/rtmp"), "setup");
  assert.equal(decide("PUT", "/api/v1/encoder/settings", "Bearer key-operate", keys).status, 403);
});

test("piencoder access off and log: unchanged for the caller", async (t) => {
  const off = appFor("off");
  t.after(() => off.close());
  assert.notEqual((await off.inject({ method: "POST", url: "/api/v1/encoder/start", payload: {} })).statusCode, 401);
  const log = appFor("log");
  t.after(() => log.close());
  assert.notEqual((await log.inject({ method: "POST", url: "/api/v1/encoder/start", payload: {} })).statusCode, 401);
});

test("piencoder access on: levels enforced; health open", async (t) => {
  const app = appFor("on");
  t.after(() => app.close());
  assert.equal((await app.inject({ method: "GET", url: "/health" })).statusCode, 200);
  assert.equal((await app.inject({ method: "POST", url: "/api/v1/encoder/start", payload: {} })).statusCode, 401);
  assert.equal((await app.inject({ method: "PUT", url: "/api/v1/encoder/settings", headers: bearer("key-operate"), payload: {} })).statusCode, 403);
  const ok = await app.inject({ method: "POST", url: "/api/v1/encoder/start", headers: bearer("key-operate"), payload: {} });
  assert.notEqual(ok.statusCode, 401);
  assert.notEqual(ok.statusCode, 403);
});
