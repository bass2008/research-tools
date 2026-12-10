import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeArea } from './safeArea';
import { LinearGradient } from 'expo-linear-gradient';
import { forLocale as arcanaForLocale } from '@/lib/arcana';
import { useApp } from '../state/AppState';
import { useDayJournal } from '../state/useDayJournal';
import { useDailySelection } from '../daily/DailyProvider';
import { pastDays } from '../native/dayJournal';
import { useNavigate } from './AppLink';
import { ArcanumImage } from './ArcanumImage';
import { GoldText, LuxCard, Ornament, lux } from './lux';
import { fonts } from './ui';
import { c, themed } from '../theme/scheme';
import { CARD } from './cardSize';

export function MyDays({ birth }: { birth: string }) {
  const { t, locale } = useApp();
  const { days, ready, error, journal } = useDayJournal(birth);
  const { dateKey } = useDailySelection();
  const navigate = useNavigate();
  const catalog = arcanaForLocale(locale);
  return <LinearGradient colors={[c('#fffaf0'), c('#eee6d6'), c('#e3d4b8')]} locations={[0, 0.5, 1]} style={s.fill}>
    <SafeArea edges={['left', 'right', 'bottom']} style={s.fill}>
      <FlatList testID="my-days-list" data={pastDays(days, dateKey)} keyExtractor={day => day.date}
        contentContainerStyle={s.page} ItemSeparatorComponent={() => <View style={s.separator} />}
        ListHeaderComponent={<View style={s.header}>
          <GoldText>{t('Мои дни', 'My days')}</GoldText>
          <Ornament />
        </View>}
        ListEmptyComponent={<View style={s.empty}>
          <Ornament />
          {error === 'read' ? <Pressable accessibilityRole="button" onPress={() => { void journal.load().catch(() => { /* quiet: the journal shows its own error */ }); }}>
            <Text accessibilityRole="alert" style={s.emptyText}>
              {t('Не удалось открыть дни. Нажмите, чтобы повторить.', 'Could not open your days. Tap to retry.')}
            </Text>
          </Pressable> : <Text testID="my-days-empty" style={s.emptyText}>
            {ready ? t('Здесь останутся дни, в которых вы нашли минуту для себя.',
              'The days you took a moment for yourself will stay here.') : t('Открываем ваши дни…', 'Opening your days…')}
          </Text>}
        </View>}
        renderItem={({ item }) => {
          const arcana = catalog.arcanum(item.arcanum);
          const [y, m, d] = item.date.split('-').map(Number);
          const label = new Date(y, m - 1, d, 12).toLocaleDateString(locale === 'ru' ? 'ru-RU' : 'en-GB', {
            day: 'numeric', month: 'long', year: 'numeric',
          });
          return <Pressable testID={`my-days-${item.date}`} accessibilityRole="link"
            onPress={() => navigate(`/encyclopedia/arcanum/${item.arcanum}`)}
            style={({ pressed }) => pressed && { opacity: 0.7 }}>
            <LuxCard style={s.row}>
              <ArcanumImage n={item.arcanum} width={CARD.s} decorative />
              <View style={s.content}>
                <Text style={s.date}>{label}</Text>
                <GoldText style={s.title}>{`${arcana.n} · ${arcana.title}`}</GoldText>
                {item.note.trim() ? <Text numberOfLines={2} style={s.note}>{item.note}</Text>
                  : <Text numberOfLines={2} style={s.short}>{arcana.short}</Text>}
              </View>
            </LuxCard>
          </Pressable>;
        }} />
    </SafeArea>
  </LinearGradient>;
}

const s = themed(() => StyleSheet.create({
  fill: { flex: 1 },
  page: { flexGrow: 1, padding: 18, paddingBottom: 32, width: '100%', maxWidth: 760, alignSelf: 'center' },
  header: { gap: 16, marginBottom: 24 },
  separator: { height: 14 },
  row: { flexDirection: 'row', gap: 16, alignItems: 'center', padding: 18 },
  content: { flex: 1, gap: 5 },
  date: { fontFamily: fonts.body, fontSize: 11, lineHeight: 18, color: lux.muted },
  title: { fontSize: 26, lineHeight: 30 },
  note: { borderLeftWidth: 2, borderLeftColor: lux.gold, paddingLeft: 10, marginTop: 3,
    fontFamily: fonts.body, fontSize: 13, lineHeight: 21, color: lux.ink },
  short: { fontFamily: fonts.body, fontSize: 13, lineHeight: 21, color: lux.muted },
  empty: { flex: 1, minHeight: 260, justifyContent: 'center', gap: 24, paddingHorizontal: 24, paddingBottom: 90 },
  emptyText: { fontFamily: fonts.display, fontSize: 29, lineHeight: 36, textAlign: 'center', color: lux.muted },
}));
