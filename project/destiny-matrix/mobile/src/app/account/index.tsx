import { useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { TabHeading } from '../../components/TabHeading';
import { useApp } from '../../state/AppState';
import { useRemote } from '../../state/useRemote';
import { isIndividualPage, isNotifications, isReading, isReadingList, isUser } from '../../native/contracts';
import { IndividualRow, byCabinetOrder } from '../../components/IndividualRow';
import { isEmpty, isRecord } from '../../native/http';
import { AppLink, useNavigate } from '../../components/AppLink';
import { Action, Body, Card, Field, Heading, Page, RemoteStatus, Segments, colors, fonts, styles } from '../../components/ui';
import { Icon } from '../../components/BrandArt';
import { ArcanumImage } from '../../components/ArcanumImage';
import { MatrixMap } from '../../components/MatrixMap';
import { computePair, pointsOf } from '@/lib/pair/engine';
import { forLocale as matrixForLocale } from '@/lib/matrix';
import type { ReadingItem } from '@/lib/api';
import { LinearGradient } from 'expo-linear-gradient';
import { LuxCard, NightSurface } from '../../components/lux/Surfaces';
import { LuxButton } from '../../components/lux/LuxButton';
import { refreshUnread, useUnread } from '../../state/unread';
import { useMe } from '../../state/Me';
import { productAccess } from '../../state/useProductAccess';
import { lux, ringFill } from '../../components/lux/palette';
import { c, themed } from '../../theme/scheme';
import { CARD } from '../../components/cardSize';
import { pairOnToday } from '@/lib/today/close';
import { dmy } from '@/lib/today/model';
import { todayPhrases } from '@/lib/today/phrases';


function ReadingRow({ row, reload, me }: { row: ReadingItem; reload: () => void; me?: string }) {
  const { t, api, locale } = useApp();
  const navigate = useNavigate();
  const [rename, setRename] = useState(false);
  const [title, setTitle] = useState(row.title ?? '');
  let points: Record<string, number> | null = null;
  try {
    if (row.product === 'personal' && row.birth) {
      points = pointsOf(matrixForLocale(locale).calculate(row.birth, row.sex === 'm' ? 'm' : 'f'));
    } else if (row.product === 'pair' && isRecord(row.inputs.a) && isRecord(row.inputs.b)
      && typeof row.inputs.a.birth === 'string' && typeof row.inputs.b.birth === 'string') {
      points = computePair(row.inputs.a.birth, row.inputs.b.birth, locale).p;
    }
  } catch { /* Invalid historical dates still retain their reading link. */ }
  return <LuxCard><Pressable accessibilityRole="link" onPress={() => { void navigate(row.product === 'personal' ? `/matrices/${row.id}` : `/readings/${row.id}`).catch(e => Alert.alert(String(e.message))); }}
    style={({ pressed }) => ({ flexDirection: 'row', gap: 14, alignItems: 'center', opacity: pressed ? 0.7 : 1 })}>
    {points ? <View pointerEvents="none" style={{ width: 96 }}>
      <MatrixMap points={points} miniature variant={row.product === 'pair' ? 'pair' : undefined} />
    </View> : <View style={{ padding: 14 }}>
      <Icon name={row.product === 'pair' ? 'pair' : 'matrix'} size={40} color={colors.gold} />
    </View>}
    <View style={{ flex: 1, gap: 4 }}>
      <Text style={[styles.eyebrow, a.kicker]}>{row.product === 'pair' ? t('Совместимость', 'Compatibility') : t('Личная матрица', 'Personal matrix')}</Text>
      <Text style={a.rowTitle}>{row.title || row.birth || (typeof row.inputs.a === 'object' ? t('Пара', 'Pair') : t('Матрица', 'Matrix'))}</Text>
      {row.product === 'pair' && isRecord(row.inputs.a) && isRecord(row.inputs.b) && typeof row.inputs.a.birth === 'string' && typeof row.inputs.b.birth === 'string'
        && <Text testID={`reading-dates-${row.id}`} style={a.rowDates}>{`${dmy(row.inputs.a.birth)} + ${dmy(row.inputs.b.birth)}`}</Text>}
      {row.product === 'personal' && row.birth && <Text testID={`reading-dates-${row.id}`} style={a.rowDates}>{dmy(row.birth)}</Text>}
    </View>
    <Icon name="arrow" size={17} color={colors.gold} />
  </Pressable>
    {rename && <><Field label={t('Подпись', 'Label')} value={title} onChangeText={setTitle} maxLength={200} /><Action secondary title={t('Сохранить', 'Save')} onPress={async () => {
      await api(`/readings/${row.id}`, isReading, { method: 'PATCH', body: { title } }); setRename(false); reload();
    }} /></>}
    <View style={[styles.row, { justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 2 }]}>
      <View style={{ flexShrink: 1 }}><Body muted>{row.access === 'locked' ? t('Бесплатная часть', 'Free preview') : row.access_until ? `${t('Доступ до', 'Available until')} ${new Date(row.access_until).toLocaleDateString(locale === 'ru' ? 'ru-RU' : 'en-GB')}` : t('Доступ открыт', 'Access unlocked')}</Body></View>
      <Pressable accessibilityRole="button" onPress={() => setRename(!rename)} style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 }}><Text style={styles.muted}>{rename ? t('Отмена', 'Cancel') : t('Переименовать', 'Rename')}</Text></Pressable>
      {row.can_delete && <Pressable accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 }} onPress={() => {
        Alert.alert(t('Удалить разбор из личного кабинета?', 'Remove this reading from your account?'), '', [{ text: t('Отмена', 'Cancel'), style: 'cancel' }, {
          text: t('Удалить', 'Remove'), style: 'destructive', onPress: () => { void api(`/readings/${row.id}`, isEmpty, { method: 'DELETE' }).then(reload).catch(e => Alert.alert(t('Не удалось удалить', 'Unable to remove'), String(e.message))); },
        }]);
      }}><Text style={[styles.muted, { color: colors.error }]}>{t('Удалить из кабинета', 'Remove from account')}</Text></Pressable>}</View>
    {pairOnToday(row, me) && <View testID={`pair-today-${row.id}`} style={[styles.row, { justifyContent: 'space-between' }]}>
      <View style={{ flexShrink: 1 }}><Body muted>{todayPhrases(locale).onToday(!!row.today_hidden).state}</Body></View>
      <Pressable testID={`pair-today-toggle-${row.id}`} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 }}
        onPress={() => { void api(`/readings/${row.id}/today`, isRecord, { method: 'POST', body: { shown: !!row.today_hidden } }).then(reload).catch(e => Alert.alert(String(e.message))); }}>
        <Text style={styles.muted}>{todayPhrases(locale).onToday(!!row.today_hidden).act}</Text></Pressable>
    </View>}
  </LuxCard>;
}
const FILTERS = ['all', 'personal', 'pair', 'individual'] as const;
type ReadingFilter = typeof FILTERS[number];

