import { useState } from 'react';
import { router } from 'expo-router';
import { StyleSheet, Text } from 'react-native';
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
  return <SaveCard what="matrix" authReturn={`/report?${new URLSearchParams({ birth, sex })}`} busy={readings.loading}
    saved={!!savedMatrix(readings.data?.items ?? [], birth, sex)} onSave={async title => {
      const row = await api('/readings', isReading, { method: 'POST',
        body: { product: 'personal', inputs: { birth, sex }, title } });
      readings.reload();
      // stays on the «Матрица» tab: my own date returns to my matrix, another one opens as the saved reading
      router.setParams(me?.birth === birth && me?.sex === sex ? { birth: undefined, sex: undefined } : { id: String(row.id), birth: undefined, sex: undefined });
    }} />;
}

// Saving a reading to the account, one card for the matrix and the couple: sign in, save, or already saved
export function SaveCard({ what, authReturn, saved, busy = false, error, onSave }: {
  what: 'matrix' | 'pair'; authReturn: string; saved: boolean; busy?: boolean; error?: string; onSave: (title: string) => Promise<void>;
}) {
  const { session, t } = useApp();
  const navigate = useNavigate();
  const [title, setTitle] = useState('');
  const pair = what === 'pair';
  if (!session) return <NightSurface>
    <Text style={s.line}>{pair ? t('Пара сохранится и будет на всех ваших устройствах.', 'The couple will be saved and available on all your devices.')
      : t('Матрица сохранится и будет на всех ваших устройствах.', 'The matrix will be saved and available on all your devices.')}</Text>
    <LuxButton testID={pair ? 'save-pair-auth' : 'save-reading-auth'} tone="gold"
      title={pair ? t('Войти и сохранить пару', 'Sign in to save this couple') : t('Войти и сохранить матрицу', 'Sign in to save the matrix')}
      onPress={() => navigate(authHref('login', authReturn))} />
  </NightSurface>;
  // already in the account: nothing to offer and nothing to report (owner's rule 22.11.2026)
  if (saved) return null;
  return <LuxCard style={s.card}>
    {!!error && <Text testID="save-pair-error" accessibilityRole="alert" style={styles.error}>{error}</Text>}
    <Field label={pair ? t('Подпись пары (необязательно)', 'Couple label (optional)') : t('Имя или подпись (необязательно)', 'Name or label (optional)')}
      value={title} onChangeText={setTitle} maxLength={200} />
    <Action testID={pair ? 'save-pair' : 'save-reading'} title={t('Сохранить в кабинет', 'Save to my account')} disabled={busy} onPress={() => onSave(title)} />
  </LuxCard>;
}

const s = themed(() => StyleSheet.create({
  line: { fontFamily: fonts.body, fontSize: 15, lineHeight: 23, color: c('#d6e2dc') },
  card: { gap: 12 },
}));
