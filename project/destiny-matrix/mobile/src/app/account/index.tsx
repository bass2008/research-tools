import { useEffect, useMemo, useState } from 'react';
import { router, useLocalSearchParams, useNavigation, type Href } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { TabHeading } from '../../components/TabHeading';
import { useApp } from '../../state/AppState';
import { useRemote } from '../../state/useRemote';
import { isIndividualPage, isNotifications, isReading, isReadingList, isUser } from '../../native/contracts';
import { IndividualCard, ReadingCard } from '../../components/CabinetCard';
import { AppTabBar, tabHref } from '../../components/AppTabBar';
import { NewReadingFab, NewReadingSlot, createNewReadingHost } from '../../components/NewReadingFab';
import { individualAt } from '@/lib/individualReading';
import { isRecord } from '../../native/http';
import { AppLink, useNavigate } from '../../components/AppLink';
import { Action, Body, Card, Heading, Page, RemoteStatus, Segments, colors, fonts } from '../../components/ui';
import { Icon } from '../../components/BrandArt';
import { ArcanumImage } from '../../components/ArcanumImage';
import { forLocale as matrixForLocale } from '@/lib/matrix';
import { LinearGradient } from 'expo-linear-gradient';
import { NightSurface } from '../../components/lux/Surfaces';
import { LuxButton } from '../../components/lux/LuxButton';
import { refreshUnread, useUnread } from '../../state/unread';
import { onPush } from '../../native/push';
import { useMe } from '../../state/Me';
import { productAccess } from '../../state/useProductAccess';
import { lux, ringFill } from '../../components/lux/palette';
import { c, themed } from '../../theme/scheme';
import { CARD } from '../../components/cardSize';
import { AfterArrival } from '../../components/AfterArrival';
import { useDesign } from '../../state/Design';
import { TabBarSlot } from '../../components/tabBarSlot';
import { TopBar } from '../../components/TopBar';
import { openTab, returnToTab } from '../../native/tabs';

const NOTICE_PAGE = 50;


const FILTERS = ['all', 'personal', 'pair', 'individual'] as const;
type ReadingFilter = typeof FILTERS[number];

