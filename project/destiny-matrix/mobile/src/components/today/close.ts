import { useMemo } from 'react';
import { router } from 'expo-router';
import { joinPeople, pairPeople, shownName, type Person } from '@/lib/today/close';
import { dmy } from '@/lib/today/model';
import { useApp } from '../../state/AppState';
import { useRemote } from '../../state/useRemote';
import { isReadingList } from '../../native/contracts';
import { usePeople } from '../../native/people';
import { openTab } from '../../native/tabs';

export type Close = Person;
export type Member = Close & { me?: boolean };

// the reading of this couple: the saved one when there is one, otherwise the calculator with both dates
export function openCouple(a: Member, b: Member) {
  if (a.me && b.readingId) router.push(`/reading/${b.readingId}`);
  else openTab({ pathname: '/compatibility', params: { a: a.birth, b: b.birth } });
}

export function useClose(me?: string) {
  const { session, locale } = useApp();
  const device = usePeople();
  const saved = useRemote(session && !session.deletion ? '/readings' : null, isReadingList, { private: true });
  const list = useMemo<Close[]>(() => {
    const hand = device.people.map(person => ({ ...person, name: shownName(person.name, locale) || dmy(person.birth) }));
    return joinPeople(me ? pairPeople(saved.data?.items ?? [], me) : [], hand);
  }, [device.people, saved.data, me, locale]);
  return { ready: device.ready, list, reload: saved.reload };
}
