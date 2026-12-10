import assert from "node:assert/strict";
import { test } from "node:test";
import { check, envelope } from "./worker.js";

const env = { TARGETS: "https://arcana-sense.ru/api/health,https://arcana-sense.com/api/health", ERRORS_DSN: "https://abc@k1.hawk.so/0" };
const noWait = async () => {};

test("a domain that answers twice is fine; one that fails twice goes to Hawk", async () => {
  const sent = [];
  const fetcher = async (url, init) => {
    if (url.includes("hawk.so")) { sent.push({ url, init }); return { ok: true, status: 200 }; }
    return url.includes(".com") ? { ok: false, status: 502 } : { ok: true, status: 200 };
  };
  const reported = await check(env, fetcher, noWait);
  assert.equal(reported.length, 1);
  assert.match(reported[0], /arcana-sense\.com.*HTTP 502/);
  assert.equal(sent[0].url, "https://k1.hawk.so/api/0/envelope/");
  assert.match(sent[0].init.headers["X-Sentry-Auth"], /sentry_key=abc/);
  const event = JSON.parse(sent[0].init.body.split("\n")[2]);
  assert.deepEqual(event.tags, { app: "arcana-uptime", kind: "server.unreachable" });
});

test("a single miss that recovers 15 s later is not reported", async () => {
  let calls = 0;
  const fetcher = async (url) => (url.includes("hawk.so") ? assert.fail("no report") : { ok: calls++ > 0, status: calls > 1 ? 200 : 502 });
  assert.deepEqual(await check({ ...env, TARGETS: "https://arcana-sense.ru/api/health" }, fetcher, noWait), []);
});

test("a connection that never opens is reported with its name", async () => {
  const fetcher = async (url) => { if (url.includes("hawk.so")) return { ok: true }; throw Object.assign(new Error("x"), { name: "TimeoutError" }); };
  const reported = await check({ ...env, TARGETS: "https://arcana-sense.ru/api/health" }, fetcher, noWait);
  assert.match(reported[0], /TimeoutError/);
});

test("the envelope names the host, not the path", () => {
  const { init } = envelope(env.ERRORS_DSN, "https://arcana-sense.ru/api/health", "HTTP 503 за 12 мс", 0);
  assert.match(JSON.parse(init.body.split("\n")[2]).exception.values[0].value, /^server\.unreachable: arcana-sense\.ru HTTP 503/);
});
