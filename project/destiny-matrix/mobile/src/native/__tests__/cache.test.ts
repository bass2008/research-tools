import { afterEach, beforeEach, expect, it, jest } from '@jest/globals';
import { File } from 'expo-file-system';
import { cacheGeneration, clearPrivateCache, dropCache, privateDir, readCache, revokePrivateAccess, writeCache } from '../cache';
import { readReaderPosition, readerPosition, saveReaderPosition } from '../readerPosition';
import { createDayJournal, dayStreak, pastDays, streakLabel } from '../dayJournal';

// The native file layer is modeled as persistent files, so the tests exercise the
// serialized grants, file-name collisions and a write finishing after logout.
jest.mock('expo-file-system', () => {
  const files = new Map<string, { body: string; modified: number }>();
  const dirs = new Set<string>();
  let tick = 0;
  let gate: Promise<void> | null = null;
  let release: (() => void) | null = null;
  const pathOf = (...parts: (string | { uri: string })[]) => parts.map(p => typeof p === 'string' ? p : p.uri)
    .reduce((base, next) => base.replace(/\/+$/, '') + '/' + next.replace(/^\/+/, ''));
  class File {
    uri: string;
    constructor(...parts: (string | { uri: string })[]) { this.uri = pathOf(...parts); }
    get exists() { return files.has(this.uri); }
    get modificationTime() { return files.get(this.uri)?.modified ?? null; }
    textSync() { const value = files.get(this.uri); if (!value) throw new Error('Missing file'); return value.body; }
    async text() { return this.textSync(); }
    async write(body: string) { if (gate) await gate; files.set(this.uri, { body, modified: ++tick }); }
    async move(to: File) {
      const value = files.get(this.uri);
      if (!value) throw new Error('Missing file');
      files.set(to.uri, value); files.delete(this.uri); this.uri = to.uri;
    }
    delete() { files.delete(this.uri); }
  }
  class Directory {
    uri: string;
    constructor(...parts: (string | { uri: string })[]) { this.uri = pathOf(...parts).replace(/\/+$/, '') + '/'; }
    get exists() { return dirs.has(this.uri); }
    create() { dirs.add(this.uri); }
    list() { return [...files.keys()].filter(k => k.startsWith(this.uri)).map(k => new File(k)); }
    delete() { for (const key of files.keys()) if (key.startsWith(this.uri)) files.delete(key); dirs.delete(this.uri); }
  }
  return { File, Directory, Paths: { document: 'file:///documents' }, __test: {
    files,
    reset() { files.clear(); dirs.clear(); tick = 0; gate = null; release = null; },
    pauseWrites() { gate = new Promise<void>(resolve => { release = resolve; }); },
    resumeWrites() { release?.(); gate = null; release = null; },
  } };
});

interface MemoryFiles {
  files: Map<string, { body: string; modified: number }>;
  reset(): void; pauseWrites(): void; resumeWrites(): void;
}
const fs = jest.requireMock<{ __test: MemoryFiles }>('expo-file-system').__test;
const isText = (value: unknown): value is string => typeof value === 'string';
const now = Date.parse('2026-11-08T10:00:00Z');
beforeEach(() => { fs.reset(); jest.spyOn(Date, 'now').mockReturnValue(now); });
afterEach(() => { jest.restoreAllMocks(); });

it('partitions chapter metadata by account/server/reading and keeps guest dates private', async () => {
  const owner = readerPosition('reading:42', { userId: 7, base: 'https://one.test' })!;
  await saveReaderPosition(owner, 'comfort');
  await expect(readReaderPosition(owner)).resolves.toBe('comfort');
  for (const other of [readerPosition('reading:42', { userId: 8, base: 'https://one.test' }),
    readerPosition('reading:42', { userId: 7, base: 'https://two.test' }),
    readerPosition('reading:43', { userId: 7, base: 'https://one.test' }),
    readerPosition('reading:42', { base: 'https://one.test' })]) {
    await expect(readReaderPosition(other)).resolves.toBeNull();
  }
  await saveReaderPosition(readerPosition('guest-date', {}), 'character');
  const saved = [...fs.files.entries()];
  expect(saved).toHaveLength(2);
  expect(saved.every(([path]) => path.startsWith(privateDir().uri))).toBe(true);
  expect(saved.map(([, file]) => JSON.parse(file.body).value)).toEqual([{ chapter: 'comfort' }, { chapter: 'character' }]);
});

