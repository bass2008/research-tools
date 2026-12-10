import { afterEach, beforeEach, expect, it, jest } from '@jest/globals';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { File } from 'expo-file-system';
import { Share } from 'react-native';
import * as Sharing from 'expo-sharing';
import { ReadingActions } from '../../components/ReadingActions';
import { clearPrivateCache, privateDir, readCache, writeCache } from '../../native/cache';
import { ApiError, isRecord } from '../../native/http';

const mockApi = jest.fn<(...args: unknown[]) => Promise<{ url: string }>>();
jest.mock('../../state/AppState', () => ({ useApp: () => ({
  api: mockApi, base: 'https://arcana-sense.com', locale: 'en', connection: { base: 'https://arcana-sense.com', locale: 'en' },
  session: { user: { id: 7 }, token: 'account-token-must-not-reach-storage' },
  t: (_ru: string, en: string) => en,
}) }));
jest.mock('../../components/AppLink', () => ({ useNavigate: () => jest.fn() }));
jest.mock('expo-sharing', () => ({ shareAsync: jest.fn<() => Promise<void>>().mockResolvedValue(undefined) }));

// SDK 58 File.write/move are async; move changes the instance URI. A download
// may leave a partial destination on Android, so model that file separately.
jest.mock('expo-file-system', () => {
  const files = new Map<string, { body: string; modified: number }>();
  const dirs = new Set<string>();
  const events: string[] = [];
  let tick = 0;
  const pathOf = (...parts: (string | { uri: string })[]) => parts.map(p => typeof p === 'string' ? p : p.uri)
    .reduce((base, next) => base.replace(/\/+$/, '') + '/' + next.replace(/^\/+/, ''));
  class File {
    uri: string;
    constructor(...parts: (string | { uri: string })[]) { this.uri = pathOf(...parts); }
    get exists() { return files.has(this.uri); }
    get modificationTime() { return files.get(this.uri)?.modified ?? null; }
    textSync() { const value = files.get(this.uri); if (!value) throw new Error('Missing file'); return value.body; }
    async text() { return this.textSync(); }
    async write(body: string) { files.set(this.uri, { body, modified: ++tick }); }
    delete() { events.push(`delete:${this.uri}`); files.delete(this.uri); }
    open() {
      const body = this.textSync();
      return { readBytesSync: (count: number) => Uint8Array.from(body.slice(0, count), ch => ch.charCodeAt(0)),
        close: () => { events.push('close-handle'); } };
    }
    async move(destination: File, options?: { overwrite?: boolean }) {
      if (!this.exists) throw new Error('Missing source');
      if (destination.exists && !options?.overwrite) throw new Error('Destination exists');
      events.push('move');
      const data = files.get(this.uri)!; files.delete(this.uri); files.set(destination.uri, data);
      this.uri = destination.uri;
    }
    canPreview = jest.fn<() => Promise<boolean>>().mockResolvedValue(true);
    preview = jest.fn<() => Promise<void>>().mockImplementation(async () => { events.push(`preview:${this.uri}`); });
    static downloadFileAsync = jest.fn();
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
    files, events, reset() { files.clear(); dirs.clear(); events.length = 0; tick = 0; },
  } };
});

interface MemoryFiles { files: Map<string, { body: string; modified: number }>; events: string[]; reset(): void }
const fs = jest.requireMock<{ __test: MemoryFiles }>('expo-file-system').__test;
const key = JSON.stringify(['pdf-v1', 'https://arcana-sense.com', 'en', 7, 42]);
const pdfUri = 'file:///documents/private-v1/report-7-42-en.pdf';
const validPdf = '%PDF-1.7\nNew complete report';
const oldPdf = '%PDF-1.7\nPrevious complete report';
const downloads = jest.mocked(File.downloadFileAsync);
const signedUrl = 'https://storage.example.org/report?token=signed-report-token';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(ok => { resolve = ok; });
  return { promise, resolve };
}
async function seedPdf() {
  const dir = privateDir(); dir.create({ idempotent: true, intermediates: true });
  await new File(pdfUri).write(oldPdf);
  await writeCache(key, { uri: pdfUri }, { userId: 7, until: null, readingId: 42 });
}
async function pressPdf() {
  await render(<ReadingActions id={42} unlocked until={null} />);
  await fireEvent.press(screen.getByTestId('reading-pdf'));
}
async function finished() {
  await waitFor(() => expect(screen.getByTestId('reading-pdf').props.accessibilityState.busy).toBe(false));
}
beforeEach(() => {
  fs.reset(); jest.clearAllMocks();
  mockApi.mockResolvedValue({ url: signedUrl });
  downloads.mockImplementation(async (_url, destination) => {
    const file = destination as File; await file.write(validPdf); return file;
  });
});
afterEach(() => { jest.restoreAllMocks(); });
const mockReport = jest.fn();
jest.mock('../../native/errors', () => ({ reportError: (...a: unknown[]) => mockReport(...a) }));

it('storage answers AccessDenied XML instead of the PDF: the person sees «Invalid PDF», Hawk hears not_pdf', async () => {
  downloads.mockImplementation(async (_url, destination) => {
    const file = destination as File; await file.write('<?xml version="1.0"?><Error><Code>AccessDenied</Code></Error>'); return file;
  });
  await pressPdf(); await finished();
  expect(screen.getByRole('alert').props.children).toBe('Invalid PDF');
  expect(mockApi).toHaveBeenCalledTimes(1);
  expect(mockReport.mock.calls.map(([e, code]) => `${(e as Error).message} | ${code}`)).toEqual(['ArcanaPdfFailed not_pdf | pdf']);
});

it('the storage host does not answer the download: a plain text is shown and Hawk hears it', async () => {
  downloads.mockRejectedValue(new Error('java.net.SocketTimeoutException: timeout'));
  await pressPdf(); await finished();
  expect(screen.getByRole('alert').props.children).toBe('The PDF could not be downloaded. Try again.');
  expect(mockReport.mock.calls.map(([e, code]) => `${(e as Error).message} | ${code}`)).toEqual(['ArcanaPdfFailed download | pdf']);
});
