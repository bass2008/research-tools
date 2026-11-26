import { useEffect, useMemo, useRef } from 'react';
import { forLocale as matrixForLocale } from '@/lib/matrix';
import { isMobileSections, type MobileSections } from '@/lib/mobileContentContract';
import type { ReadingItem } from '@/lib/api';
import { useApp } from './AppState';
import { useRemote, type RemoteOptions } from './useRemote';
import { useProductAccess } from './useProductAccess';
import { ApiError, record } from '../native/http';
import { isReading, isReadingList } from '../native/contracts';
import { dropCache } from '../native/cache';
import { matchingReading, personalReaderKey, type ReportParams } from '../native/personalReading';

interface SavedReport { row: ReadingItem; report: MobileSections }
export const isSavedReport = (v: unknown): v is SavedReport => record(v) && isReading(v.row) && isMobileSections(v.report);

export function savedReportRemote(app: ReturnType<typeof useApp>, id: string): RemoteOptions<SavedReport> {
  const { locale, session, api, base, t } = app;
  const engine = matrixForLocale(locale);
  return {
    private: true,
    grant: value => session ? { userId: session.user.id, until: value.row.access_until, readingId: value.row.id } : undefined,
    load: async () => {
      const row = await api(`/readings/${id}`, isReading);
      if (row.product !== 'personal') throw new ApiError(404, t('Личная матрица не найдена', 'Personal matrix not found'));
      if (!row.unlocked) dropCache(JSON.stringify([1, base, locale, `/mobile/report/${id}`, session?.user.id ?? null]));
      const birth = row.birth ?? String(row.inputs.birth);
      const matrix = engine.calculate(birth, (row.sex ?? row.inputs.sex) === 'm' ? 'm' : 'f');
      const report = await api(row.unlocked ? `/sections?m=${row.id}` : `/sections?preview=free&slug=${matrix.day}-${matrix.month}-${matrix.year}`, isMobileSections);
      return { row, report };
    },
  };
}
export function usePersonalReport(params: ReportParams) {
  const app = useApp();
  const { locale, session, invalidateAccess } = app;
  const rights = useProductAccess('personal');
  const engine = matrixForLocale(locale);
  // a date this account has bought opens as its saved reading, as the site's calculator does (/?m=<id>):
  // otherwise «Новая матрица» of a bought date offered to buy it again
  const list = useRemote(!params.id && params.birth && session && !session.deletion ? '/readings' : null, isReadingList, { private: true });
  const owned = !params.id && params.birth
    ? matchingReading(list.data?.items ?? [], { birth: params.birth, sex: params.sex === 'm' ? 'm' : 'f' }) : undefined;
  const id = params.id ?? (owned ? String(owned.id) : undefined);
  const saved = useRemote(id ? `/mobile/report/${id}` : null, isSavedReport, savedReportRemote(app, id ?? ''));
  const savedId = saved.data?.row.id, savedOpen = saved.data?.row.unlocked;
  const revoked = useRef<number | null>(null);
  useEffect(() => {
    if (savedId && savedOpen === false && revoked.current !== savedId) { revoked.current = savedId; invalidateAccess(savedId); }
    else if (savedId && savedOpen) revoked.current = null;
  }, [savedId, savedOpen, invalidateAccess]);
  const calculation = useMemo(() => {
    try {
      const row = saved.data?.row;
      if (id && !row) return null;
      if (!params.birth && params.slug && !row) {
        const nums = params.slug.split('-').map(Number);
        if (nums.length !== 3 || nums.some(n => !Number.isInteger(n) || n < 1 || n > 22)) return null;
        return engine.fromPoints(nums[0], nums[1], nums[2], '');
      }
      return engine.calculate(row?.birth ?? String(row?.inputs.birth ?? params.birth ?? ''), (row?.sex ?? row?.inputs.sex ?? params.sex) === 'm' ? 'm' : 'f');
    } catch { return null; }
  }, [engine, params.birth, id, params.sex, params.slug, saved.data]);
  const slug = calculation ? `${calculation.day}-${calculation.month}-${calculation.year}` : null;
  const free = useRemote(!id && slug ? `/sections?${rights.unlimited ? '' : 'preview=free&'}slug=${slug}` : null, isMobileSections,
    { private: rights.unlimited, grant: () => rights.unlimited && session ? { userId: session.user.id, until: rights.until } : undefined });
  const remote = id ? saved : free;
  const sections = saved.data?.report.sections ?? free.data?.sections;
  const readerKey = personalReaderKey(calculation?.birth ? { birth: calculation.birth, sex: calculation.sex } : params, session?.user.id);
  return { calculation, sections, remote, saved, rights, readerKey, engine, id };
}
