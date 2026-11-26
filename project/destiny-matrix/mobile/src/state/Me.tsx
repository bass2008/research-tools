import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { forLocale as matrixForLocale, type Sex } from '@/lib/matrix';
import { record } from '../native/http';
import { useApp } from './AppState';

export interface MyDate { birth: string; sex: Sex }
// the couple open on «Пара»: the first partner's date and name, the second's
export interface ChosenPair { a: string; b: string; first?: string; name?: string }
interface Choice { me?: MyDate | null; pair?: ChosenPair | null }

const Context = createContext<{
  me: MyDate | null;
  ready: boolean;
  saveMe: (value: MyDate) => Promise<void>;
  forgetMe: () => Promise<void>;
  forgetOnSignOut: () => Promise<void>;
  pair: ChosenPair | null;
  savePair: (value: ChosenPair | null) => Promise<void>;
}>({ me: null, ready: true, saveMe: async () => {}, forgetMe: async () => {}, forgetOnSignOut: async () => {}, pair: null, savePair: async () => {} });

// who chose «Моя дата» on this device: another person signing in does not inherit it (web/lib/storage.ts claimOwner)
const OWNER = 'arcana.me-owner';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const validMe = (value: unknown): value is MyDate => {
  if (!record(value) || typeof value.birth !== 'string' || (value.sex !== 'f' && value.sex !== 'm')) return false;
  try { matrixForLocale('ru').calculate(value.birth, value.sex); return true; } catch { return false; }
};
const validPair = (value: unknown): value is ChosenPair => record(value) && typeof value.a === 'string' && DATE.test(value.a)
  && typeof value.b === 'string' && DATE.test(value.b);
const isAccount = (value: unknown): value is { me?: unknown; pair?: unknown } => record(value) && Array.isArray(value.items);

function toAccount(choice: Choice) {
  const body: Record<string, unknown> = {};
  if ('me' in choice) body.me = choice.me ? { birth: choice.me.birth, sex: choice.me.sex } : null;
  if ('pair' in choice) body.pair = choice.pair ? { a: choice.pair.a, b: choice.pair.b, a_name: choice.pair.first ?? '', b_name: choice.pair.name ?? '' } : null;
  return body;
}
function fromAccount(value: { me?: unknown; pair?: unknown }): Choice {
  const p = record(value.pair) ? value.pair : null;
  const name = (x: unknown) => typeof x === 'string' && x ? x : undefined;
  const pair = p && validPair(p) ? { a: p.a, b: p.b, first: name(p.a_name), name: name(p.b_name) } : null;
  return { me: validMe(value.me) ? { birth: value.me.birth, sex: value.me.sex } : null, pair };
}
const sameMe = (x?: MyDate | null, y?: MyDate | null) => x?.birth === y?.birth && x?.sex === y?.sex;
const samePair = (x?: ChosenPair | null, y?: ChosenPair | null) => JSON.stringify(toAccount({ pair: x ?? null })) === JSON.stringify(toAccount({ pair: y ?? null }));

// «Моя дата» and the chosen couple: on the device for a guest; for a signed-in person also in the account
// (/people), so the site and the app show the same choice. Only a choice made by hand is sent there; a start or a
// return to the app takes the account's.
export function MeProvider({ children }: { children: ReactNode }) {
  const { session, api, ready: appReady } = useApp();
  const [me, setMe] = useState<MyDate | null>(null);
  const [pair, setPair] = useState<ChosenPair | null>(null);
  const [ready, setReady] = useState(false);
  const current = useRef({ me, pair, session, api });
  useEffect(() => { current.current = { me, pair, session, api }; });
  const sharing = useRef(0);
  useEffect(() => {
    let live = true;
    void Promise.all([SecureStore.getItemAsync('arcana.me'), SecureStore.getItemAsync('arcana.pair')]).then(([rawMe, rawPair]) => {
      const storedMe = rawMe ? JSON.parse(rawMe) as unknown : null, storedPair = rawPair ? JSON.parse(rawPair) as unknown : null;
      if (live && validMe(storedMe)) setMe({ birth: storedMe.birth, sex: storedMe.sex });
      if (live && validPair(storedPair)) setPair(storedPair);
    }).catch(() => {}).finally(() => { if (live) setReady(true); });
    return () => { live = false; };
  }, []);
  const share = useCallback((choice: Choice) => {
    const { session: s, api: call } = current.current;
    if (!s || s.deletion) return;
    sharing.current += 1;
    void call('/people', isAccount, { method: 'PUT', body: toAccount(choice) }).catch(() => {}).finally(() => { sharing.current -= 1; });
  }, []);
  const keepMe = useCallback(async (value: MyDate | null) => {
    if (value) await SecureStore.setItemAsync('arcana.me', JSON.stringify(value)); else await SecureStore.deleteItemAsync('arcana.me');
    setMe(value);
  }, []);
  const keepPair = useCallback(async (value: ChosenPair | null) => {
    if (value) await SecureStore.setItemAsync('arcana.pair', JSON.stringify(value)); else await SecureStore.deleteItemAsync('arcana.pair');
    setPair(value);
  }, []);
  const saveMe = useCallback(async (value: MyDate) => {
    matrixForLocale('ru').calculate(value.birth, value.sex);
    await keepMe(value);
    share({ me: value });
  }, [keepMe, share]);
  const forgetMe = useCallback(async () => { await keepMe(null); share({ me: null }); }, [keepMe, share]);
  // as the site's «Выйти» (signOutSession → clearBirth): the date leaves the device, the account keeps its own;
  // a session that merely expired keeps it, as on the site
  const forgetOnSignOut = useCallback(async () => {
    await SecureStore.deleteItemAsync(OWNER).catch(() => {});
    await keepMe(null);
  }, [keepMe]);
  const savePair = useCallback(async (value: ChosenPair | null) => {
    if (samePair(value, current.current.pair)) return;
    await keepPair(value);
    share({ pair: value });
  }, [keepPair, share]);

  const userId = session && !session.deletion ? session.user.id : null;
  const previous = useRef<number | null | undefined>(undefined);
  useEffect(() => {
    if (!ready || !appReady) return;
    const before = previous.current;
    previous.current = userId;
    if (!userId || before === userId) return;
    let live = true;
    // opening the app writes nothing to the account: it takes the account's choice (chosen by hand, otherwise the
    // first saved matrix and couple) and keeps its own only while the account has none
    const sync = async () => {
      // another person than the one who chose the date here: their cabinet must not offer to save it
      const owner = await SecureStore.getItemAsync(OWNER).catch(() => null);
      if (!live) return;
      if (owner && owner !== String(userId)) await keepMe(null);
      await SecureStore.setItemAsync(OWNER, String(userId)).catch(() => {});
      const account = fromAccount(await current.current.api('/people', isAccount));
      // a change still on its way would be undone by the answer it has not reached yet
      if (!live || sharing.current) return;
      const { me: mine, pair: ours } = current.current;
      if (account.me && !sameMe(account.me, mine)) await keepMe(account.me);
      if (account.pair && !samePair(account.pair, ours)) await keepPair(account.pair);
    };
    void sync().catch(() => {});
    const subscription = AppState.addEventListener('change', next => { if (next === 'active') void sync().catch(() => {}); });
    return () => { live = false; subscription.remove(); };
  }, [ready, appReady, userId, keepMe, keepPair]);

  return <Context.Provider value={{ me, ready, saveMe, forgetMe, forgetOnSignOut, pair, savePair }}>{children}</Context.Provider>;
}

export const useMe = () => useContext(Context);
export const useChosenPair = () => { const { pair, savePair } = useContext(Context); return { pair, savePair }; };
