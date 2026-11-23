import { useEffect, useState } from 'react';
import { useApp } from '../state/AppState';
import { useMe } from '../state/Me';
import { isReading } from './contracts';

export interface VkDateJob {
  date: { birth: string; sex: 'm' | 'f' };
  save: boolean;
  create: boolean;
  then: () => void;
  fail?: (cause: unknown) => void;
}

// The «Данные из VK ID» choice: the date becomes «Моя дата», the chart is created; the two are independent.
// It runs one render after the session appears, so «Моя дата» goes to the new account, not to the phone.
export function useVkDate(): (job: VkDateJob) => void {
  const { api, session } = useApp();
  const { saveMe } = useMe();
  const [job, setJob] = useState<VkDateJob | null>(null);
  useEffect(() => {
    if (!job || !session) return;
    const timer = setTimeout(() => {
      setJob(null);
      void (async () => {
        try {
          if (job.save) await saveMe(job.date);
          if (job.create) await api('/readings', isReading, { method: 'POST', body: { product: 'personal', inputs: job.date } });
        } catch (cause) {
          if (job.fail) { job.fail(cause); return; }
        }
        job.then();
      })();
    }, 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job, session]);
  return setJob;
}
