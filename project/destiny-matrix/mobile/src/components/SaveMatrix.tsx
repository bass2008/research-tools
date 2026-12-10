import { useState } from 'react';
import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { useApp } from '../state/AppState';
import { useRemote } from '../state/useRemote';
import { useMe } from '../state/Me';
import { isReading, isReadingList } from '../native/contracts';
import { authHref } from '../native/authReturn';
import { savedMatrix } from '../native/personalReading';
import { Action, Field, fonts, styles } from './ui';
import { useNavigate } from './AppLink';
import { LuxButton, LuxCard, NightSurface } from './lux';
import { c, themed } from '../theme/scheme';

export function SaveMatrix({ birth, sex }: { birth: string; sex: string }) {
  const { session, api } = useApp();
  const { me } = useMe();
  const readings = useRemote(session && !session.deletion ? '/readings' : null, isReadingList, { private: true });
  return <SaveCard what="matrix" hideKey={`${birth}:${sex}`} authReturn={`/report?${new URLSearchParams({ birth, sex })}`} busy={readings.loading}
    saved={!!savedMatrix(readings.data?.items ?? [], birth, sex)} onSave={async title => {
      const row = await api('/readings', isReading, { method: 'POST',
        body: { product: 'personal', inputs: { birth, sex }, title } });
      readings.reload();
      // stays on the «Матрица» tab: my own date returns to my matrix, another one opens as the saved reading
      router.setParams(me?.birth === birth && me?.sex === sex ? { birth: undefined, sex: undefined } : { id: String(row.id), birth: undefined, sex: undefined });
    }} />;
}

// Saving a reading to the account, one card for the matrix and the couple: sign in, save, or already saved
// «Скрыть» puts the offer away for these dates only: another date brings it back (owner's rule 11.12.2026)
const hiddenOffer = (what: string) => `arcana.save-offer-hidden.${what}`;
function readHidden(what: string) {
  try { return SecureStore.getItem(hiddenOffer(what)); } catch { /* quiet: the offer shows again */ return null; }
}

export function SaveCard({ what, hideKey, authReturn, saved, busy = false, error, onSave }: {
  what: 'matrix' | 'pair'; hideKey: string; authReturn: string; saved: boolean; busy?: boolean; error?: string; onSave: (title: string) => Promise<void>;
}) {
  const { session, t } = useApp();
  const navigate = useNavigate();
  const [title, setTitle] = useState('');
  const [hidden, setHidden] = useState(() => readHidden(what));
  const pair = what === 'pair';
  if (hidden === hideKey) return null;
  const hide = <Action secondary testID={pair ? 'save-pair-hide' : 'save-reading-hide'} title={t('Скрыть', 'Hide')} onPress={() => {
    setHidden(hideKey);
    try { SecureStore.setItem(hiddenOffer(what), hideKey); } catch { /* quiet: hidden until the app restarts */ }
  }} />;
  if (!session) return <NightSurface>
    <Text style={s.line}>{pair ? t('Пара сохранится и будет на всех ваших устройствах.', 'The couple will be saved and available on all your devices.')
      : t('Матрица сохранится и будет на всех ваших устройствах.', 'The matrix will be saved and available on all your devices.')}</Text>
    <LuxButton testID={pair ? 'save-pair-auth' : 'save-reading-auth'} tone="gold"
      title={pair ? t('Войти и сохранить пару', 'Sign in to save this couple') : t('Войти и сохранить матрицу', 'Sign in to save the matrix')}
      onPress={() => navigate(authHref('login', authReturn))} />
    {hide}
  </NightSurface>;
  // already in the account: nothing to offer and nothing to report (owner's rule 22.11.2026)
  if (saved) return null;
  return <LuxCard style={s.card}>
    {!!error && <Text testID="save-pair-error" accessibilityRole="alert" style={styles.error}>{error}</Text>}
    <Field label={pair ? t('Подпись пары (необязательно)', 'Couple label (optional)') : t('Имя или подпись (необязательно)', 'Name or label (optional)')}
      value={title} onChangeText={setTitle} maxLength={200} />
    <View style={s.row}>
      <View style={{ flex: 1 }}><Action testID={pair ? 'save-pair' : 'save-reading'} title={t('Сохранить в кабинет', 'Save to my account')} disabled={busy} onPress={() => onSave(title)} /></View>
      {hide}
    </View>
  </LuxCard>;
}

const s = themed(() => StyleSheet.create({
  line: { fontFamily: fonts.body, fontSize: 15, lineHeight: 23, color: c('#d6e2dc') },
  card: { gap: 12 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
}));
