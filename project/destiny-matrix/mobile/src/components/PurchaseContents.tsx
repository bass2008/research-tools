import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { forLocale as matrixForLocale } from '@/lib/matrix';
import { isMobileSections } from '@/lib/mobileContentContract';
import { useApp } from '../state/AppState';
import { useRemote } from '../state/useRemote';
import { useReadingProgress } from '../state/useReadingProgress';
import { personalReaderKey } from '../native/personalReading';
import { Body, RemoteStatus, styles } from './ui';
import { ChapterContents } from './ChapterContents';
import { GoldText, LuxCard, Ornament } from './lux';
import { c } from '../theme/scheme';

export function PurchaseContents({ birth, sex }: { birth: string; sex?: string }) {
  const { locale, session, t } = useApp();
  const [expanded, setExpanded] = useState(false);
  const engine = matrixForLocale(locale);
  let matrix;
  try { matrix = engine.calculate(birth, sex === 'm' ? 'm' : 'f'); } catch { matrix = null; }
  const remote = useRemote(matrix
    ? `/sections?preview=free&slug=${matrix.day}-${matrix.month}-${matrix.year}` : null, isMobileSections);
  const { readKeys } = useReadingProgress(personalReaderKey({ birth, sex: sex === 'm' ? 'm' : 'f' }, session?.user.id));
  if (!matrix) return null;
  const sections = remote.data?.sections;
  const closed = sections?.filter(s => s.locked) ?? [];
  const read = sections?.filter(s => s.access === 'free' && readKeys.includes(s.key)).length ?? 0;
  const freeChapterLabel = read % 10 === 1 && read % 100 !== 11 ? 'бесплатный раздел' : [2, 3, 4].includes(read % 10) && ![12, 13, 14].includes(read % 100) ? 'бесплатных раздела' : 'бесплатных разделов';
  return <View testID="purchase-contents" style={{ gap: 12 }}>
    <LuxCard style={{ padding: 22, gap: 16 }}>
    <GoldText style={{ fontSize: 30, lineHeight: 36 }}>{t('Ваш полный разбор', 'Your full reading')}</GoldText>
    <GoldText style={{ fontSize: 25, lineHeight: 32 }}>{engine.birthLabel(matrix.birth)}</GoldText>
    <Ornament />
    <RemoteStatus {...remote} />
    {sections && <>
      <Body>{t(`Откроются разделы вашей даты · ${closed.length}`, `Sections for your date to unlock · ${closed.length}`)}</Body>
      <View style={{ gap: 8, borderRadius: 12, backgroundColor: c('#fffaf080'), paddingHorizontal: 8 }}>
      <ChapterContents luxury sections={expanded ? closed : closed.slice(0, 3)} order={sections} />
      </View>
      {closed.length > 3 && <Pressable testID="purchase-all-chapters" accessibilityRole="button"
        accessibilityState={{ expanded }} onPress={() => setExpanded(value => !value)}
        style={{ minHeight: 44, justifyContent: 'center' }}>
        <Text style={styles.link}>{expanded ? t('Свернуть список', 'Collapse list')
          : t(`Все закрытые разделы · ${closed.length}`, `All locked sections · ${closed.length}`)}</Text>
      </Pressable>}
      <Body muted>{t(`Вы прочитали ${read} ${freeChapterLabel}`, `You have read ${read} free ${read === 1 ? 'section' : 'sections'}`)}</Body>
    </>}
    </LuxCard>
  </View>;
}
