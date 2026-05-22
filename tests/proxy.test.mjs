import test from "node:test";
import assert from "node:assert/strict";

import { buildProxyUrl, getStatusSummary } from "../dist/proxy.js";

test("buildProxyUrl keeps credentials for proxy connections", () => {
  process.env.PROXY_USER_TEST = "alice";
  process.env.PROXY_PASS_TEST = "super-secret";

  const url = buildProxyUrl({
    type: "http",
    host: "proxy.example.com",
    port: 8080,
    auth: {
      usernameEnv: "PROXY_USER_TEST",
      passwordEnv: "PROXY_PASS_TEST",
    },
  });

  assert.equal(url, "http://alice:super-secret@proxy.example.com:8080");
});

test("status output redacts proxy credentials", () => {
  process.env.PROXY_USER_TEST = "alice";
  process.env.PROXY_PASS_TEST = "super-secret";

  const status = getStatusSummary({
    activeProfile: "office",
    profiles: {
      office: {
        type: "http",
        host: "proxy.example.com",
        port: 8080,
        auth: {
          usernameEnv: "PROXY_USER_TEST",
          passwordEnv: "PROXY_PASS_TEST",
        },
      },
    },
    rules: [],
  });

  assert.match(status, /http:\/\/\*\*\*:\*\*\*@proxy\.example\.com:8080/);
  assert.doesNotMatch(status, /alice/);
  assert.doesNotMatch(status, /super-secret/);
});
