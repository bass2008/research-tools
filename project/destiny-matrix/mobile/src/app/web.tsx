import { Stack, useLocalSearchParams } from 'expo-router';
import { useApp } from '../state/AppState';
import { WebPage, inWindow } from '../components/WebPage';
import { Body, Page } from '../components/ui';

export default function Web() {
  const { path = '' } = useLocalSearchParams<{ path?: string }>();
  const { t } = useApp();
  const page = path.split(/[?#]/)[0];
  const legal: Record<string, string> = { '/terms': t('Оферта', 'Terms'), '/privacy': t('Конфиденциальность', 'Privacy'),
    '/refund': t('Возврат', 'Refunds'), '/contacts': t('Контакты', 'Contacts'), '/support': t('Поддержка', 'Support'),
    '/app-purchase-terms': t('Условия покупок', 'Purchase terms') };
  const title = legal[page] ?? (/^\/matrix\/individual-example\//.test(page) ? t('Пример разбора', 'Sample reading')
    : /^\/pay(\/|$)/.test(page) ? t('Купить', 'Buy') : t('Индивидуальный разбор', 'Individual reading'));
  if (!path.startsWith('/') || !inWindow(page)) return <Page><Body>{t('Страница не найдена', 'Page not found')}</Body></Page>;
  return <><Stack.Screen options={{ title }} /><WebPage path={path} /></>;
}
