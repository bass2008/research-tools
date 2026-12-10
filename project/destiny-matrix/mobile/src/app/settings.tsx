import { useRef, useState } from 'react';
import { D } from '@/lib/i18n';
import { todayPhrases } from '@/lib/today/phrases';
import { Alert, Pressable, StyleSheet, Text, View, type ScrollViewInstance } from 'react-native';
import { usePalette } from '../state/Design';
import { router } from 'expo-router';
import { useMe } from '../state/Me';
import { useApp } from '../state/AppState';
import { useBilling } from '../state/Billing';
import { useRemote } from '../state/useRemote';
import { isSession, isUser } from '../native/contracts';
import { isRecord } from '../native/http';
import { refreshUnread } from '../state/unread';
import { config } from '../native/config';
import { versionLabel } from '../native/updates';
import { STANDS, basicFor, ping, toggleDevPanel, useDevPanel, type Stand } from '../native/stands';
import { perfAvailable, profilerAvailable, setRenderLog, startProfiling, stopProfiling, useRenderLog } from '../perf/PerformanceLogger';
import { sendCppCrashProbe, sendErrorProbe, sendNativeCrashProbe } from '../native/errors';
import { buildKind, buildLabel, pushLabel } from '../native/build';
import { pushProject, pushProvider } from '../native/push';
import { canClearAppData, clearAppData } from '../native/device';
import { AppLink } from '../components/AppLink';
import { ReminderSetting } from '../components/ReminderSetting';
import { googleProfileOf, VkProfileLink, vkProfileOf } from '../components/VkProfileLink';
import { Action, Body, Field, Page, RemoteStatus, Segments, styles } from '../components/ui';
import { useScheme } from '../theme/scheme';
import { changeScheme } from '../theme/schemeSwitch';

import { GoldText, LuxCard, NightSurface, Ornament, Reveal, TarotCard } from '../components/lux';
import { CARD } from '../components/cardSize';

const deleteOn = (iso: string, lang: 'ru' | 'en') => { const date = new Date(iso); return `${todayPhrases(lang).dayMonth(date)} ${date.getFullYear()}`; };

// «Изменить» beside a value: opens its form under it, as the password does
function ChangeToggle({ testID, onPress, label }: { testID: string; onPress: () => void; label?: string }) {
  const palette = usePalette();
  const { t } = useApp();
  return <Pressable accessibilityRole="button" testID={testID} onPress={onPress}
    style={({ pressed }) => ({ minWidth: 44, minHeight: 44, justifyContent: 'center', opacity: pressed ? 0.55 : 1 })}>
    <Text style={[styles.link, { color: palette.accent }]}>{label ?? t('Изменить', 'Change')}</Text>
  </Pressable>;
}

