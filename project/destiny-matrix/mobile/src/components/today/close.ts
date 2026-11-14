import { useMemo } from 'react';
import { router } from 'expo-router';
import { joinPeople, pairPeople, shownName, type Person } from '@/lib/today/close';
import { dmy } from '@/lib/today/model';
import { useApp } from '../../state/AppState';
import { useRemote } from '../../state/useRemote';
import { isReadingList } from '../../native/contracts';
import { usePeople } from '../../native/people';

export type Close = Person;

// the reading of this couple: the saved one when there is one, otherwise the calculator with both dates
export function openCouple(me: string, partner: Close) {
  if (partner.readingId) router.push(`/reading/${partner.readingId}`);
  else router.navigate({ pathname: '/compatibility', params: { a: me, b: partner.birth } });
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
