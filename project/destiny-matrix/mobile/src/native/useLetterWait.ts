import { useEffect, useRef } from 'react';
import { useApp } from '../state/AppState';
import { isSession, type Session } from './contracts';
import { ApiError, isRecord } from './http';
import { ShownError, report } from './report';

const WAIT_MS = 3000;
export const waitGoesOn = (cause: unknown) => !(cause instanceof ApiError) || cause.status === 0 || cause.status === 429 || cause.status >= 500;
const isWaitReply = (v: unknown): v is Session | { waiting: true } => isSession(v) || (isRecord(v) && v.waiting === true);

// The screen that sent a sign-in letter (VK ID, registration) asks whether the link was opened — in the browser
// or on another device — and signs in by itself (api/app/letter_wait.py). The key lives only in this screen.
export function useLetterWait(key: string | null, onSession: (session: Session) => Promise<void>): void {
  const { api } = useApp();
  const done = useRef(onSession);
  useEffect(() => { done.current = onSession; });
  useEffect(() => {
    if (!key) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const ask = async (): Promise<void> => {
      if (stopped) return;
      try {
        const reply = await api('/mobile/auth/wait', isWaitReply, { method: 'POST', anonymous: true, body: { wait: key } });
        if (stopped) return;
        if ('token' in reply) {
          // the key is spent once the session is taken: a failure to keep it on the phone ends the wait with its own name
          stopped = true;
          await done.current(reply).catch((cause: unknown) => {
            if (!(cause instanceof ShownError)) report('LetterWaitSignInFailed', cause instanceof ApiError ? `status_${cause.status}` : 'device', 'letter_wait');
          });
          return;
        }
      } catch (cause) {
        // a lost connection, a busy server or a 5xx passes: the link may be opened a minute later (as the site does)
        if (!waitGoesOn(cause)) {
          stopped = true;
          report('LetterWaitStopped', cause instanceof ApiError ? `status_${cause.status}` : 'unknown', 'letter_wait');
          return;
        }
      }
      timer = setTimeout(() => { void ask(); }, WAIT_MS);
    };
    timer = setTimeout(() => { void ask(); }, WAIT_MS);
    return () => { stopped = true; clearTimeout(timer); };
  }, [key, api]);
}
