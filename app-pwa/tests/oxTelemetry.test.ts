import test from "node:test";
import assert from "node:assert/strict";
import {
  OX_APP_ID,
  OX_CHANNEL,
  detectCoarseDeviceModel,
  generateUuid,
  oxTelemetry,
  sanitizePropMap,
} from "../src/telemetry/oxTelemetry.ts";

test("OxTelemetry Web SDK generates valid UUID and coarse device model", () => {
  const id = generateUuid();
  assert.match(id, /^[a-f0-9-]{36}$/);
  assert.equal(detectCoarseDeviceModel("Mozilla/5.0 (Windows NT 10.0) Chrome/131.0"), "Web Chrome Windows");
  assert.equal(detectCoarseDeviceModel("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) Safari/604.1"), "Web Safari iOS");
  assert.equal(detectCoarseDeviceModel("Mozilla/5.0 (Linux; Android 15) Chrome/131.0"), "Web Chrome Android");
});

test("OxTelemetry Web SDK builds sanitizer-compatible vibemusic envelope and scrubs URLs", () => {
  const props = sanitizePropMap({
    result: "success",
    note_count: 18,
    bad_url: "https://secret.example.com/token?a=1",
    "123invalid": "skip",
  });
  assert.equal(props.result, "success");
  assert.equal(props.note_count, 18);
  assert.equal(props.bad_url, "[url]");
  assert.equal("123invalid" in props, false);

  const env = oxTelemetry.buildEnvelope([
    {
      eventId: generateUuid(),
      clientTs: Date.now(),
      sessionId: "w_test1234",
      eventType: "feature",
      eventName: "humming_result",
      screen: "editor_jianpu",
      props,
    },
  ]);
  assert.equal(env.appId, OX_APP_ID);
  assert.equal(env.appId, "vibemusic");
  assert.equal(env.channel, OX_CHANNEL);
  assert.equal(env.channel, "web");
  assert.equal(env.events.length, 1);
});
