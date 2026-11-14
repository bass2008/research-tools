import { useEffect } from 'react';
import { router, type Href } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { pointsOf } from '@/lib/pair/engine';
import { authHref } from '../native/authReturn';
import { useApp } from '../state/AppState';
import { usePersonalReport } from '../state/usePersonalReport';
import { useReadingProgress } from '../state/useReadingProgress';
import { chapterHref, type ReportParams } from '../native/personalReading';
import { Body, Page, RemoteStatus, fonts } from './ui';
import { AppLink } from './AppLink';
import { PersonalChart } from './PersonalChart';
import { TabHeading } from './TabHeading';
import { ChartCover } from './ChartCover';
import { ReadingActions } from './ReadingActions';
import { ChapterContents } from './ChapterContents';
import { ShareCard } from './ShareCard';
import { LuxCard, LuxPage, LuxSkeleton, Reveal, lux } from './lux';
import { ReadingPlinth } from './ReadingPlinth';
import { SaveMatrix } from './SaveMatrix';

export function PersonalReport({ params, tab = false }: { params: ReportParams; tab?: boolean }) {
  const { session, t } = useApp();
  const { calculation, sections, remote, saved, rights, readerKey, engine } = usePersonalReport(params);
  const { readKeys } = useReadingProgress(readerKey);
  const openChapter = (key: string) => router.push(chapterHref(params, key) as Href);
  const initialHref = params.chapter ? chapterHref(params, params.chapter) : null;
  const Screen = tab ? LuxPage : Page;
  useEffect(() => {
    if (initialHref) router.push(initialHref as Href);
  }, [initialHref]);
  return <Screen tab={tab} title={tab ? undefined : saved.data?.row.title ?? t('Ваша матрица', 'Your matrix')}>
    {tab && <Reveal><View style={{ gap: 3 }}>
      <TabHeading title={t('Матрица', 'Matrix')} luxury />
      {calculation && <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <Text style={{ flex: 1, fontFamily: fonts.body, fontSize: 14, lineHeight: 22, color: lux.muted }}>
          {engine.birthLabel(calculation.birth)}
        </Text>
        <AppLink href="/my-date" label={t('Изменить', 'Edit')} />
      </View>}
    </View></Reveal>}
    {tab && calculation && <Reveal order={1}><PersonalChart points={pointsOf(calculation)} sections={sections}
      birthLabel={engine.birthLabel(calculation.birth)} initialPoint={params.point} onReadChapter={openChapter} luxury /></Reveal>}
    {tab && calculation && !saved.data && !sections && <ShareCard content={{ kind: 'matrix', birth: calculation.birth, points: pointsOf(calculation) }} />}
    {!tab && calculation && <ChartCover title={t('Личная матрица', 'Personal matrix')}
      dates={calculation.birth ? [engine.birthLabel(calculation.birth)] : []} points={pointsOf(calculation)}
      subtitle={saved.data?.row.unlocked || rights.unlimited ? t('Полный разбор', 'Full reading') : t('Знакомство с собой', 'Getting to know yourself')} />}
    {params.id && !session ? <AppLink testID="report-auth"
      href={authHref('login', `/report?${new URLSearchParams({ id: params.id })}`)}
      label={t('Войти, чтобы открыть разбор', 'Sign in to open your reading')} />
      : tab && remote.loading ? <LuxSkeleton /> : <RemoteStatus {...remote} />}
    {!calculation && !remote.loading && !remote.error && (!params.id || session)
      && <Body>{t('Проверьте дату рождения', 'Check the birth date')}</Body>}
    {saved.data && !sections && <ReadingActions id={saved.data.row.id} unlocked={!!saved.data.row.unlocked} until={saved.data.row.access_until} />}
    {sections && <Reveal order={2}><ReadingPlinth sections={sections} readKeys={readKeys} params={params} onRead={openChapter}
      actions={saved.data ? <ReadingActions night id={saved.data.row.id} unlocked={!!saved.data.row.unlocked} until={saved.data.row.access_until} />
        : tab && calculation ? <ShareCard light content={{ kind: 'matrix', birth: calculation.birth, points: pointsOf(calculation) }} /> : undefined} /></Reveal>}
    {sections && <LuxCard style={s.contents}>
      <ChapterContents sections={sections} readKeys={readKeys} onSelect={openChapter} />
    </LuxCard>}
    {!params.id && calculation && !params.slug && <SaveMatrix birth={calculation.birth} sex={calculation.sex} />}
  </Screen>;
}

const s = StyleSheet.create({
  contents: { paddingTop: 2, paddingBottom: 5, paddingHorizontal: 16, gap: 0 },
});
