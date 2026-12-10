import { useEffect, useSyncExternalStore } from 'react';
import { applyChange, newPersonId, type PeopleChange } from '@/lib/today/close';
import { changeList, joinAccount, type PeopleIO } from '@/lib/today/peopleSync';
import type { Lang } from '@/lib/i18n/lang';
import { readDeviceData, writeDeviceData } from './cache';

export interface Person { id: string; name: string; birth: string }
interface PeopleFile { version: 1; people: Person[] }
// The account copy of the hand-added dates: signed in, it is the source; the device file only holds
// what has not reached it yet.
export interface PeopleLink { get: () => Promise<Person[]>; put: (people: Person[]) => Promise<Person[]> }

const KEY = 'arcana.people.v1';
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const isPerson = (person: unknown): person is Person => !!person && typeof person === 'object'
  && typeof (person as Person).id === 'string' && typeof (person as Person).name === 'string'
  && typeof (person as Person).birth === 'string' && datePattern.test((person as Person).birth);
const isPeople = (value: unknown): value is PeopleFile => {
  if (!value || typeof value !== 'object') return false;
  const file = value as PeopleFile;
  return file.version === 1 && Array.isArray(file.people) && file.people.every(isPerson);
};
export const isPeopleList = (value: unknown): value is { items: Person[] } =>
  !!value && typeof value === 'object' && Array.isArray((value as { items?: unknown }).items) && (value as { items: unknown[] }).items.every(isPerson);

let snapshot: { people: Person[]; ready: boolean; account: boolean } = { people: [], ready: false, account: false };
const listeners = new Set<() => void>();
const publish = (people: Person[]) => { snapshot = { people, ready: true, account: link !== null }; listeners.forEach(listener => listener()); };
let loading: Promise<void> | null = null;
let link: PeopleLink | null = null;
let attached = 0;

const readDevice = () => readDeviceData(KEY, isPeople).then(file => file?.people ?? [], () => [] as Person[]);
const writeDevice = (people: Person[]) => writeDeviceData(KEY, { version: 1, people } satisfies PeopleFile);
// the last account list seen on this phone: started offline, the signed-in person still sees their people;
// signing out empties it
const ACCOUNT_KEY = 'arcana.people.account.v1';
const readAccount = () => readDeviceData(ACCOUNT_KEY, isPeople).then(file => file?.people ?? [], () => [] as Person[]);
const writeAccount = (people: Person[]) => writeDeviceData(ACCOUNT_KEY, { version: 1, people } satisfies PeopleFile).catch(() => { /* quiet: the list kept on the phone */ });

function load() {
  loading ??= readDevice().then(publish);
  return loading;
}

// the shared sync with this phone's storage; a failed request is «the account could not be asked»
const io = (account: PeopleLink | null): PeopleIO => ({
  readDevice, writeDevice,
  get: async () => { try { return account ? await account.get() : null; } catch { return null; } },
  put: async (list) => { try { return account ? await account.put(list) : null; } catch { return null; } },
});

// shown at once, then applied to the newest account list: a date added on the site is kept
async function change(next: PeopleChange, lang: Lang) {
  await load();
  const shown = snapshot.people;
  publish(applyChange(shown, next, lang));
  const result = await changeList(io(link), next, shown, link !== null, lang);
  if (result.saved) { publish(result.list); void writeAccount(result.list); }
}

export const people = {
  subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
  getSnapshot: () => snapshot,
  load,
  async attach(next: PeopleLink | null) {
    const turn = ++attached;
    link = next;
    if (!next) { loading = null; await writeAccount([]); await load(); return; }
    const list = await joinAccount(io(next));
    if (turn !== attached) return;
    if (list) { loading = Promise.resolve(); publish(list); void writeAccount(list); return; }
    // not synced: the retry attaches again once the network is back and merges what was added meanwhile
    const cached = await readAccount(), device = await readDevice();
    if (turn !== attached) return;
    link = null;
    loading = Promise.resolve();
    publish([...cached, ...device.filter(person => !cached.some(item => item.id === person.id))]);
  },
  async refresh() {
    if (!link) return;
    try { const list = await link.get(); publish(list); void writeAccount(list); } catch { /* quiet: offline: the list on screen stays */ }
  },
  async add(name: string, birth: string, lang: Lang) {
    const id = newPersonId();
    await change({ kind: 'add', id, name, birth }, lang);
    return { id };
  },
  update: (id: string, name: string, birth: string, lang: Lang) => change({ kind: 'edit', id, name, birth }, lang),
  remove: (id: string, lang: Lang) => change({ kind: 'remove', id }, lang),
  forget: (birth: string, lang: Lang) => change({ kind: 'forget', birth }, lang),
};

export function usePeople() {
  const value = useSyncExternalStore(people.subscribe, people.getSnapshot, people.getSnapshot);
  useEffect(() => { void load(); }, []);
  return value;
}
