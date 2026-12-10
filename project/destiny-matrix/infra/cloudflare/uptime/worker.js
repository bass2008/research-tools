// One look a minute at each live domain; a domain that fails twice, 15 s apart, goes to Hawk (the prod project,
// tag app=arcana-uptime). Hawk groups repeats into one issue, so no state is kept here.

const TIMEOUT_MS = 10_000;
const AGAIN_MS = 15_000;

export async function probe(url, fetcher = fetch) {
  const started = Date.now();
  try {
    const answer = await fetcher(url, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { "User-Agent": "arcana-uptime" } });
    return answer.ok ? null : `HTTP ${answer.status} за ${Date.now() - started} мс`;
  } catch (error) {
    return `${error?.name ?? "Error"} за ${Date.now() - started} мс`;
  }
}

export function envelope(dsn, url, problem, now = Date.now()) {
  const { username: key, host, pathname } = new URL(dsn);
  const id = crypto.randomUUID().replaceAll("-", "");
  const event = { event_id: id, timestamp: now / 1000, platform: "javascript", level: "error", environment: "uptime",
    tags: { app: "arcana-uptime", kind: "server.unreachable" },
    exception: { values: [{ type: "ArcanaServerFailure", value: `server.unreachable: ${new URL(url).host} ${problem}` }] } };
  return {
    url: `https://${host}/api/${pathname.replace(/\//g, "") || "0"}/envelope/`,
    init: { method: "POST", body: [JSON.stringify({ event_id: id, sent_at: new Date(now).toISOString() }), JSON.stringify({ type: "event" }), JSON.stringify(event)].join("\n"),
      headers: { "Content-Type": "application/x-sentry-envelope", "X-Sentry-Auth": `Sentry sentry_version=7, sentry_key=${key}, sentry_client=arcana-uptime/1.0` } },
  };
}

export async function check(env, fetcher = fetch, wait = (ms) => new Promise((done) => setTimeout(done, ms))) {
  const reported = [];
  for (const url of env.TARGETS.split(",").map((s) => s.trim()).filter(Boolean)) {
    if (!(await probe(url, fetcher))) continue;
    await wait(AGAIN_MS);
    const problem = await probe(url, fetcher);
    if (!problem) continue;
    const { url: target, init } = envelope(env.ERRORS_DSN, url, problem);
    const answer = await fetcher(target, init);
    if (!answer.ok) console.error(`Hawk не принял событие: ${answer.status}`);
    reported.push(`${url}: ${problem}`);
  }
  return reported;
}

export default {
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(check(env));
  },
};
