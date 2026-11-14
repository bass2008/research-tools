export interface DailySelection { dateKey: string; arcanum: number }

const digits = (n: number) => String(n).split('').reduce((sum, c) => sum + Number(c), 0);
const fold = (n: number) => { while (n > 22) n = digits(n); return n; };

/** The general energy of the local date, one for everyone: the centre of the chart built from the date alone
 *  (same as generalDay in lib/yearMatrix; kept import-free for the native-timezone test). */
export function selectionForDate(now: Date): DailySelection {
  const year = now.getFullYear(), month = now.getMonth(), day = now.getDate();
  const a = fold(day), b = fold(month + 1), c = fold(digits(year)), d = fold(a + b + c);
  return { dateKey: `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`, arcanum: fold(a + b + c + d) };
}

export function millisecondsUntilTomorrow(now: Date): number {
  // Calendar construction respects a 23/25-hour day at daylight-saving transitions.
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return Math.max(1, next.getTime() - now.getTime() + 25);
}

export function dailyDateLabel(dateKey: string, locale: 'ru' | 'en'): string {
  const [year, month, day] = dateKey.split('-').map(Number);
  return new Date(year, month - 1, day, 12).toLocaleDateString(locale === 'ru' ? 'ru-RU' : 'en-GB', { day: 'numeric', month: 'long' });
}
