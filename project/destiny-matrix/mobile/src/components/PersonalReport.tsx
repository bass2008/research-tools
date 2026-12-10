import { useEffect, useState } from 'react';
import { router, type Href } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { pointsOf } from '@/lib/pair/engine';
import { authHref } from '../native/authReturn';
import { useApp } from '../state/AppState';
import { usePersonalReport } from '../state/usePersonalReport';
import { useReadingProgress } from '../state/useReadingProgress';
import { chapterHref, type ReportParams } from '../native/personalReading';
import { isReading } from '../native/contracts';
import { Body, Page, RemoteStatus, fonts } from './ui';
import { AppLink } from './AppLink';
import { PersonalChart } from './PersonalChart';
import { TabHeading } from './TabHeading';
import { ChartCover } from './ChartCover';
import { ReadingActions } from './ReadingActions';
import { ChapterContents } from './ChapterContents';
import { LuxCard, LuxPage, LuxSkeleton, Reveal, lux } from './lux';
import { ReadingPlinth, singleUnlock } from './ReadingPlinth';
import { SaveMatrix } from './SaveMatrix';
import { TextLink } from './today/parts';
import { useWhyRender } from '../perf/PerformanceLogger';

export function PersonalReport({ params, tab = false, other = false }: { params: ReportParams; tab?: boolean; other?: boolean }) {
  useWhyRender('PersonalReport', { params, tab, other });
  const { session, t, api } = useApp();
  const { calculation, sections, remote, saved, rights, readerKey, engine, id } = usePersonalReport(params);
  const { readKeys } = useReadingProgress(readerKey);
  const openChapter = (key: string) => router.push(chapterHref(params, key) as Href);
  const initialHref = params.chapter ? chapterHref(params, params.chapter) : null;
  const Screen = tab ? LuxPage : Page;
  // the PDF and share of a matrix not in the account save it first, without leaving the screen
  const [made, setMade] = useState<{ key: string; id: number } | null>(null);
  const dateKey = calculation ? `${calculation.birth}:${calculation.sex}` : '';
  const madeId = made?.key === dateKey ? made.id : undefined;
  const saveForActions = async () => {
    const row = await api('/readings', isReading, { method: 'POST',
      body: { product: 'personal', inputs: { birth: calculation!.birth, sex: calculation!.sex }, title: '' } });
    setMade({ key: dateKey, id: row.id });
    return row.id;
  };
  const fresh = !id && !!calculation && !params.slug;
  useEffect(() => {
    if (initialHref) router.push(initialHref as Href);
  }, [initialHref]);
  // a Page reveals its blocks only while it tracks the scroll: without it the plinth below the chart stayed invisible
  return <Screen tab={tab} reveal title={tab ? undefined : saved.data?.row.title ?? t('Ваша матрица', 'Your matrix')}>
    {tab && <Reveal><View style={{ gap: 3 }}>
      <TabHeading title={t('Матрица', 'Matrix')} luxury />
      {calculation && <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <Text style={{ flex: 1, fontFamily: fonts.body, fontSize: 14, lineHeight: 22, color: lux.muted }}>
          {engine.birthLabel(calculation.birth)}
        </Text>
        {other ? <TextLink testID="my-matrix" title={t('Моя матрица', 'My matrix')}
          onPress={() => router.setParams({ id: undefined, birth: undefined, sex: undefined })} />
          : <AppLink href="/my-date" label={t('Изменить', 'Edit')} />}
      </View>}
    </View></Reveal>}
    {tab && calculation && <Reveal order={1}><PersonalChart points={pointsOf(calculation)} sections={sections}
      birthLabel={engine.birthLabel(calculation.birth)} initialPoint={params.point} onReadChapter={openChapter} luxury /></Reveal>}
    {!tab && calculation && <ChartCover title={t('Личная матрица', 'Personal matrix')}
      dates={calculation.birth ? [engine.birthLabel(calculation.birth)] : []} points={pointsOf(calculation)}
      subtitle={saved.data?.row.unlocked || rights.unlimited ? t('Полный разбор', 'Full reading') : t('Знакомство с собой', 'Getting to know yourself')} />}
    {/* as on the site: saving, the PDF and sharing sit right under the chart */}
    {fresh && madeId === undefined && <SaveMatrix birth={calculation.birth} sex={calculation.sex} />}
    {/* one element for a saved matrix and a new one: a save made by the PDF button keeps the button's own wait */}
    {(saved.data || fresh) && <ReadingActions id={saved.data?.row.id ?? madeId} save={saveForActions}
      unlocked={saved.data ? !!saved.data.row.unlocked : rights.unlimited} until={saved.data?.row.access_until ?? rights.until ?? null} />}
    {params.id && !session ? <AppLink testID="report-auth"
      href={authHref('login', `/report?${new URLSearchParams({ id: params.id })}`)}
      label={t('Войти, чтобы открыть разбор', 'Sign in to open your reading')} />
      : tab && remote.loading ? <LuxSkeleton /> : <RemoteStatus {...remote} />}
    {!calculation && !remote.loading && !remote.error && (!params.id || session)
      && <Body>{t('Проверьте дату рождения', 'Check the birth date')}</Body>}
    {sections && <Reveal order={2}><ReadingPlinth sections={sections} readKeys={readKeys} unlock={singleUnlock(params)} onRead={openChapter} /></Reveal>}
    {sections && <LuxCard style={s.contents}>
      <ChapterContents sections={sections} readKeys={readKeys} onSelect={openChapter} />
    </LuxCard>}
  </Screen>;
}

const s = StyleSheet.create({
  contents: { paddingTop: 2, paddingBottom: 5, paddingHorizontal: 16, gap: 0 },
});
