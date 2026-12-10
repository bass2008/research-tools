import { Directory, File, Paths } from 'expo-file-system';
import { deleteAsync, getInfoAsync, readDirectoryAsync } from 'expo-file-system/legacy';
import type { Guard } from './http';

export interface Grant { userId: number; until: string | null; readingId?: number }
export interface Entry { key: string; value: unknown; storedAt: number; grant?: Grant }
export function usable(entry: Entry, key: string, userId: number | undefined, now = Date.now()): boolean {
  if (entry.key !== key) return false;
  return !entry.grant || (entry.grant.userId === userId &&
    (entry.grant.until === null || Date.parse(entry.grant.until) > now));
}
const publicDir = () => new Directory(Paths.document, 'public-v1');
export const privateDir = () => new Directory(Paths.document, 'private-v1');
let generation = 0;
export function cacheGeneration() { return generation; }

// Device-owned writing is permanent, independent of account caches and their eviction.
function deviceFile(key: string) {
  const dir = new Directory(Paths.document, 'device-v1');
  dir.create({ idempotent: true, intermediates: true });
  return new File(dir, `${encodeURIComponent(key)}.json`);
}
export async function readDeviceData<T>(key: string, guard: Guard<T>): Promise<T | null> {
  const f = deviceFile(key);
  if (!f.exists) return null;
  const value: unknown = JSON.parse(await f.text());
  if (!guard(value)) throw new Error('Invalid device data');
  return value;
}
export async function writeDeviceData(key: string, value: unknown) {
  const f = deviceFile(key);
  const pending = new File(`${f.uri}.pending`);
  await pending.write(JSON.stringify(value));
  await pending.move(f, { overwrite: true });
}
function name(key: string) {
  let hash = 2166136261;
  for (let i = 0; i < key.length; i++) hash = Math.imul(hash ^ key.charCodeAt(i), 16777619);
  return `${hash >>> 0}.json`;
}
function file(key: string, privateData: boolean) {
  const dir = privateData ? privateDir() : publicDir();
  dir.create({ idempotent: true, intermediates: true });
  return new File(dir, name(key));
}
export async function readCache<T>(key: string, guard: Guard<T>, userId?: number): Promise<T | null> {
  for (const privateData of userId ? [true, false] : [false]) {
    try {
      const f = file(key, privateData);
      if (!f.exists) continue;
      const entry = JSON.parse(await f.text()) as Entry;
      if (usable(entry, key, userId) && guard(entry.value)) return entry.value;
      f.delete();
    } catch { /* quiet: A corrupted cache is a miss, never an authorization source. */ }
  }
  return null;
}
export async function writeCache(key: string, value: unknown, grant?: Grant, epoch = generation) {
  if (grant && epoch !== generation) return;
  try {
    const f = file(key, !!grant);
    const serialized = JSON.stringify({ key, value, grant, storedAt: Date.now() });
    if (serialized.length > 3_000_000) return;
    await f.write(serialized);
    // Logout while a write was in flight cannot recreate another account's cache.
    if (grant && epoch !== generation && f.exists) f.delete();
    schedulePrune(!!grant);
  } catch { /* quiet: No space or inaccessible storage: reading still works online. */ }
}

// Listing and stat-ing every cached file is synchronous in the File API: it held the JS thread for ~70 ms after each
// write (a tap there waited). The legacy calls do it on a native thread; JS only gathers the answers.
const lastPrune = { private: 0, public: 0 };
function schedulePrune(privateData: boolean) {
  const kind = privateData ? 'private' : 'public';
  if (Date.now() - lastPrune[kind] < 60_000) return;
  lastPrune[kind] = Date.now();
  setTimeout(() => {
    void (async () => {
      const dir = (privateData ? privateDir() : publicDir()).uri.replace(/\/*$/, '/');
      const names = await readDirectoryAsync(dir);
      const files = (await Promise.all(names.map(async name => ({ uri: dir + name, info: await getInfoAsync(dir + name) }))))
        .filter(({ info }) => info.exists && !info.isDirectory)
        .sort((a, b) => (b.info.exists ? b.info.modificationTime : 0) - (a.info.exists ? a.info.modificationTime : 0));
      await Promise.all(files.slice(100).map(({ uri }) => deleteAsync(uri, { idempotent: true })));
    })().catch(() => { /* quiet: Pruning is best effort. */ });
  }, 2500);
}
export function dropCache(key: string) {
  for (const priv of [true, false]) { try { const f = file(key, priv); if (f.exists) f.delete(); } catch { /* quiet: removal of a cache file */ } }
}
export function clearPrivateCache() {
  generation++;
  const dir = privateDir();
  if (dir.exists) dir.delete();
}

/** A confirmed refund/expiry invalidates affected text and internal PDFs immediately. */
export function revokePrivateAccess(userId: number, readingId: number | null) {
  generation++;
  const dir = privateDir();
  if (!dir.exists) return;
  for (const f of dir.list()) {
    if (!(f instanceof File) || !f.uri.endsWith('.json')) continue;
    try {
      const entry = JSON.parse(f.textSync()) as Entry;
      if (entry.grant?.userId !== userId) continue;
      const affected = entry.grant.readingId === undefined || (readingId === null ? entry.grant.until !== null : entry.grant.readingId === readingId);
      if (!affected) continue;
      if (typeof entry.value === 'object' && entry.value !== null && 'uri' in entry.value && typeof entry.value.uri === 'string' && entry.value.uri.startsWith(dir.uri.replace(/\/+$/, '') + '/')) {
        const pdf = new File(entry.value.uri); if (pdf.exists) pdf.delete();
      }
      f.delete();
    } catch { /* quiet: Corrupt entries are rejected by readCache. */ }
  }
}
