import type { ReadingItem } from "@/lib/api";
import type { Lang } from "@/lib/i18n/lang";
import { cleanPeople, joinPeople, pairPeople, type PeopleChange, type Person } from "./close";
import { changeList, joinAccount, type PeopleIO } from "./peopleSync";

export { cleanPeople, joinPeople, pairPeople, type Person };

const KEY = "today.people";

export function readLocalPeople(): Person[] {
  try { return cleanPeople(JSON.parse(localStorage.getItem(KEY) || "[]")); } catch { return []; }
}

export function writeLocalPeople(list: Person[]): void {
  try { localStorage.setItem(KEY, JSON.stringify(cleanPeople(list.filter((p) => !p.saved)))); } catch { /* quiet: private mode: the list lives for this visit */ }
}

function clearLocalPeople(): void {
  try { localStorage.removeItem(KEY); } catch { /* quiet: nothing stored */ }
}

async function fetchPeople(): Promise<Person[] | null> {
  try {
    const r = await fetch("/api/people");
    return r.ok ? cleanPeople(((await r.json()) as { items?: unknown }).items) : null;
  } catch {
    return null;
  }
}

async function sendPeople(list: Person[]): Promise<Person[] | null> {
  try {
    const r = await fetch("/api/people", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items: cleanPeople(list.filter((p) => !p.saved)) }) });
    return r.ok ? cleanPeople(((await r.json()) as { items?: unknown }).items) : null;
  } catch {
    return null;
  }
}

const browser: PeopleIO = {
  readDevice: async () => readLocalPeople(),
  writeDevice: async (list) => { if (list.length) writeLocalPeople(list); else clearLocalPeople(); },
  get: fetchPeople,
  put: sendPeople,
};

export const loadAccountPeople = () => joinAccount(browser);

export async function changePeople(change: PeopleChange, shown: Person[], account: boolean, lang: Lang): Promise<Person[]> {
  return (await changeList(browser, change, shown, account, lang)).list;
}

export async function loadSavedPairs(me: string): Promise<Person[] | null> {
  try {
    const r = await fetch("/api/readings?product=pair");
    if (!r.ok) return null;
    return pairPeople(((await r.json()) as { items?: ReadingItem[] }).items ?? [], me);
  } catch {
    return null;
  }
}

export async function hideSavedPair(id: string): Promise<boolean> {
  const n = id.replace(/^r/, "");
  if (!/^\d+$/.test(n)) return false;
  try {
    const r = await fetch(`/api/readings/${n}/today`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ shown: false }) });
    return r.ok;
  } catch {
    return false;
  }
}
