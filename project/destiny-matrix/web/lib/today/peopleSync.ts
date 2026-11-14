import type { Lang } from "../i18n/lang";
import { applyChange, mergePeople, type PeopleChange, type Person } from "./close";

// The dates added by hand: signed in, the account holds them; the device keeps what has not reached it yet.
// The site and the app differ only in where the device copy lives and how the account is asked.
export interface PeopleIO {
  readDevice(): Promise<Person[]>;
  writeDevice(list: Person[]): Promise<void>;
  /** null: the account could not be asked (offline, signed out, an error) */
  get(): Promise<Person[] | null>;
  put(list: Person[]): Promise<Person[] | null>;
}

// on sign-in the guest's dates on this device join the account's, up to the limit, and leave the device
export async function joinAccount(io: PeopleIO): Promise<Person[] | null> {
  const account = await io.get();
  if (!account) return null;
  const device = await io.readDevice();
  if (!device.length) return account;
  const merged = mergePeople(account, device);
  const saved = await io.put(merged);
  if (!saved) return merged;
  await io.writeDevice([]);
  return saved;
}

// one change on the newest account list; a write that did not reach the account stays on the device
export async function changeList(io: PeopleIO, change: PeopleChange, shown: Person[], account: boolean, lang: Lang): Promise<{ list: Person[]; saved: boolean }> {
  if (!account) {
    const next = applyChange(shown, change, lang);
    await io.writeDevice(next);
    return { list: next, saved: false };
  }
  const fresh = await io.get();
  const next = applyChange(fresh ?? shown, change, lang);
  const saved = fresh ? await io.put(next) : null;
  if (saved) return { list: saved, saved: true };
  await io.writeDevice(next);
  return { list: next, saved: false };
}