it('clears private chapter positions on logout/deletion and rejects in-flight saves, while a guest sample survives', async () => {
  const sample = readerPosition('automatic-demo-v1', {}, true)!;
  await saveReaderPosition(sample, 'rest');
  const personal = readerPosition('reading:42', { userId: 7 })!;
  await saveReaderPosition(personal, 'comfort');
  fs.pauseWrites();
  const pending = saveReaderPosition(personal, 'character');
  clearPrivateCache(); fs.resumeWrites(); await pending;
  await expect(readReaderPosition(readerPosition('reading:42', { userId: 7 }))).resolves.toBeNull();
  await expect(readReaderPosition(readerPosition('automatic-demo-v1', {}, true))).resolves.toBe('rest');
  expect(readerPosition('reading:42', { userId: 7, deleting: true })).toBeNull();
  await saveReaderPosition(personal, 'years');
  expect([...fs.files.values()].map(file => JSON.parse(file.body).value)).toEqual([{ chapter: 'rest' }]);
});

it('returns a purchased report only to its owner, never to a guest or a different account', async () => {
  await writeCache('reading:42', 'private reading', { userId: 7, until: null });
  await expect(readCache('reading:42', isText, 7)).resolves.toBe('private reading');
  await expect(readCache('reading:42', isText)).resolves.toBeNull();
  await expect(readCache('reading:42', isText, 8)).resolves.toBeNull();
});

it.each(['2026-11-08T09:59:59Z', '2026-11-08T10:00:00Z', 'not-a-date'])('does not reuse subscription content after an expired or invalid grant: %s', async until => {
  await writeCache('subscription-reading', 'full text', { userId: 7, until });
  await expect(readCache('subscription-reading', isText, 7)).resolves.toBeNull();
  expect(fs.files.size).toBe(0);
});

it('permits an unexpired subscription and denies it when that same saved grant expires', async () => {
  await writeCache('subscription-reading', 'full text', { userId: 7, until: '2026-11-08T10:01:00Z' });
  await expect(readCache('subscription-reading', isText, 7)).resolves.toBe('full text');
  jest.spyOn(Date, 'now').mockReturnValue(now + 60000);
  await expect(readCache('subscription-reading', isText, 7)).resolves.toBeNull();
});

it('clears private files on logout while keeping public articles available offline', async () => {
  await writeCache('article:5', 'public article');
  await writeCache('reading:42', 'private reading', { userId: 7, until: null });
  const before = cacheGeneration();
  clearPrivateCache();
  expect(cacheGeneration()).toBeGreaterThan(before);
  await expect(readCache('reading:42', isText, 7)).resolves.toBeNull();
  await expect(readCache('article:5', isText, 8)).resolves.toBe('public article');
});

it('does not resurrect an account cache from a request started before logout', async () => {
  const started = cacheGeneration();
  clearPrivateCache();
  await writeCache('reading:42', 'late response', { userId: 7, until: null }, started);
  expect(fs.files.size).toBe(0);
});

it('removes a private write that completes while logout is deleting files', async () => {
  const started = cacheGeneration();
  fs.pauseWrites();
  const pending = writeCache('reading:42', 'late disk write', { userId: 7, until: null }, started);
  clearPrivateCache();
  fs.resumeWrites();
  await pending;
  await expect(readCache('reading:42', isText, 7)).resolves.toBeNull();
  expect(fs.files.size).toBe(0);
});

it('checks the complete stored key even when two keys have the same file-name hash', async () => {
  // These two distinct keys collide in the current 32-bit FNV file-name scheme.
  const a = 'report:2963u1:private', b = 'report:14uxs7h:private';
  await writeCache(a, 'first report', { userId: 7, until: null });
  await writeCache(b, 'other report', { userId: 7, until: null });
  expect(fs.files.size).toBe(1);
  await expect(readCache(a, isText, 7)).resolves.toBeNull();
});

