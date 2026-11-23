import { useEffect } from 'react';
import { isNotifications } from '../native/contracts';
import { useApp } from './AppState';
import { useRemote } from './useRemote';

const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

export function refreshUnread() {
  listeners.forEach(listener => listener());
}

// The number of unread notifications, as the bell on the site shows it.
export function useUnread(): number {
  const { session } = useApp();
  const signedIn = !!session && !session.deletion;
  const remote = useRemote(signedIn ? '/notifications?page_size=1&unread_only=true' : null, isNotifications, { private: true });
  const { recheck } = remote;
  // a tab press asks the server again; as state it re-rendered every copy of the top bar on every press
  useEffect(() => subscribe(recheck), [recheck]);
  return signedIn ? remote.data?.unread_count ?? 0 : 0;
}
