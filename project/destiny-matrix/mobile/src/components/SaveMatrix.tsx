import { useState } from 'react';
import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { useApp } from '../state/AppState';
import { useRemote } from '../state/useRemote';
import { useMe } from '../state/Me';
import { isReading, isReadingList } from '../native/contracts';
import { authHref } from '../native/authReturn';
import { savedMatrix } from '../native/personalReading';
import { Action, Field, fonts } from './ui';
import { AppLink, useNavigate } from './AppLink';
import { LuxButton, LuxCard, NightSurface, lux } from './lux';
import { c, themed } from '../theme/scheme';

export function SaveMatrix({ birth, sex }: { birth: string; sex: string }) {
  const { session, api, t } = useApp();
  const { me } = useMe();
  const navigate = useNavigate();
  const [title, setTitle] = useState('');
  const readings = useRemote(session && !session.deletion ? '/readings' : null, isReadingList, { private: true });
  if (!session) return <NightSurface>
    <Text style={s.line}>{t('Матрица сохранится и будет на всех ваших устройствах.', 'The matrix will be saved and available on all your devices.')}</Text>
    <LuxButton testID="save-reading-auth" tone="gold" title={t('Войти и сохранить матрицу', 'Sign in to save the matrix')}
      onPress={() => navigate(authHref('login', `/report?${new URLSearchParams({ birth, sex })}`))} />
  </NightSurface>;
  if (savedMatrix(readings.data?.items ?? [], birth, sex)) return <View testID="matrix-saved" style={s.saved}>
    <Text style={s.savedText}>{t('Сохранено в кабинете', 'Saved to your account')}</Text>
    <AppLink href="/account" label={t('Кабинет', 'Account')} />
  </View>;
  return <LuxCard style={s.card}>
    <Field label={t('Имя или подпись (необязательно)', 'Name or label (optional)')} value={title} onChangeText={setTitle} maxLength={200} />
    <Action testID="save-reading" title={t('Сохранить в кабинет', 'Save to my account')} disabled={readings.loading} onPress={async () => {
      const row = await api('/readings', isReading, { method: 'POST',
        body: { product: 'personal', inputs: { birth, sex }, title } });
      readings.reload();
      // stays on the «Матрица» tab: my own date returns to my matrix, another one opens as the saved reading
      router.setParams(me?.birth === birth && me?.sex === sex ? { birth: undefined, sex: undefined } : { id: String(row.id), birth: undefined, sex: undefined });
    }} />
  </LuxCard>;
}

const s = themed(() => StyleSheet.create({
  line: { fontFamily: fonts.body, fontSize: 15, lineHeight: 23, color: c('#d6e2dc') },
  saved: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, borderRadius: 18, paddingHorizontal: 16, paddingVertical: 4,
    backgroundColor: lux.paper, borderWidth: 1, borderColor: c('#b69a5c55') },
  savedText: { flex: 1, fontFamily: fonts.bold, fontSize: 14, color: lux.ink },
  card: { gap: 12 },
}));
