import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { useApp } from './AppState';
import { isPeopleList, people, type Person, type PeopleLink } from '../native/people';

const RETRY_MS = 20000;

export function PeopleSync() {
  const { session, api, ready } = useApp();
  const latest = useRef(api);
  useEffect(() => { latest.current = api; }, [api]);
  const user = session && !session.deletion ? session.user.id : null;
  useEffect(() => {
    // until the stored sign-in is read back, «no session» is not «signed out»: acting on it would drop the account's list
    if (!ready) return;
    if (user === null) { void people.attach(null); return; }
    const link: PeopleLink = {
      get: async () => (await latest.current('/people', isPeopleList)).items,
      put: async (list: Person[]) => (await latest.current('/people', isPeopleList, { method: 'PUT', body: { items: list } })).items,
    };
    void people.attach(link);
    // started offline: keep trying, so the account list comes back once the network does
    const retry = () => { if (!people.getSnapshot().account) void people.attach(link); };
    // back in the app: a date added on the site in the meantime shows up
    const state = AppState.addEventListener('change', value => { if (value !== 'active') return; if (people.getSnapshot().account) void people.refresh(); else retry(); });
    const timer = setInterval(retry, RETRY_MS);
    return () => { state.remove(); clearInterval(timer); };
  }, [user, ready]);
  return null;
}