export default function Account() {
  const { session, t, api, locale } = useApp();
  const { me: myDate } = useMe();
  const engine = matrixForLocale(locale);
  const navigate = useNavigate();
  const navigation = useNavigation();
  const { tab: opened, filter } = useLocalSearchParams<{ tab?: string; filter?: string }>();
  // the tab lives in the address: the top bar's bell opens the notifications on this very screen
  const tab = opened === 'notifications' ? 'notifications' : 'readings';
  const setTab = (value: 'readings' | 'notifications') => router.setParams({ tab: value });
  const me = useRemote(session && !session.deletion ? '/auth/me' : null, isUser, { private: true });
  const readings = useRemote(session && !session.deletion ? '/readings' : null, isReadingList, { private: true });
  // individual readings are a separate list on the site too (the cabinet's «Индивидуальные» filter)
  const individual = useRemote(session && !session.deletion ? '/individual-readings?page=1&page_size=100' : null, isIndividualPage, { private: true });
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
  // every notification, a page of 50 at a time, newest first
  const [noticePage, setNoticePage] = useState(1);
  // unread first and by default, as on the site
  const [noticeUnread, setNoticeUnread] = useState(true);
  const notices = useRemote(session && !session.deletion && tab === 'notifications' ? `/notifications?page=${noticePage}&page_size=${NOTICE_PAGE}&unread_only=${noticeUnread}` : null, isNotifications, { private: true });
  const dateLocale = locale === 'ru' ? 'ru-RU' : 'en-GB';
  const dayKey = (at: string) => new Date(at).toLocaleDateString(dateLocale);
  const dayLabel = (at: string) => {
    const day = new Date(at), today = new Date(), yesterday = new Date();
    yesterday.setDate(today.getDate() - 1);
    const label = day.toLocaleDateString(dateLocale, { day: 'numeric', month: 'long', ...(day.getFullYear() !== today.getFullYear() ? { year: 'numeric' as const } : {}) });
    return label + (dayKey(at) === dayKey(today.toISOString()) ? t(' · сегодня', ' · today') : dayKey(at) === dayKey(yesterday.toISOString()) ? t(' · вчера', ' · yesterday') : '');
  };
  const { reload: reloadNotices } = notices;
  useEffect(() => onPush(reloadNotices), [reloadNotices]);
  const noticeTotal = typeof (notices.data as { total?: unknown } | undefined)?.total === 'number' ? (notices.data as { total: number }).total : 0;
  const noticePages = Math.max(1, Math.ceil(noticeTotal / NOTICE_PAGE));
  const unread = useUnread();
  const { design } = useDesign();
  // in the cabinet itself the bar must not stack a second cabinet over it; one element, or every render here redraws it
  const topBar = useMemo(() => <TopBar inAccount />, []);
  const [newReading] = useState(createNewReadingHost);
  return <TabBarSlot.Provider value={topBar}><NewReadingSlot.Provider value={newReading}><View style={{ flex: 1 }}><Page tab bottomInset={false}>
    <TabHeading luxury title={t('Кабинет', 'Account')} settings />
    <AfterArrival style={{ gap: design.spacing }}>{!session ? <NightSurface>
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
        {/* one full-width strip: every filter visible at once, the longer names get the room */}
        <View style={a.filters} accessibilityRole="radiogroup">
          {FILTERS.map(key => <Pressable key={key} testID={`account-filter-${key}`} accessibilityRole="radio" accessibilityState={{ selected: shown === key }}
            onPress={() => setShown(key)} style={({ pressed }) => [a.filter, shown === key && a.filterOn, pressed && { opacity: 0.7 }]}>
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.78} style={[a.filterText, shown === key && a.filterTextOn]}>{filterName[key]}</Text>
          </Pressable>)}
        </View>
        {/* one list in the site's order: the newest first, individual readings among the rest */}
        <View testID="account-readings" style={{ gap: 18 }}>{[
          ...regular.map(row => ({ at: Date.parse(row.created_at), card: <ReadingCard key={`r${row.id}`} row={row} reload={readings.reload} me={myDate?.birth} /> })),
          ...(showIndividual ? individual.data?.items ?? [] : []).map(row => ({ at: individualAt(row), card: <IndividualCard key={`i${row.id}`} row={row} /> })),
        ].sort((x, y) => (y.at || 0) - (x.at || 0)).map(x => x.card)}</View>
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
        <View style={{ height: 76 }} />
      </> : <><View style={a.filters} accessibilityRole="radiogroup">
          {([true, false] as const).map(value => <Pressable key={String(value)} testID={`notices-filter-${value ? 'unread' : 'all'}`} accessibilityRole="radio" accessibilityState={{ selected: noticeUnread === value }}
            onPress={() => { setNoticeUnread(value); setNoticePage(1); }} style={({ pressed }) => [a.filter, noticeUnread === value && a.filterOn, pressed && { opacity: 0.7 }]}>
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.78} style={[a.filterText, noticeUnread === value && a.filterTextOn]}>{value ? t('Непрочитанные', 'Unread') : t('Все', 'All')}</Text>
          </Pressable>)}
        </View>
        <RemoteStatus {...notices} />
        {!!notices.data?.unread_count && <Action secondary title={t('Прочитать все', 'Mark all as read')} onPress={async () => { await api('/notifications/read-all', isRecord, { method: 'POST', body: { through_id: notices.data?.through_id } }); notices.reload(); refreshUnread(); }} />}
        {notices.data?.items.map((n, i, all) => <View key={n.delivery_id} style={{ gap: 10 }}>
          {(i === 0 || dayKey(all[i - 1].delivered_at) !== dayKey(n.delivered_at)) && <Text testID="notices-day" style={a.noticeDay}>{dayLabel(n.delivered_at)}</Text>}
          <Card><Heading>{n.title}</Heading>
          <Body muted>{new Date(n.delivered_at).toLocaleTimeString(dateLocale, { hour: '2-digit', minute: '2-digit' })}</Body><Body>{n.text}</Body>
          {!!n.action.href && <AppLink href={n.action.href} label={n.action.label} />}
          {!n.read_at && <Action secondary title={t('Прочитано', 'Mark as read')} onPress={async () => { await api(`/notifications/${n.delivery_id}/read`, isRecord, { method: 'POST', body: {} }); notices.reload(); refreshUnread(); }} />}
        </Card></View>)}
        {noticePages > 1 && <View testID="notices-pages" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <Action secondary testID="notices-newer" disabled={noticePage <= 1} title={t('← Новее', '← Newer')} onPress={() => setNoticePage(p => Math.max(1, p - 1))} />
          <Body muted>{t(`${noticePage} из ${noticePages}`, `${noticePage} of ${noticePages}`)}</Body>
          <Action secondary testID="notices-older" disabled={noticePage >= noticePages} title={t('Старее →', 'Older →')} onPress={() => setNoticePage(p => Math.min(noticePages, p + 1))} />
        </View>}
        {notices.data?.items.length === 0 && noticePage === 1 && <Card><View style={{ alignSelf: 'flex-start', padding: 12, borderRadius: 30, backgroundColor: colors.card2 }}><Icon name="book" color={colors.gold} size={28} /></View>
          <Heading>{noticeUnread ? t('Нет непрочитанных уведомлений', 'No unread notifications') : t('Уведомлений пока нет', 'No notifications yet')}</Heading><Body muted>{t('Сообщения о ваших разборах и аккаунте будут здесь.', 'Updates about your readings and account will appear here.')}</Body>
        </Card>}
      </>}
    </>}</AfterArrival>
  </Page>
    <AppTabBar active={null} onSelect={name => { if (!returnToTab(navigation, name)) openTab(tabHref(name) as Href); }} />
    <NewReadingFab host={newReading} />
  </View></NewReadingSlot.Provider></TabBarSlot.Provider>;
}

const a = themed(() => StyleSheet.create({
  filters: { flexDirection: 'row', gap: 2, padding: 3, borderRadius: 999, borderWidth: 1, borderColor: c('#d6c39a'), backgroundColor: c('#e7dcc680') },
  filter: { flexGrow: 1, flexShrink: 1, flexBasis: 'auto', minHeight: 38, paddingHorizontal: 9, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  filterOn: { backgroundColor: colors.paper, boxShadow: c('0 2px 6px -2px #6650254d, 0 0 0 1px #c8ac70') },
  filterText: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: colors.muted },
  filterTextOn: { fontFamily: fonts.bold, color: colors.ink },
  noticeDay: { fontFamily: fonts.bold, fontSize: 12, lineHeight: 16, letterSpacing: 1.2, textTransform: 'uppercase', color: colors.muted, marginTop: 6 },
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
