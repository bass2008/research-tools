import { useEffect, useMemo, useState } from 'react';
import { todayCards } from '@/lib/today/cards';
import type { TodayData } from '@/lib/today/data';
import { pairCards } from '@/lib/today/pairCards';
import { useApp } from '../../state/AppState';
import { record } from '../../native/http';

const isCorpus = (v: unknown): v is TodayData => record(v) && record(v.arcana);

// The corpus is the same for everyone and changes only with a release: fetched once per language
// for the whole session, not on every day switch.
const corpora = new Map<string, Promise<TodayData | null>>();
export function useTodayCorpus(locale: string) {
  const { api } = useApp();
  const [data, setData] = useState<TodayData | null>(null);
  useEffect(() => {
    let live = true;
    let request = corpora.get(locale);
    if (!request) {
      request = api(`/today?lang=${locale}`, isCorpus, { anonymous: true }).catch(() => /* quiet: the request reports itself; the screen falls back to the bundled texts */ null);
      corpora.set(locale, request);
    }
    void request.then(value => { if (!value) corpora.delete(locale); if (live) setData(value); });
    return () => { live = false; };
  }, [api, locale]);
  return data;
}

// the cards of «Сегодня» with their texts, the same the site shows
export function useCards() {
  const { locale } = useApp();
  const corpus = useTodayCorpus(locale);
  return useMemo(() => ({ cards: todayCards(locale, corpus), pair: pairCards(locale, corpus), corpus }), [locale, corpus]);
}
