import { useEffect } from 'react';

// What the «Матрица» and «Пара» tabs show right now, exactly as the cabinet would open it. Opening that same reading
// only goes back to its tab: going there by address rebuilt the page with all its charts (200–300 ms frames).
type Tab = 'matrix' | 'pair';
const shown: Partial<Record<Tab, string>> = {};
export const shownOnTab = (tab: Tab) => shown[tab];
export const matrixShown = (id: number | string) => `reading:${id}`;
export const pairShown = (a: string, b: string, first?: string, name?: string) => JSON.stringify([a, b, first || '', name || '']);

export function useShownOnTab(tab: Tab, what: string | null) {
  useEffect(() => {
    if (!what) return;
    shown[tab] = what;
    return () => { if (shown[tab] === what) delete shown[tab]; };
  }, [tab, what]);
}
