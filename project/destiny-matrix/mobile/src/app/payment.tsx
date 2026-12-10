import { useEffect, useState } from 'react';
import { report, reportedByRequest } from '../native/report';
import { trackPayment } from '../native/analytics';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useApp } from '../state/AppState';
import { ApiError, isRecord } from '../native/http';
import { Action, Page } from '../components/ui';
import { AppLink } from '../components/AppLink';
import { Entrance } from '../components/Entrance';
import { PurchaseComplete, PurchaseNotice } from '../components/PurchaseFeedback';

type Sync = { state: string; paid: boolean; reading_id: number | null; product: string | null; subscription: boolean; individual: boolean; until: string | null;
  amount?: number; currency?: string; tariff?: string;
  // an unpaid order: the buyer has paid nothing yet (closed the bank's form), or the bank is processing (api /payments/sync)
  waiting?: 'buyer' | 'bank' | null };
const isSync = (v: unknown): v is Sync => isRecord(v) && typeof v.state === 'string' && typeof v.paid === 'boolean';
const POLLS = 20;

// The bank's return: the order's outcome from our server, which asks the bank itself (/payments/sync).
export default function Payment() {
  const { order, latest } = useLocalSearchParams<{ order?: string; outcome?: string; latest?: string }>();
  const { api, t, locale, session, invalidateAccess } = useApp();
  const [orderId, setOrderId] = useState<string | null>(order ?? null);
  const [missing, setMissing] = useState(false);
  const [result, setResult] = useState<Sync | null>(null);
  const [error, setError] = useState('');
  const [round, setRound] = useState(0);
  const [waiting, setWaiting] = useState(true);

  // a closed bank tab returns nothing: the account's latest attempt is the one just started
  useEffect(() => {
    if (orderId || !latest || !session) return;
    void api('/payments', isRecord).then(list => {
      const item = Array.isArray(list.items) ? list.items.find(isRecord) : undefined;
      const fresh = item && typeof item.created_at === 'string' && Date.now() - Date.parse(item.created_at) < 3600_000;
      if (fresh && typeof item.order_id === 'string' && item.provider !== 'google_play') setOrderId(item.order_id);
      else setMissing(true);
    }).catch(e => {
      // the wait ends here too: «Проверяем оплату» used to spin on without a button when this request failed
      if (!reportedByRequest(e)) report('PaymentLatestFailed', e instanceof ApiError ? `status_${e.status}` : 'error', 'payment');
      setError(String(e.message)); setWaiting(false);
    });
  }, [api, latest, orderId, session]);

  useEffect(() => {
    if (!orderId || !session) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = async (n: number) => {
      try {
        const value = await api('/payments/sync', isSync, { method: 'POST', body: { order_id: orderId } });
        if (!alive) return;
        setResult(value);
        if (value.state === 'paid') { invalidateAccess(); setWaiting(false); }
        else if (value.state === 'new' && value.waiting !== 'buyer' && n < POLLS) timer = setTimeout(() => { void check(n + 1); }, 3000);
        else setWaiting(false);
      } catch (e) { if (alive) { setError(e instanceof Error ? e.message : String(e)); setWaiting(false); } }
    };
    void check(0);
    return () => { alive = false; if (timer) clearTimeout(timer); };
  }, [api, orderId, session, round, invalidateAccess]);

  useEffect(() => {
    if (!orderId || !result || waiting) return;
    const kind = result.individual ? 'individual' : result.subscription ? 'subscription' : result.product === 'pair' ? 'pair' : 'personal';
    void trackPayment(orderId, result.state, kind, typeof result.amount === 'number'
      ? { kopecks: result.amount, currency: result.currency ?? 'RUB', product: result.tariff ?? kind } : undefined).catch(() => { /* quiet: analytics is optional */ });
  }, [orderId, result, waiting]);

  const again = <Action secondary title={t('Проверить ещё раз', 'Check again')} onPress={() => { setWaiting(true); setError(''); setRound(n => n + 1); }} />;
  const toAccount = <AppLink href="/account" label={t('Перейти в кабинет', 'Go to account')} />;

  if (missing) return <Page newReading={false}><PurchaseNotice title={t('Оплата не завершена', 'Payment not completed')}
    description={t('Деньги не списаны. Вернитесь к выбору, когда будете готовы.', 'You have not been charged. Return to the options whenever you are ready.')}>
    <Action title={t('Вернуться', 'Go back')} onPress={() => router.back()} />
  </PurchaseNotice></Page>;

  if (result?.state === 'paid') {
    const kind = result.individual ? 'individual' : result.subscription ? 'subscription' : result.product === 'pair' ? 'pair' : 'personal';
    const href = kind === 'personal' && result.reading_id ? `/report?id=${result.reading_id}`
      : kind === 'pair' && result.reading_id ? `/reading/${result.reading_id}` : '/account';
    const until = result.until ? new Date(result.until).toLocaleDateString(locale === 'ru' ? 'ru-RU' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : null;
    const copy = {
      individual: [t('Заказ принят', 'Order received'), t('Автор начал работу над разбором. Когда он будет готов, придёт письмо и уведомление в кабинете.', 'The author has started your reading. You will get an email and a notification in your account when it is ready.')],
      subscription: [t('Подписка активна', 'Your subscription is active'), t('Личные матрицы и совместимость для любых дат — теперь в полном доступе.', 'Full personal and couple readings are now available for any dates.')],
      pair: [t('Разбор пары открыт', 'Your couple reading is unlocked'), t('Все сферы совместимости и разбор чакр пары доступны для чтения.', 'Every area of compatibility and your couple chakra reading are ready to explore.')],
      personal: [t('Разбор открыт', 'Your reading is unlocked'), t('Все разделы вашей личной матрицы доступны для чтения.', 'Every section of your personal reading is ready to explore.')],
    }[kind];
    return <Page newReading={false}><Entrance><PurchaseComplete
      cards={kind === 'subscription' ? [17, 21, 1] : kind === 'pair' ? [2, 6, 14] : kind === 'individual' ? [7, 4, 21] : [1, 9, 17]}
      eyebrow={t('Оплата прошла', 'Payment complete')} title={copy[0]} description={copy[1]}
      facts={[t('Чек отправлен на почту', 'The receipt is in your email'),
        kind === 'individual' ? t('Заказ виден в кабинете', 'The order is in your account') : t('Разбор хранится в кабинете', 'The reading is kept in your account'),
        until ? t(`Доступ до ${until}`, `Access until ${until}`) : kind === 'individual' ? t('Разбор остаётся у вас навсегда', 'The reading stays yours forever') : t('Доступ без ограничения срока', 'Access with no expiry')]}
      action={href === '/account' ? t('Мои разборы', 'My readings') : t('Открыть разбор', 'Open reading')}
      onRead={() => router.replace(href as Href)} /></Entrance></Page>;
  }

  if (result && ['failed', 'abandoned'].includes(result.state)) return <Page newReading={false}><PurchaseNotice error title={t('Оплата не прошла', 'Payment failed')}
    description={t('Деньги не списаны. Можно попробовать ещё раз или выбрать другой способ оплаты.', 'You have not been charged. Try again or choose another payment method.')}>
    <Action title={t('Попробовать снова', 'Try again')} onPress={() => router.back()} />{toAccount}
  </PurchaseNotice></Page>;

  // the bank's form was closed with nothing paid: «no need to pay again» would leave the buyer waiting for nothing
  if (result?.state === 'new' && result.waiting === 'buyer' && !waiting) return <Page newReading={false}><PurchaseNotice
    title={t('Оплата не завершена', 'Payment not completed')}
    description={t('Банк не получил оплату, деньги не списаны. Если вы только что заплатили, проверьте ещё раз через минуту.', 'The bank has received no payment and you have not been charged. If you have just paid, check again in a minute.')}>
    <Action testID="payment-back" title={t('Вернуться к оплате', 'Back to payment')} onPress={() => router.back()} />{again}{toAccount}
  </PurchaseNotice></Page>;

  if (result?.state === 'refunded') return <Page newReading={false}><PurchaseNotice title={t('Платёж возвращён', 'Payment refunded')}
    description={t('Деньги вернутся на карту в срок, который назначает банк.', 'The money returns to your card within the bank’s period.')}>{toAccount}</PurchaseNotice></Page>;

  if (error && !waiting) return <Page newReading={false}><PurchaseNotice error title={t('Не удалось проверить оплату', 'Could not check the payment')}
    description={t('Если деньги списаны, доступ откроется сам — повторно платить не нужно.', 'If you were charged, access opens by itself — there is no need to pay again.')} detail={error}>{again}{toAccount}</PurchaseNotice></Page>;

  return <Page newReading={false}><PurchaseNotice waiting={waiting} title={waiting ? t('Проверяем оплату', 'Checking the payment') : t('Банк ещё не подтвердил оплату', 'The bank has not confirmed the payment yet')}
    description={t('Доступ откроется, как только банк пришлёт подтверждение. Повторно платить не нужно.', 'Access opens as soon as the bank confirms. There is no need to pay again.')}>
    {!waiting && again}{!waiting && toAccount}
  </PurchaseNotice></Page>;
}
