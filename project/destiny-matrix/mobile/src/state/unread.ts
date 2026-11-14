import { useEffect, useSyncExternalStore } from 'react';
import { isNotifications } from '../native/contracts';
import { useApp } from './AppState';
import { useRemote } from './useRemote';

let revision = 0;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

export function refreshUnread() {
  revision += 1;
  listeners.forEach(listener => listener());
}

// The number of unread notifications, as the bell on the site shows it.
export function useUnread(): number {
  const { session } = useApp();
  const signedIn = !!session && !session.deletion;
  const turn = useSyncExternalStore(subscribe, () => revision);
  const remote = useRemote(signedIn ? '/notifications?page_size=1&unread_only=true' : null, isNotifications, { private: true });
  const { reload } = remote;
  useEffect(() => { if (turn) reload(); }, [turn, reload]);
  return signedIn ? remote.data?.unread_count ?? 0 : 0;
}
