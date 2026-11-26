"use client";

import { useEffect, useRef, useState } from "react";
import type { GoogleAuthChallenge } from "@/lib/api";
import type { Lang } from "@/lib/i18n/lang";
import { googleIdentity, renderGoogleButton } from "@/lib/googleIdentity";

// The server keeps a challenge 5 minutes (api CHALLENGE_SECONDS); a page renews it after 3.
export const CHALLENGE_REFRESH_MS = 3 * 60_000;
const TICK_MS = 15_000;

export interface PageState {
  hidden: () => boolean;
  /** subscribe to «the page is back» (visibility, focus); returns the unsubscribe */
  listen: (back: () => void) => () => void;
}

// Renews on a timer (a background tab's timer still runs about once a minute) and at once when the page comes back.
// The issue time moves only with a new challenge, so a renewal lost to the network is retried on the next tick.
export function watchChallenge(page: PageState, issuedAt: () => number, renew: () => void): () => void {
  const due = () => Date.now() - issuedAt() >= CHALLENGE_REFRESH_MS;
  const timer = setInterval(() => { if (due()) renew(); }, TICK_MS);
  const stop = page.listen(() => { if (!page.hidden() && due()) renew(); });
  return () => { clearInterval(timer); stop(); };
}

export function nonceOf(credential: string): string | null {
  try {
    const part = credential.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const claims: unknown = JSON.parse(atob(part.padEnd(Math.ceil(part.length / 4) * 4, "=")));
    const nonce = claims && typeof claims === "object" ? (claims as { nonce?: unknown }).nonce : null;
    return typeof nonce === "string" ? nonce : null;
  } catch {
    return null;
  }
}

// Google's answer carries the nonce its window was opened with: the page may have renewed the challenge meanwhile.
export function challengeFor(recent: GoogleAuthChallenge[], credential: string): GoogleAuthChallenge | undefined {
  const nonce = nonceOf(credential);
  return recent.find((challenge) => challenge.nonce === nonce) ?? recent[0];
}

const browserPage: PageState = {
  hidden: () => document.visibilityState === "hidden",
  listen: (back) => {
    document.addEventListener("visibilitychange", back);
    window.addEventListener("focus", back);
    return () => { document.removeEventListener("visibilitychange", back); window.removeEventListener("focus", back); };
  },
};

interface Options {
  locale: Lang;
  mode: "login" | "register" | "link";
  /** keep a challenge and the official button */
  active: boolean;
  issue: () => Promise<GoogleAuthChallenge>;
  onCredential: (credential: string, challenge: string) => void;
  onFailure: (reason: "issue" | "script") => void;
}

// The official GIS button of the sign-in form and of «Способы входа»: one challenge kept fresh, the answer matched to
// the challenge it was given for. The component only says what to do with the credential.
export function useGoogleButton(options: Options) {
  const element = useRef<HTMLDivElement>(null);
  const [challenge, setChallenge] = useState<GoogleAuthChallenge | null>(null);
  const [scriptReady, setScriptReady] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const recent = useRef<GoogleAuthChallenge[]>([]);
  const issued = useRef(0);
  const renewing = useRef(false);
  const mounted = useRef(true);
  const latest = useRef(options);
  useEffect(() => { latest.current = options; });
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  const keep = (next: GoogleAuthChallenge) => {
    issued.current = Date.now();
    recent.current = [next, ...recent.current].slice(0, 3);
    setChallenge(next);
  };

  useEffect(() => {
    if (!options.active) { recent.current = []; setChallenge(null); return; }
    let stopped = false;
    latest.current.issue().then((next) => { if (!stopped) keep(next); },
      () => { if (!stopped) latest.current.onFailure("issue"); });
    return () => { stopped = true; };
  }, [options.active, attempt]);

  const live = challenge !== null;
  useEffect(() => {
    if (!live) return;
    return watchChallenge(browserPage, () => issued.current, () => {
      if (renewing.current) return;
      renewing.current = true;
      latest.current.issue().then((next) => { if (mounted.current) keep(next); }, () => { /* retried on the next tick */ })
        .finally(() => { renewing.current = false; });
    });
  }, [live]);

  useEffect(() => {
    const box = element.current;
    if (!challenge || !scriptReady || !box) return;
    const identity = googleIdentity();
    if (!identity) { latest.current.onFailure("script"); return; }
    try {
      renderGoogleButton(identity, box, challenge, options.locale, options.mode, (response) => {
        // closing Google's window brings no credential and changes nothing
        if (!mounted.current || !response?.credential) return;
        const match = challengeFor(recent.current, response.credential);
        if (match) latest.current.onCredential(response.credential, match.challenge);
      });
    } catch {
      latest.current.onFailure("script");
    }
    return () => { box.replaceChildren(); };
  }, [challenge, scriptReady, options.locale, options.mode]);

  return {
    element,
    ready: () => setScriptReady(true),
    /** drop the challenges (spent or refused) and take a new one */
    reset: () => { recent.current = []; setChallenge(null); setAttempt((n) => n + 1); },
  };
}
