import { useEffect } from 'react';
import { isIndividualOpen, isIndividualPage, isReading, isReadingList, isUser } from '../native/contracts';
import { isUnits } from '../components/PairReading';
import { useApp } from './AppState';
import { isSavedReport, savedReportRemote } from './usePersonalReport';
import { warm } from './useRemote';

const UUID = /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/;

// After the start or a sign-in, everything the account already has is fetched in the background under the screens'
// own keys: the cabinet, «Для вас» and every saved reading open from the device copy at once.
export function Prefetch() {
  const app = useApp();
  const userId = app.session && !app.session.deletion ? app.session.user.id : null;
  useEffect(() => {
    if (!app.ready || !userId) return;
    let live = true;
    const quiet = <T,>(job: Promise<T>) => job.catch(() => /* quiet: prefetch is optional */ null);
    void (async () => {
      const [readings, individual] = await Promise.all([
        quiet(warm(app, '/readings', isReadingList, { private: true })),
        quiet(warm(app, '/individual-readings?page=1&page_size=100', isIndividualPage, { private: true })),
        quiet(warm(app, '/auth/me', isUser, { private: true })),
      ]);
      const jobs: (() => Promise<unknown>)[] = [];
      for (const row of readings?.items ?? []) {
        if (row.product === 'personal') jobs.push(() => warm(app, `/mobile/report/${row.id}`, isSavedReport, savedReportRemote(app, String(row.id))));
        if (row.product === 'pair') jobs.push(async () => {
          const saved = await warm(app, `/readings/${row.id}`, isReading, { private: true });
          if (saved?.unlocked) await warm(app, `/pair/reading-units?id=${row.id}`, isUnits,
            { private: true, grant: () => ({ userId, until: saved.access_until, readingId: row.id }) });
        });
      }
      for (const row of individual?.items ?? []) {
        const uuid = row.status === 'done' ? UUID.exec(row.href)?.[1] : undefined;
        if (uuid) jobs.push(() => warm(app, `/individual-readings/public/${uuid}/open`, isIndividualOpen,
          { accountScoped: true, load: () => app.api(`/individual-readings/public/${uuid}/open`, isIndividualOpen, { method: 'POST', body: {} }) }));
      }
      // two at a time: the stand and a phone on mobile data both stay responsive
      const next = async (): Promise<void> => { const job = jobs.shift(); if (!job || !live) return; await quiet(job()); return next(); };
      await Promise.all([next(), next()]);
    })();
    return () => { live = false; };
  }, [app.ready, userId, app.base, app.locale]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
