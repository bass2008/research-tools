import { useEffect, useSyncExternalStore } from 'react';
import { dayJournal } from '../native/dayJournal';

export function useDayJournal(birth: string) {
  const journal = dayJournal(birth);
  const snapshot = useSyncExternalStore(journal.subscribe, journal.getSnapshot, journal.getSnapshot);
  useEffect(() => { void journal.load().catch(() => { /* quiet: the journal shows its own error */ }); }, [journal]);
  return { journal, ...snapshot };
}
