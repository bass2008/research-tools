import { readDeviceData, writeDeviceData } from './cache';

export interface DayEntry { date: string; arcanum: number; note: string }
export interface DayJournal { version: 1; days: DayEntry[] }
export interface JournalSnapshot {
  days: DayEntry[];
  ready: boolean;
  error: 'read' | 'write' | null;
}
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const isJournal = (value: unknown): value is DayJournal => {
  if (!value || typeof value !== 'object') return false;
  const journal = value as DayJournal;
  return journal.version === 1 && Array.isArray(journal.days) && journal.days.every(day =>
    day && typeof day.date === 'string' && datePattern.test(day.date) &&
    Number.isInteger(day.arcanum) && day.arcanum >= 1 && day.arcanum <= 22 && typeof day.note === 'string');
};

export function createDayJournal(birth: string) {
  const key = `arcana.days.v1.${birth}`;
  let snapshot: JournalSnapshot = { days: [], ready: false, error: null };
  const listeners = new Set<() => void>();
  let queue: Promise<void> = Promise.resolve();
  const publish = (next: JournalSnapshot) => {
    snapshot = next;
    listeners.forEach(listener => listener());
  };
  const load = async () => {
    if (snapshot.ready) return;
    try {
      const journal = await readDeviceData(key, isJournal);
      publish({ days: journal?.days ?? [], ready: true, error: null });
    } catch {
      publish({ ...snapshot, error: 'read' });
      throw new Error('Journal unavailable');
    }
  };
  const enqueue = (action: () => Promise<void>) => {
    const result = queue.then(action);
    queue = result.catch(() => { /* quiet: the caller gets the action's own error */ });
    return result;
  };
  const update = (date: string, arcanum: number, note?: string) => enqueue(async () => {
    await load();
    const previous = snapshot.days.find(day => day.date === date);
    if (previous && (note === undefined || previous.note === note)) return;
    const entry: DayEntry = previous ? { ...previous, note: note ?? previous.note }
      : { date, arcanum, note: note ?? '' };
    const days = [...snapshot.days.filter(day => day.date !== date), entry]
      .sort((a, b) => b.date.localeCompare(a.date));
    try {
      await writeDeviceData(key, { version: 1, days } satisfies DayJournal);
      publish({ days, ready: true, error: null });
    } catch {
      publish({ ...snapshot, error: 'write' });
      throw new Error('Journal write failed');
    }
  });
  return {
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    load: () => enqueue(load),
    visit: (date: string, arcanum: number) => update(date, arcanum),
    saveNote: (date: string, arcanum: number, note: string) => update(date, arcanum, note),
  };
}

const journals = new Map<string, ReturnType<typeof createDayJournal>>();
export function dayJournal(birth: string) {
  let journal = journals.get(birth);
  if (!journal) { journal = createDayJournal(birth); journals.set(birth, journal); }
  return journal;
}

export function pastDays(days: DayEntry[], today: string) {
  return days.filter(day => day.date < today).sort((a, b) => b.date.localeCompare(a.date));
}

export function dayStreak(days: DayEntry[], today: string) {
  const dates = new Set(days.map(day => day.date));
  const [y, m, d] = today.split('-').map(Number);
  const cursor = new Date(Date.UTC(y, m - 1, d));
  let count = 0;
  while (dates.has(cursor.toISOString().slice(0, 10))) {
    count++;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  return count;
}

export function streakLabel(count: number, locale: 'ru' | 'en') {
  if (locale === 'en') return `${count} days in a row`;
  const tens = count % 100, units = count % 10;
  const word = tens >= 11 && tens <= 14 ? 'дней' : units === 1 ? 'день' : units >= 2 && units <= 4 ? 'дня' : 'дней';
  return `${count} ${word} подряд`;
}