export default function Account() {
  const { session, t, api, locale } = useApp();
  const { me: myDate } = useMe();
  const engine = matrixForLocale(locale);
  const navigate = useNavigate();
  const { tab: opened, filter } = useLocalSearchParams<{ tab?: string; filter?: string }>();
  const [tab, setTab] = useState<'readings' | 'notifications'>(opened === 'notifications' ? 'notifications' : 'readings');
  const me = useRemote(session && !session.deletion ? '/auth/me' : null, isUser, { private: true });
  const readings = useRemote(session && !session.deletion ? '/readings' : null, isReadingList, { private: true });
  // individual readings are a separate list on the site too (the cabinet's «Индивидуальные» filter)
  const individual = useRemote(session && !session.deletion ? '/individual-readings?page=1&page_size=20' : null, isIndividualPage, { private: true });
  // the site cabinet's filters; a link with ?filter= (the notification «Мои разборы») opens one of them
  const asked: ReadingFilter = FILTERS.includes(filter as ReadingFilter) ? filter as ReadingFilter : 'all';
  const [shown, setShown] = useState<ReadingFilter>(asked);
  const [seenFilter, setSeenFilter] = useState(asked);
  if (seenFilter !== asked) { setSeenFilter(asked); setShown(asked); }
  const regular = shown === 'individual' ? [] : readings.data?.items.filter(row => shown === 'all' ? ['personal', 'pair'].includes(row.product) : row.product === shown) ?? [];
  const showIndividual = shown === 'all' || shown === 'individual';
  const filterName: Record<ReadingFilter, string> = { all: t('Все', 'All'), personal: t('Личные', 'Personal'), pair: t('Совместимость', 'Compatibility'), individual: t('Индивидуальные', 'Individual') };
  // a subscription is the same whether it was bought or granted: only the date matters
  const plan = me.data?.access && me.data.access.all_free !== true
    ? [productAccess(me.data.access, 'personal'), productAccess(me.data.access, 'pair')].find(item => item.unlimited) : undefined;
  const notices = useRemote(session && !session.deletion && tab === 'notifications' ? '/notifications?page_size=50' : null, isNotifications, { private: true });
  const unread = useUnread();
  return <Page>
    <TabHeading luxury title={t('Кабинет', 'Account')} settings />
    {!session ? <NightSurface>
      <Text accessibilityRole="header" style={{ fontFamily: fonts.display, fontVariant: ['lining-nums'], fontSize: 32, lineHeight: 38, color: lux.cream }}>{t('Ваши разборы — рядом', 'Your readings, together')}</Text>
      <Text style={{ fontFamily: fonts.body, fontSize: 15, lineHeight: 23, color: c('#d6e2dc') }}>{t('Войдите, чтобы открыть сохранённые даты и покупки.', 'Sign in to open saved dates and purchases.')}</Text>
      <LuxButton tone="gold" title={t('Войти', 'Sign in')} onPress={() => navigate('/login')} />
      <Pressable accessibilityRole="link" onPress={() => { void navigate('/register'); }} style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ fontFamily: fonts.bold, fontSize: 13, color: c('#7fc9bf') }}>{t('Создать аккаунт', 'Create account')}</Text>
      </Pressable>
    </NightSurface> : session.deletion ?
      <Card><Body>{t('Аккаунт ожидает удаления.', 'Account deletion is pending.')}</Body><AppLink href="/settings" label={t('Восстановить аккаунт', 'Restore account')} /></Card> : <>
      <View testID="account-profile" style={a.profile}>
        <LinearGradient colors={ringFill()} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={a.avatarRing}>
          <View style={a.avatar}><Text style={a.initial}>{session.user.email.charAt(0).toUpperCase()}</Text></View>
        </LinearGradient>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={a.kick}>{t('Аккаунт', 'Account')}</Text>
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={a.email}>{me.data?.user.email ?? session.user.email}</Text>
          {plan && <Text testID="account-subscription" style={a.plan}>{plan.until
            ? t(`Подписка активна до ${new Date(plan.until).toLocaleDateString('ru-RU')}`, `Subscription active until ${new Date(plan.until).toLocaleDateString('en-GB')}`)
            : t('Подписка активна', 'Subscription active')}</Text>}
          <Pressable accessibilityRole="link" onPress={() => { void navigate('/settings'); }} hitSlop={6}
            style={({ pressed }) => [a.settings, pressed && { opacity: 0.6 }]}>
            <Text style={a.settingsText}>{t('Настройки аккаунта', 'Account settings')}</Text>
            <Icon name="arrow" size={14} color={c("#9ff0e8")} />
          </Pressable>
        </View>
      </View>
      <Segments value={tab} onChange={setTab} options={[{ value: 'readings', label: t('Мои разборы', 'My readings') }, { value: 'notifications', label: t('Уведомления', 'Notifications') + (unread > 0 ? ` ${unread}` : '') }]} />
      {tab === 'readings' ? <><RemoteStatus {...readings} />
        <View style={a.filters} accessibilityRole="radiogroup">
          {FILTERS.map(key => <Pressable key={key} testID={`account-filter-${key}`} accessibilityRole="radio" accessibilityState={{ selected: shown === key }}
            onPress={() => setShown(key)} style={({ pressed }) => [a.filter, shown === key && a.filterOn, pressed && { opacity: 0.7 }]}>
            <Text style={[a.filterText, shown === key && a.filterTextOn]}>{filterName[key]}</Text>
          </Pressable>)}
        </View>
        {regular.map(row => <ReadingRow key={row.id} row={row} reload={readings.reload} me={myDate?.birth} />)}
        {showIndividual && !!individual.data?.items.length && <View testID="account-individual"><LuxCard style={{ gap: 0 }}>
          <Text style={[styles.eyebrow, a.kicker]}>{t('Индивидуальные', 'Individual')}</Text>
          {byCabinetOrder(individual.data.items).map(row => <IndividualRow key={row.id} row={row} />)}
        </LuxCard></View>}
        {shown === 'individual' && individual.data?.items.length === 0 && <Card><Body muted>{t('Индивидуальных разборов пока нет', 'No individual readings yet')}</Body></Card>}
        {(shown === 'personal' || shown === 'pair') && readings.data && regular.length === 0 && <Card><Body muted>{t('Здесь пока нет сохранённых разборов', 'No saved readings here yet')}</Body></Card>}
        {shown === 'all' && readings.data?.items.length === 0 && !individual.data?.items.length && <Card><View style={{ alignItems: 'center', paddingVertical: 12 }}><View style={a.emptyCard}><ArcanumImage n={1} width={CARD.m} decorative /></View></View>
          <Heading>{t('Место для ваших разборов', 'A home for your readings')}</Heading>
          {myDate ? <>
            <Body muted>{t('Сохраните свою матрицу. Она появится здесь, чтобы вы могли вернуться к ней в любое время.', 'Save your chart. It will appear here, ready whenever you want to return.')}</Body>
            <Action testID="account-save-mine" title={t(`Сохранить мою матрицу · ${engine.birthLabel(myDate.birth)}`, `Save my chart · ${engine.birthLabel(myDate.birth)}`)} onPress={async () => {
              await api('/readings', isReading, { method: 'POST', body: { product: 'personal', inputs: { birth: myDate.birth, sex: myDate.sex }, title: '' } });
              readings.reload();
            }} />
          </> : <>
            <Body muted>{t('Сохраните свою матрицу после расчёта. Она появится здесь, чтобы вы могли вернуться к ней в любое время.', 'Save your chart after calculating it. It will appear here, ready whenever you want to return.')}</Body>
            <Action title={t('Рассчитать матрицу', 'Calculate my chart')} onPress={() => navigate('/calculate')} />
          </>}
        </Card>}
      </> : <><RemoteStatus {...notices} />
        {!!notices.data?.unread_count && <Action secondary title={t('Прочитать все', 'Mark all as read')} onPress={async () => { await api('/notifications/read-all', isRecord, { method: 'POST', body: { through_id: notices.data?.through_id } }); notices.reload(); refreshUnread(); }} />}
        {notices.data?.items.map(n => <Card key={n.delivery_id}><Heading>{n.title}</Heading>
          <Body muted>{new Date(n.delivered_at).toLocaleString(locale === 'ru' ? 'ru-RU' : 'en-GB', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}</Body><Body>{n.text}</Body>
          {!!n.action.href && <AppLink href={n.action.href} label={n.action.label} />}
          {!n.read_at && <Action secondary title={t('Прочитано', 'Mark as read')} onPress={async () => { await api(`/notifications/${n.delivery_id}/read`, isRecord, { method: 'POST', body: {} }); notices.reload(); refreshUnread(); }} />}
        </Card>)}
        {notices.data?.items.length === 0 && <Card><View style={{ alignSelf: 'flex-start', padding: 12, borderRadius: 30, backgroundColor: colors.card2 }}><Icon name="book" color={colors.gold} size={28} /></View>
          <Heading>{t('Новых уведомлений нет', 'No notifications yet')}</Heading><Body muted>{t('Сообщения о ваших разборах и аккаунте будут здесь.', 'Updates about your readings and account will appear here.')}</Body>
        </Card>}
      </>}
    </>}
  </Page>;
}

