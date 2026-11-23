import { useEffect, useRef } from 'react';
import { useApp } from '../state/AppState';
import { isSession, type Session } from './contracts';
import { isRecord } from './http';

const WAIT_MS = 3000;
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
        if ('token' in reply) { stopped = true; await done.current(reply); return; }
      } catch {
        stopped = true;
        return;
      }
      timer = setTimeout(() => { void ask(); }, WAIT_MS);
    };
    timer = setTimeout(() => { void ask(); }, WAIT_MS);
    return () => { stopped = true; clearTimeout(timer); };
  }, [key, api]);
}
