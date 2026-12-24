import test from "node:test";
import assert from "node:assert/strict";

process.env.ANALYTICS_DB_PATH = ":memory:";
process.env.DASHBOARD_PASSWORD = "testpass";

const { resetDbForTests } = await import("../db.js");
const { loadConfig } = await import("../config.js");
const { currentIp } = await import("../rateLimiter.js");

test("forwarded headers are ignored unless TRUST_PROXY is enabled", () => {
  resetDbForTests(":memory:");
  const previous = process.env.TRUST_PROXY;
  delete process.env.TRUST_PROXY;
  try {
    loadConfig({ reload: true });
    const req = {
      headers: {
        "x-forwarded-for": "203.0.113.10, 10.0.0.1",
        "cf-connecting-ip": "198.51.100.7",
      },
      socket: { remoteAddress: "::ffff:127.0.0.1" },
    };
    assert.equal(currentIp(req), "127.0.0.1");

    process.env.TRUST_PROXY = "1";
    loadConfig({ reload: true });
    assert.equal(currentIp(req), "198.51.100.7");

    delete req.headers["cf-connecting-ip"];
    assert.equal(currentIp(req), "10.0.0.1");

    const twoProxies = {
      headers: { "x-forwarded-for": "203.0.113.10, 10.0.0.2" },
      socket: { remoteAddress: "10.0.0.1" },
    };
    assert.equal(currentIp(twoProxies), "10.0.0.2");
    process.env.TRUST_PROXY = "2";
    loadConfig({ reload: true });
    assert.equal(currentIp(twoProxies), "203.0.113.10");

    process.env.TRUST_PROXY = "true";
    loadConfig({ reload: true });
    assert.equal(currentIp(twoProxies), "203.0.113.10");
  } finally {
    if (previous === undefined) delete process.env.TRUST_PROXY;
    else process.env.TRUST_PROXY = previous;
    loadConfig({ reload: true });
  }
});