const a = themed(() => StyleSheet.create({
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  filter: { minHeight: 36, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: c('#d6c39a'), justifyContent: 'center' },
  filterOn: { backgroundColor: colors.paper, borderColor: c('#c8ac70') },
  filterText: { fontFamily: fonts.body, fontSize: 13, color: colors.muted },
  filterTextOn: { fontFamily: fonts.bold, color: colors.ink },
  kicker: { color: lux.gold, letterSpacing: 1.8 },
  rowTitle: { fontFamily: fonts.display, fontVariant: ['lining-nums'], fontSize: 23, lineHeight: 29, paddingBottom: 2, color: colors.ink },
  rowDates: { fontFamily: fonts.body, fontVariant: ['lining-nums'], fontSize: 13, lineHeight: 18, color: colors.muted },
  profile: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 24, backgroundColor: c('#0b3a3c'),
    borderWidth: 1, borderColor: c('#b69a5c80'), boxShadow: c('0 18px 30px -18px #05272fcc') },
  kick: { fontFamily: fonts.bold, fontSize: 10, lineHeight: 15, letterSpacing: 2, textTransform: 'uppercase', color: c('#d8b766') },
  email: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: c('#f3ecd9') },
  plan: { fontFamily: fonts.bold, fontSize: 13, lineHeight: 19, color: c('#efd39a') },
  settings: { minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start' },
  settingsText: { fontFamily: fonts.bold, fontSize: 13.5, lineHeight: 20, color: c('#9ff0e8') },
  emptyCard: { transform: [{ rotate: '-5deg' }], borderRadius: 5, boxShadow: c('0 0 20px #d6bb7e55, 0 10px 16px -8px #4a3a1a80, 0 0 0 1px #d6bb7e') },
  avatarRing: { width: 58, height: 58, borderRadius: 29, padding: 2, boxShadow: c('0 6px 14px -6px #79551d80') },
  avatar: { flex: 1, borderRadius: 27, backgroundColor: lux.nightDeep, alignItems: 'center', justifyContent: 'center' },
  initial: { fontFamily: fonts.display, fontVariant: ['lining-nums'], fontSize: 30, color: lux.goldLight },
}));