it('treats an incompatible saved response or broken JSON as a cache miss', async () => {
  await writeCache('bad-shape', { private: 'object instead of text' });
  await expect(readCache('bad-shape', isText)).resolves.toBeNull();
  await writeCache('broken-json', 'text');
  const saved = [...fs.files.values()][0];
  saved.body = '{truncated';
  await expect(readCache('broken-json', isText)).resolves.toBeNull();
});

it('drops both public and private copies after an explicit access denial', async () => {
  await writeCache('reading:42', 'preview');
  await writeCache('reading:42', 'full reading', { userId: 7, until: null });
  dropCache('reading:42');
  await expect(readCache('reading:42', isText, 7)).resolves.toBeNull();
  expect(fs.files.size).toBe(0);
});

it('removes a refunded reading and its PDF when the native directory URI ends in a slash', async () => {
  const dir = privateDir(); dir.create({ idempotent: true, intermediates: true });
  expect(dir.uri.endsWith('/')).toBe(true);
  const pdf = new File(dir, 'report-7-42-en.pdf');
  await pdf.write('%PDF-private');
  await writeCache('pdf:7:42', { uri: pdf.uri }, { userId: 7, until: null, readingId: 42 });
  await writeCache('reading:7:42', 'refunded text', { userId: 7, until: null, readingId: 42 });
  await writeCache('reading:7:43', 'other purchase', { userId: 7, until: null, readingId: 43 });
  await writeCache('reading:8:42', 'other account', { userId: 8, until: null, readingId: 42 });
  const before = cacheGeneration();
  revokePrivateAccess(7, 42);
  expect(cacheGeneration()).toBeGreaterThan(before);
  expect(pdf.exists).toBe(false);
  expect([...fs.files.values()].some(entry => entry.body.includes(pdf.uri))).toBe(false);
  await expect(readCache('reading:7:42', isText, 7)).resolves.toBeNull();
  await expect(readCache('reading:7:43', isText, 7)).resolves.toBe('other purchase');
  await expect(readCache('reading:8:42', isText, 8)).resolves.toBe('other account');
  await writeCache('late-refunded-reading', 'late text', { userId: 7, until: null, readingId: 42 }, before);
  await expect(readCache('late-refunded-reading', isText, 7)).resolves.toBeNull();
});

it('removes subscription and legacy grants on subscription revocation while preserving permanent purchases', async () => {
  await writeCache('subscription', 'subscription text', { userId: 7, until: '2026-12-01T00:00:00Z', readingId: 42 });
  await writeCache('legacy', 'unknown ownership scope', { userId: 7, until: null });
  await writeCache('permanent', 'purchased forever', { userId: 7, until: null, readingId: 43 });
  revokePrivateAccess(7, null);
  await expect(readCache('subscription', isText, 7)).resolves.toBeNull();
  await expect(readCache('legacy', isText, 7)).resolves.toBeNull();
  await expect(readCache('permanent', isText, 7)).resolves.toBe('purchased forever');
});

it('does not delete a file outside the private directory when removing its revoked metadata', async () => {
  const outside = new File('file:///documents/private-v1-neighbor/report.pdf');
  await outside.write('%PDF-outside');
  await writeCache('misplaced-pdf', { uri: outside.uri }, { userId: 7, until: null, readingId: 42 });
  revokePrivateAccess(7, 42);
  expect(outside.exists).toBe(true);
  expect(fs.files.size).toBe(1);
});

it('keeps notes by calendar date, including long Unicode text, after reopening the journal', async () => {
  const journal = createDayJournal('1987-06-14');
  const note = 'Сегодня откликнулось спокойствие 🌿. '.repeat(100);
  await journal.visit('2026-11-10', 8);
  await journal.saveNote('2026-11-10', 8, note);
  await journal.visit('2026-11-11', 10);
  await journal.saveNote('2026-11-11', 10, 'Второй день');
  const reopened = createDayJournal('1987-06-14');
  await reopened.load();
  expect(reopened.getSnapshot().days).toEqual([
    { date: '2026-11-11', arcanum: 10, note: 'Второй день' },
    { date: '2026-11-10', arcanum: 8, note },
  ]);
  await reopened.saveNote('2026-11-10', 8, '');
  expect(reopened.getSnapshot().days[1].note).toBe('');
});

