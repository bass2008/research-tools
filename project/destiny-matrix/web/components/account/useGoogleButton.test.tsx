import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { challengeFor, CHALLENGE_REFRESH_MS, nonceOf, watchChallenge, type PageState } from "./useGoogleButton";

let hidden = false, back: () => void = () => {};
const page: PageState = { hidden: () => hidden, listen: (fn) => { back = fn; return () => {}; } };
beforeEach(() => { vi.useFakeTimers(); hidden = false; });
afterEach(() => { vi.useRealTimers(); });

function watch(renew: () => boolean) {
  let issued = Date.now();
  return watchChallenge(page, () => issued, () => { if (renew()) issued = Date.now(); });
}
const token = (claims: object) => `h.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.s`;
const challenge = (n: number) => ({ challenge: `c${n}`, nonce: `n${n}`, client_id: "x.apps.googleusercontent.com" });

it("renews before the server's 5 minutes run out — in front, behind another window or in a background tab", () => {
  for (const state of [false, true]) {
    hidden = state;
    const renew = vi.fn(() => true);
    const stop = watch(renew);
    vi.advanceTimersByTime(CHALLENGE_REFRESH_MS - 1);
    expect(renew).not.toHaveBeenCalled();
    vi.advanceTimersByTime(15_000);
    expect(renew).toHaveBeenCalledOnce();
    stop();
  }
});

it("a page coming back renews at once (audit 24.11 R1)", () => {
  const renew = vi.fn(() => true);
  watch(renew);
  hidden = true;
  vi.setSystemTime(Date.now() + CHALLENGE_REFRESH_MS);
  hidden = false;
  back();
  expect(renew).toHaveBeenCalledOnce();
});

it("a renewal lost to the network is retried on the next tick, not 3 minutes later (audit 24.11 T3)", () => {
  let online = false;
  const renew = vi.fn(() => online);
  watch(renew);
  vi.advanceTimersByTime(CHALLENGE_REFRESH_MS);
  expect(renew).toHaveBeenCalledTimes(1);
  online = true;
  vi.advanceTimersByTime(15_000);
  expect(renew).toHaveBeenCalledTimes(2);
  vi.advanceTimersByTime(15_000);
  expect(renew).toHaveBeenCalledTimes(2);
});

it("Google's answer goes with the challenge whose nonce it carries, even after a renewal", () => {
  const recent = [challenge(3), challenge(2), challenge(1)];
  expect(nonceOf(token({ nonce: "n2" }))).toBe("n2");
  expect(challengeFor(recent, token({ nonce: "n2" }))?.challenge).toBe("c2");
  expect(challengeFor(recent, token({ nonce: "unknown" }))?.challenge).toBe("c3");
  expect(challengeFor(recent, "not-a-token")?.challenge).toBe("c3");
  expect(nonceOf("a.b")).toBeNull();
});
