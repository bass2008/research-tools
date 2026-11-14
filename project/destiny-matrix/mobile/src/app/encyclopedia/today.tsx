import { View } from 'react-native';
import { useMyReading } from '../../state/useMyReading';
import { useApp } from '../../state/AppState';
import { dailyContent } from '../../daily/content';
import { dailyRelatedSection } from '../../daily/relatedSection';
import { chapterTitle } from '../../native/personalReading';
import { useLocalSearchParams } from 'expo-router';
import { useDailySelection } from '../../daily/DailyProvider';
import { selectionForDate } from '../../daily/calendar';
import { DailyTheme } from '../../components/DailyTheme';
import { AppLink } from '../../components/AppLink';
import { Body, Page } from '../../components/ui';

import { GoldText, LuxCard, Ornament, Reveal } from '../../components/lux';

export default function Today() {
  const { locale, t } = useApp(), current = useDailySelection();
  const { date } = useLocalSearchParams<{ date?: string }>();
  const picked = /^\d{4}-\d{2}-\d{2}$/.test(date ?? '') ? date!.split('-').map(Number) : null;
  const day = picked ? selectionForDate(new Date(picked[0], picked[1] - 1, picked[2], 12)) : current;
  const content = dailyContent(locale, day.arcanum);
  const { me, sections } = useMyReading();
  const related = dailyRelatedSection(locale, day.arcanum);
  const chapter = sections?.find(section => section.key === related.key && !section.locked);
  return <Page reveal>
    <View testID="daily-reading" key={day.dateKey} style={{ gap: 22 }}>
      <DailyTheme showAction={false} luxury selection={picked ? day : undefined} />
      <Ornament />
      <Reveal><LuxCard>
        <GoldText style={{ fontSize: 29, lineHeight: 35 }}>{t('Небольшой шаг', 'One small step')}</GoldText>
        <Body>{content.action}</Body>
        <Body muted>{t('Можно просто обдумать ответ. Его не нужно записывать или отправлять.', 'You can simply think it through. There is nothing to record or submit.')}</Body>
      </LuxCard></Reveal>
      <Reveal><LuxCard>
        <GoldText style={{ fontSize: 29, lineHeight: 35 }}>{t('Присмотритесь к этому', 'A closer look')}</GoldText>
        {content.paragraphs.map((paragraph, i) => <Body key={i}>{paragraph}</Body>)}
      </LuxCard></Reveal>
      <Body muted>{t('Новая тема появится завтра. Возвращайтесь в удобном для вас ритме.', 'A new theme arrives tomorrow. Return at a pace that suits you.')}</Body>
      {me && chapter && <Reveal><LuxCard>
        <GoldText style={{ fontSize: 29, lineHeight: 35 }}>{t('Продолжить эту тему', 'Explore this theme')}</GoldText>
        <AppLink testID="daily-open-my-chapter"
          href={`/matrix?chapter=${chapter.key}`} label={chapterTitle(chapter.title)} />
      </LuxCard></Reveal>}
      <Body muted>{t('Тема дня общая для всех и не рассчитывается по дате рождения.',
        'Today’s theme is shared by everyone and is not calculated from a birth date.')}</Body>
      <AppLink href="/" label={t('К «Сегодня»', 'Back to Today')} />
    </View>
  </Page>;
}