it('records a visit once, preserves its card and note, and lists only past visits newest first', async () => {
  const journal = createDayJournal('1987-06-14');
  await Promise.all([
    journal.visit('2026-11-10', 8), journal.saveNote('2026-11-10', 8, 'Заметка'),
    journal.visit('2026-11-08', 4), journal.visit('2026-11-10', 9), journal.visit('2026-11-11', 10),
  ]);
  expect(pastDays(journal.getSnapshot().days, '2026-11-11')).toEqual([
    { date: '2026-11-10', arcanum: 8, note: 'Заметка' }, { date: '2026-11-08', arcanum: 4, note: '' },
  ]);
  expect(pastDays(journal.getSnapshot().days, '2026-11-08')).toEqual([]);
});

it('switches my birth date without showing or deleting the previous diary or streak', async () => {
  const first = createDayJournal('1987-06-14');
  await first.visit('2026-11-09', 6);
  await first.saveNote('2026-11-10', 8, 'Моя заметка');
  const second = createDayJournal('1990-01-01');
  await second.load();
  expect(second.getSnapshot().days).toEqual([]);
  expect(dayStreak(second.getSnapshot().days, '2026-11-10')).toBe(0);
  await second.visit('2026-11-10', 15);
  const original = createDayJournal('1987-06-14');
  await original.load();
  expect(dayStreak(original.getSnapshot().days, '2026-11-10')).toBe(2);
  expect(original.getSnapshot().days[0].note).toBe('Моя заметка');
});

it('keeps the device journal through cache eviction and logout', async () => {
  const journal = createDayJournal('1987-06-14');
  await journal.saveNote('2026-11-10', 8, 'Останется');
  for (let i = 0; i < 105; i++) await writeCache(`article-${i}`, 'article');
  clearPrivateCache();
  const reopened = createDayJournal('1987-06-14');
  await reopened.load();
  expect(reopened.getSnapshot().days[0].note).toBe('Останется');
});

it('keeps the last saved note when a write fails and allows a retry', async () => {
  const journal = createDayJournal('1987-06-14');
  await journal.saveNote('2026-11-10', 8, 'Сохранено');
  jest.spyOn(File.prototype, 'write').mockRejectedValueOnce(new Error('No space'));
  await expect(journal.saveNote('2026-11-10', 8, 'Новая заметка')).rejects.toThrow();
  const reopened = createDayJournal('1987-06-14');
  await reopened.load();
  expect(reopened.getSnapshot().days[0].note).toBe('Сохранено');
  expect(journal.getSnapshot().error).toBe('write');
  await journal.saveNote('2026-11-10', 8, 'Новая заметка');
  expect(journal.getSnapshot().error).toBeNull();
});

it('does not overwrite unreadable diary data with an empty journal', async () => {
  const journal = createDayJournal('1987-06-14');
  await journal.visit('2026-11-10', 8);
  const file = [...fs.files.values()][0];
  file.body = '{broken';
  const reopened = createDayJournal('1987-06-14');
  await expect(reopened.visit('2026-11-11', 10)).rejects.toThrow();
  expect(reopened.getSnapshot().error).toBe('read');
  expect(file.body).toBe('{broken');
});

it.each([
  [['2026-11-09', '2026-11-10'], '2026-11-10', 2],
  [['2026-11-08', '2026-11-10'], '2026-11-10', 1],
  [['2026-11-09', '2026-11-10'], '2026-11-12', 0],
  [['2026-12-31', '2027-01-01'], '2027-01-01', 2],
  [['2028-02-28', '2028-02-29', '2028-03-01'], '2028-03-01', 3],
  [['2026-03-28', '2026-03-29', '2026-03-30'], '2026-03-30', 3],
  [['2026-11-09', '2026-11-10', '2026-11-11'], '2026-11-10', 2],
] as [string[], string, number][])('counts calendar-day streaks: %j at %s', (dates, today, expected) => {
  expect(dayStreak(dates.map(date => ({ date, arcanum: 8, note: '' })), today)).toBe(expected);
});

it('uses Russian day endings and English streak copy', () => {
  expect([2, 5, 11, 21, 22, 111].map(n => streakLabel(n, 'ru'))).toEqual([
    '2 дня подряд', '5 дней подряд', '11 дней подряд', '21 день подряд', '22 дня подряд', '111 дней подряд',
  ]);
  expect(streakLabel(2, 'en')).toBe('2 days in a row');
});