export default function Settings() {
  const { me: myDate, forgetOnSignOut } = useMe();
  const app = useApp(); const { session, t, api, locale, setLocale } = app;
  const billing = useBilling();
  const scheme = useScheme();
  const [current, setCurrent] = useState(''), [password, setPassword] = useState(''), [email, setEmail] = useState('');
  const [emailCurrent, setEmailCurrent] = useState(''), [deleteCurrent, setDeleteCurrent] = useState('');
  const [notice, setNotice] = useState(''), [passwordOpen, setPasswordOpen] = useState(false), [emailOpen, setEmailOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const dev = useDevPanel();
  const renderLog = useRenderLog();
  const [profile, setProfile] = useState('');
  const [testNotice, setTestNotice] = useState('');
  const taps = useRef<number[]>([]);
  const scrollRef = useRef<ScrollViewInstance>(null);
  // the panel opens under the last line of the page: the page goes down to it at once
  const toPanel = useRef(false);
  const [checks, setChecks] = useState<Partial<Record<Stand['id'], string>>>({});
  const tapVersion = () => {
    const now = Date.now();
    // five taps in a row, each within two seconds of the previous one
    taps.current = now - (taps.current[taps.current.length - 1] ?? 0) < 2000 ? [...taps.current, now] : [now];
    if (taps.current.length >= 5) { taps.current = []; toPanel.current = !dev; toggleDevPanel(); }
  };
  const standName = (id: Stand['id']) => ({ local: t('Локалхост', 'Localhost'), test: t('Тест', 'Test'), prod: t('Прод', 'Prod') })[id];
  // a stand is switched to only after its health/ping answers; switching signs out, the session belongs to the stand
  const connect = async (stand: Stand) => {
    const status = (text: string) => setChecks(c => ({ ...c, [stand.id]: text }));
    status(t('Проверяю связь…', 'Checking the connection…'));
    if (!(await ping(stand.base))) return status(t(`Нет связи с ${stand.base} за 10 с`, `No answer from ${stand.base} in 10 s`));
    if (stand.id === 'test' && !basicFor(stand.base)) return status(t('Связь есть, но в этой сборке нет пароля тестового контура (EXPO_PUBLIC_TEST_BASIC)', 'The stand answers, but this build has no test password (EXPO_PUBLIC_TEST_BASIC)'));
    if (stand.base !== app.base) await app.setBase(stand.base);
    status(t(`Связь есть · подключено к ${stand.base}`, `Connected to ${stand.base}`));
  };
  // Ping only checks the stand and how fast it answers, without switching to it
  const pingOnly = async (stand: Stand) => {
    const status = (text: string) => setChecks(c => ({ ...c, [stand.id]: text }));
    status(t('Пингую…', 'Pinging…'));
    const started = Date.now();
    const up = await ping(stand.base);
    const ms = Date.now() - started;
    status(up ? t(`Связь есть · ${ms} мс`, `Up · ${ms} ms`) : t(`Нет связи с ${stand.base} за 10 с`, `No answer from ${stand.base} in 10 s`));
  };
  const me = useRemote(session && !session.deletion ? '/auth/me' : null, isUser, { private: true });
  const hasPassword = (me.data?.user.has_password ?? session?.user.has_password) !== false;
  const viaVk = isRecord(me.data?.vk), viaGoogle = me.data?.google === true;
  const deletion = useRemote(session?.deletion ? '/mobile/account/deletion' : null, isRecord, { cache: false });
  const deleteTerms = (config.store === 'google' ? D.account.deleteTerms : config.store === 'apple' ? D.account.deleteTermsApple : D.account.deleteTermsStore)[locale];
  const cancellation = (isRecord(deletion.data?.deletion) ? deletion.data.deletion.renewal_cancellation : null) ?? session?.deletion?.renewal_cancellation;
  return <Page newReading={false} reveal key={session?.deletion ? 'deletion' : 'settings'} scrollRef={scrollRef}
    onContentSizeChange={() => { if (toPanel.current) { toPanel.current = false; scrollRef.current?.scrollToEnd({ animated: true }); } }}>
    <NightSurface>
      <View style={{ flexDirection: 'row', gap: 18, alignItems: 'center' }}>
        <View style={{ flex: 1 }}>
          <GoldText light>{t('Настройки', 'Settings')}</GoldText>
        </View>
        <TarotCard n={2} width={CARD.m} shine={false} />
      </View>
      <Ornament light />
    </NightSurface>
    {session?.deletion && <><Reveal><LuxCard><GoldText style={s.heading}>{t('Удаление аккаунта запрошено', 'Account deletion requested')}</GoldText>
      <Body>{`${D.account.deleteShared[locale]}. ${deleteTerms}`}</Body>
      <Body>{t(`Аккаунт будет удалён ${deleteOn(session.deletion.delete_at, 'ru')}.`, `The account will be deleted on ${deleteOn(session.deletion.delete_at, 'en')}.`)}</Body>
      <RemoteStatus {...deletion} />
      {config.store === 'google' && <><Body>{cancellation === 'complete'
        ? t('Автопродление отключено.', 'Automatic renewal is disabled.') : t('Отключение автопродления ожидает подтверждения Google. Сервер повторит попытку.', 'Google has not confirmed cancellation yet. The server will retry.')}</Body>
      {cancellation !== 'complete' && <AppLink testID="deletion-manage-subscription"
        href="https://play.google.com/store/account/subscriptions?sku=month&package=com.arcanasense.app"
        label={t('Управлять подпиской в Google Play', 'Manage subscription in Google Play')} />}</>}
      <Action testID="restore-account" title={t('Восстановить аккаунт', 'Restore account')} onPress={async () => {
        await app.authenticate(await api('/mobile/account/restore', isSession, { method: 'POST', body: {} }));
        setNotice(t('Аккаунт восстановлен. Автопродление остаётся выключенным.', 'Account restored. Automatic renewal remains disabled.')); router.replace('/account');
      }} />
    </LuxCard></Reveal></>}
    <ReminderSetting settings />
    <Reveal><LuxCard><GoldText style={s.heading}>{t('Моя дата', 'My birth date')}</GoldText>
      <View style={s.row}>
        <View style={s.value}>{myDate ? <Body>{myDate.birth.split('-').reverse().join('.')}</Body> : <Body muted>{t('Не указана', 'Not set')}</Body>}</View>
        <AppLink href="/my-date" testID="change-my-date" label={t('Изменить', 'Edit')} />
      </View>
    </LuxCard></Reveal>
    <Reveal><LuxCard><GoldText style={s.heading}>{t('Язык', 'Language')}</GoldText>
    <Segments value={locale} onChange={setLocale} options={[{ value: 'ru', label: 'Русский', testID: 'language-ru' }, { value: 'en', label: 'English', testID: 'language-en' }]} />
  </LuxCard></Reveal>
    <Reveal><LuxCard><GoldText style={s.heading}>{t('Оформление', 'Appearance')}</GoldText>
    <Segments value={scheme} onChange={changeScheme} options={[{ value: 'gold', label: t('Золотое', 'Gold'), testID: 'scheme-gold' }, { value: 'light', label: t('Серебристое', 'Silver'), testID: 'scheme-light' }]} />
  </LuxCard></Reveal>{notice && <Body>{notice}</Body>}
    {session?.deletion ? null : session ? <>
      <Reveal><LuxCard><GoldText style={s.heading}>{t('Почта', 'Email')}</GoldText>
        <View style={s.row}>
          <View style={s.value}><Body>{session.user.email}</Body></View>
          {hasPassword && <ChangeToggle testID="open-email" onPress={() => setEmailOpen(v => !v)} />}
        </View>
        <RemoteStatus {...me} />
        {me.data && <Body muted>{me.data.user.email_verified_at ? t('Подтверждена', 'Verified') : t('Не подтверждена', 'Not verified')}</Body>}
        {me.data && !me.data.user.email_verified_at && <Action secondary title={t('Подтвердить почту', 'Verify email')} onPress={async () => {
          await api('/auth/email/verification/request', isRecord, { method: 'POST', body: {} }); setNotice(t('Письмо отправлено. Перейдите по ссылке в письме.', 'Email sent. Follow the confirmation link.'));
        }} />}
        {hasPassword && emailOpen && <>
          <Field label={t('Новая почта', 'New email')} testID="new-email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" />
          <Field label={t('Текущий пароль', 'Current password')} testID="email-current-password" value={emailCurrent} onChangeText={setEmailCurrent} secureTextEntry autoCapitalize="none" />
          <Action secondary testID="change-email" title={t('Изменить почту', 'Change email')} onPress={async () => {
            await api('/auth/email/change/request', isRecord, { method: 'POST', body: { current_password: emailCurrent, new_email: email } });
            setEmailCurrent(''); setEmail(''); setEmailOpen(false);
            setNotice(t('Письма с подтверждением отправлены. Адрес изменится после необходимых подтверждений.', 'Confirmation emails sent. Your address changes after the required confirmations.'));
          }} />
        </>}
      </LuxCard></Reveal>
      <Reveal><LuxCard><GoldText style={s.heading}>{t('Вход и безопасность', 'Sign-in and security')}</GoldText>
        {!hasPassword && <>
          <Body>{viaVk
            ? t('Вы вошли через VK ID и ещё не задали пароль Arcana Sense. Для смены почты или удаления аккаунта сначала задайте пароль по ссылке в письме. Вход через VK ID сохранится.', 'You signed in with VK ID and have not set an Arcana Sense password. To change your email or delete your account, first set a password using the email link. VK ID sign-in will remain available.')
            : viaGoogle ? t('Вы вошли через Google и ещё не задали пароль Arcana Sense. Для смены почты или удаления аккаунта сначала задайте пароль по ссылке в письме. Вход через Google сохранится.', 'You signed in with Google and have not set an Arcana Sense password. To change your email or delete your account, first set a password using the email link. Google sign-in will remain available.')
            : t('У аккаунта пока нет пароля. Создайте пароль по ссылке из письма, чтобы входить, изменить почту или запросить удаление аккаунта.', 'This account has no password yet. Set a password by email to sign in, change your email address or request account deletion.')}</Body>
          <Action secondary testID="set-account-password" title={t('Задать пароль по почте', 'Set a password by email')} onPress={async () => {
            await api('/auth/reset/request', isRecord, { method: 'POST', anonymous: true, body: { email: me.data?.user.email ?? session.user.email } });
            setNotice(t('Письмо со ссылкой для создания пароля отправлено. Проверьте также папку «Спам».', 'A link to set your password has been sent. Check your spam folder too.'));
          }} />
        </>}
        {hasPassword && <View style={s.row}>
          <Body>{t('Пароль', 'Password')}</Body>
          <ChangeToggle testID="open-password" onPress={() => setPasswordOpen(v => !v)} />
        </View>}
        {hasPassword && passwordOpen && <>
          <Field label={t('Текущий пароль', 'Current password')} testID="current-password" value={current} onChangeText={setCurrent} secureTextEntry autoCapitalize="none" />
          <Field label={t('Новый пароль', 'New password')} testID="new-password" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" />
          <Action secondary testID="change-password" title={t('Сохранить пароль', 'Save password')} onPress={async () => {
            const result = await api('/auth/password/change', isSession, { method: 'POST', body: { current_password: current, new_password: password } });
            await app.authenticate(result); setCurrent(''); setPassword(''); setPasswordOpen(false); setNotice(t('Пароль изменён.', 'Password changed.'));
          }} />
        </>}
      </LuxCard></Reveal>
      {me.data && <VkProfileLink vk={vkProfileOf(me.data.vk)} google={googleProfileOf(me.data.google_profile)} hasPassword={hasPassword} onChange={me.reload} />}
      <Reveal><LuxCard><GoldText style={s.heading}>{t('Покупки', 'Purchases')}</GoldText><Action secondary title={t('Восстановить покупки', 'Restore purchases')} onPress={async () => { await billing.restore(); setNotice(t('Покупки проверены.', 'Purchases checked.')); }} />
        {billing.status?.subscriptions.map(s => <Body key={s.order_id}>{s.expires_at ? `${t('До', 'Until')} ${new Date(s.expires_at).toLocaleDateString(locale === 'ru' ? 'ru-RU' : 'en-GB')}` : ''} · {s.auto_renewing ? t('С автопродлением', 'Renews automatically') : t('Без автопродления', 'Renewal disabled')}</Body>)}
        {billing.status?.provider === 'google_play' && !!billing.status.subscriptions.length && <Action secondary title={t('Управлять подпиской в Google Play', 'Manage subscription in Google Play')} onPress={async () => {
          const { deepLinkToSubscriptions } = await import('expo-iap'); await deepLinkToSubscriptions({ skuAndroid: 'month', packageNameAndroid: 'com.arcanasense.app' });
        }} />}
        {billing.status?.provider === 'app_store' && !!billing.status.subscriptions.length && <Action secondary testID="manage-app-store" title={t('Управлять подпиской в App Store', 'Manage subscription in the App Store')} onPress={async () => {
          const { deepLinkToSubscriptions } = await import('expo-iap'); await deepLinkToSubscriptions({});
        }} />}
      </LuxCard></Reveal>
      <Reveal><LuxCard><View style={s.row}>
          <View style={s.value}><GoldText style={s.heading}>{t('Удаление аккаунта', 'Delete account')}</GoldText></View>
          <ChangeToggle testID="open-delete" onPress={() => setDeleteOpen(v => !v)}
            label={deleteOpen ? t('Свернуть', 'Collapse') : t('Развернуть', 'Expand')} />
        </View>
        {deleteOpen && <>
        <Body>{`${D.account.deleteShared[locale]}. ${deleteTerms}`}</Body>
        {hasPassword ? <Field label={t('Текущий пароль', 'Current password')} testID="delete-current-password" value={deleteCurrent} onChangeText={setDeleteCurrent} secureTextEntry autoCapitalize="none" />
          : <Body muted>{t('Сначала задайте пароль в блоке «Вход и безопасность», затем подтвердите им удаление.', 'First set a password in “Sign-in and security”, then use it to confirm deletion.')}</Body>}
        <Action secondary disabled={!hasPassword} testID="delete-account" title={t('Запросить удаление', 'Request deletion')} onPress={() => {
          Alert.alert(t('Удалить аккаунт?', 'Delete account?'), `${D.account.deleteShared[locale]}. ${deleteTerms}`, [
            { text: t('Отмена', 'Cancel'), style: 'cancel' }, { text: t('Удалить аккаунт', 'Delete account'), style: 'destructive', onPress: () => {
              void api('/mobile/account/delete', isSession, { method: 'POST', body: { current_password: deleteCurrent } }).then(app.authenticate)
                .then(() => { setDeleteCurrent(''); setCurrent(''); setPassword(''); setNotice(''); }).catch(e => Alert.alert(t('Не удалось удалить', 'Unable to delete'), e.message));
            } },
          ]);
        }} />
        </>}
      </LuxCard></Reveal>
    </> : <Reveal><LuxCard><GoldText style={s.heading}>{t('Аккаунт', 'Account')}</GoldText><AppLink href="/login" label={t('Войти', 'Sign in')} /></LuxCard></Reveal>}
    {session && <Action secondary testID="logout" title={t('Выйти', 'Sign out')} onPress={async () => { await app.logout(); await forgetOnSignOut(); router.replace('/account'); }} />}
    <Reveal><LuxCard><AppLink href="/support" label={t('Поддержка', 'Support')} /><AppLink href="/contacts" label={t('Контакты', 'Contact')} /><AppLink href="/privacy" label={t('Конфиденциальность', 'Privacy')} /><AppLink href="/terms" label={t('Условия', 'Terms')} /><AppLink testID="settings-refund" href="/refund" label={D.nav.refund[locale]} /></LuxCard></Reveal>
    {/* five taps on the version open the developer panel under it, five more hide it */}
    <Pressable testID="app-version" onPress={tapVersion} style={{ minHeight: 44, justifyContent: 'center' }}><Body muted>{`${t('Версия', 'Version')} ${versionLabel()}`}</Body></Pressable>
    {dev && <View testID="dev-panel" collapsable={false}><LuxCard><GoldText style={s.heading}>{t('Разработка', 'Development')}</GoldText>
      <View testID="dev-base"><Body>{`${t('Сервер', 'Server')}: ${app.base}`}</Body></View>
      <View testID="dev-build"><Body>{`${t('Сборка', 'Build')}: ${buildLabel(buildKind(), t)}`}</Body></View>
      <View testID="dev-push"><Body>{`${t('Пуши', 'Pushes')}: ${pushLabel(pushProvider(), pushProject(), t)}`}</Body></View>
      <Body muted>{t('Переключение стенда выходит из аккаунта.', 'Switching the stand signs you out.')}</Body>
      {STANDS.map(stand => <View key={stand.id} style={{ gap: 4 }}>
        <View style={s.stand}>
          <View style={{ flex: 1 }}><Action secondary testID={`stand-${stand.id}`} title={`${standName(stand.id)}${app.base === stand.base ? ' ✓' : ''}`} onPress={() => connect(stand)} /></View>
          <Action secondary testID={`ping-${stand.id}`} title="Ping" onPress={() => pingOnly(stand)} />
        </View>
        <Body muted>{stand.base}</Body>
        {!!checks[stand.id] && <View testID={`stand-${stand.id}-status`}><Body>{checks[stand.id]}</Body></View>}
      </View>)}
      {billing.status?.provider === 'mock' && <><Body>{t('Страна тестового магазина', 'Mock storefront country')}: {billing.country}</Body><View style={styles.row}>
        <Action testID="mock-country-ru" title="RU" secondary onPress={() => billing.setMockCountry('RU')} /><Action testID="mock-country-us" title="US" secondary onPress={() => billing.setMockCountry('US')} />
      </View>{billing.receipt && <><Body>{billing.receipt.state}</Body>{(['pending', 'purchased', 'refunded', 'grace', 'hold', 'expired', 'renewed', 'canceled'] as const).map(state =>
        <Action key={state} testID={`mock-${state}`} title={`Mock: ${state}`} secondary onPress={() => billing.simulate(state)} />)}</>}</>}
      {!!billing.error && <Body muted>{billing.error}</Body>}
      {perfAvailable() && <>
        <View testID="perf-renders-state"><Body>{renderLog ? t('Журнал перерисовок сейчас включён', 'Render log is on now') : t('Журнал перерисовок сейчас выключен', 'Render log is off now')}</Body></View>
        <Body muted>{t('Пишет в журнал телефона (logcat), что перерисовалось и почему: схемы, круги, экраны разборов. Читает его perf.py measure … --renders. Остаётся включённым и после перезапуска приложения.', 'Writes to the phone log (logcat) what re-rendered and why: charts, dials, reading screens. perf.py measure … --renders reads it. Stays on after the app restarts.')}</Body>
        <Action secondary testID="perf-renders" title={renderLog ? t('Выключить журнал перерисовок', 'Turn the render log off') : t('Включить журнал перерисовок', 'Turn the render log on')} onPress={() => setRenderLog(!renderLog)} />
        {profilerAvailable() && <View style={styles.row}>
          <Action secondary testID="perf-profile-start" title={t('Профиль JS: старт', 'JS profile: start')} onPress={() => { startProfiling(); setProfile(t('Профиль пишется…', 'Profiling…')); }} />
          <Action secondary testID="perf-profile-stop" title={t('Стоп', 'Stop')} onPress={() => setProfile(stopProfiling() ?? '')} />
        </View>}
        {!!profile && <Body muted>{profile}</Body>}
      </>}
      <Action secondary testID="test-notification" title={t('Тестовое уведомление', 'Test notification')} onPress={async () => {
        if (!session) return setTestNotice(t('Войдите в аккаунт: уведомление приходит в кабинет.', 'Sign in: the notification goes to your account.'));
        try {
          await api('/notifications/test', isRecord, { method: 'POST', body: {} });
          refreshUnread();
          setTestNotice(t('Отправлено: смотрите уведомления в кабинете приложения и на сайте.', 'Sent: see the notifications in the app’s account and on the website.'));
        } catch (e) { setTestNotice(e instanceof Error ? e.message : String(e)); }
      }} />
      {!!testNotice && <View testID="test-notification-status"><Body muted>{testNotice}</Body></View>}
      {!!config.errorsDsn && <Action secondary testID="error-probe" title={t('Проверить доставку ошибки', 'Test error delivery')} onPress={async () => { await sendErrorProbe(); setNotice(t('Тестовая ошибка отправлена.', 'Test error sent.')); }} />}
      {!!config.errorsDsn && <Action secondary testID="native-error-probe" title={t('Проверить падение Java · приложение закроется', 'Test Java crash · app will close')} onPress={() => {
        Alert.alert(t('Проверка сбоя Android', 'Android crash test'), t('Приложение закроется. Откройте его снова для отправки отчёта о тестовом сбое.', 'The app will close. Reopen it to send the test crash report.'), [
          { text: t('Отмена', 'Cancel'), style: 'cancel' },
          { text: t('Вызвать тестовый сбой', 'Test native crash'), style: 'destructive', onPress: sendNativeCrashProbe },
        ]);
      }} />}
      {!!config.errorsDsn && <Action secondary testID="cpp-crash-probe" title={t('Проверить падение в C++ · приложение закроется', 'Test C++ crash · app will close')} onPress={() => {
        Alert.alert(t('Проверка падения в C++', 'C++ crash test'), t('Приложение закроется. Откройте его снова: отчёт уйдёт при следующем запуске.', 'The app will close. Reopen it: the report goes at the next launch.'), [
          { text: t('Отмена', 'Cancel'), style: 'cancel' },
          { text: t('Вызвать падение', 'Crash it'), style: 'destructive', onPress: sendCppCrashProbe },
        ]);
      }} />}
      {canClearAppData() && <Action secondary testID="clear-app-data" title={t('Удалить кэш и данные', 'Clear cache and data')} onPress={() => {
        Alert.alert(t('Удалить кэш и данные?', 'Clear cache and data?'), t('Приложение выйдет из аккаунта, сотрёт все данные и кэши и закроется. При следующем запуске оно будет как после установки.', 'The app signs out, erases all its data and caches and closes. Next time it starts as if just installed.'), [
          { text: t('Отмена', 'Cancel'), style: 'cancel' },
          { text: t('Удалить и закрыть', 'Clear and close'), style: 'destructive', onPress: () => {
            void app.logout().catch(() => { /* quiet: clearAppData right after erases the storage anyway */ }).then(clearAppData).catch(e => Alert.alert(t('Не удалось очистить', 'Unable to clear'), e instanceof Error ? e.message : String(e)));
          } },
        ]);
      }} />}
    </LuxCard></View>}
  </Page>;
}

const s = StyleSheet.create({
  heading: { fontSize: 27, lineHeight: 33 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  value: { flex: 1, flexShrink: 1 },
  stand: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
