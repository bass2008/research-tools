import { expect, it } from '@jest/globals';
import { internalTarget } from '../navigation';
import { redirectSystemPath } from '../../app/+native-intent';
import appConfig from '../../../app.config';

it('keeps the Metro launcher out of product routing after activity recreation', () => {
  expect(redirectSystemPath({ path: 'exp+arcana-sense://expo-development-client/?url=http%3A%2F%2F127.0.0.1%3A8081', initial: true })).toBe('/');
});

it.each([
  ['/ru', '/', 'ru'],
  ['/en/account', '/account', 'en'],
  ['https://arcana-sense.ru/ru/matrices/42', '/report?id=42', 'ru'],
  ['https://test.arcana-sense.com/en/readings/9', '/reading/9', 'en'],
  ['https://arcana-sense.com/ru/report?m=30', '/report?id=30', 'ru'],
  ['https://arcana-sense.com/ru/account/delete', '/settings', 'ru'],
  ['https://arcana-sense.com/en/account/delete?from=email', '/settings?from=email', 'en'],
  ['/ru/encyclopedia/arcanum/5?tab=combos', '/encyclopedia/arcanum/5?tab=combos', 'ru'],
  ['/en/purchase?product=pair&id=8', '/purchase?product=pair&id=8', 'en'],
])('maps a supported website URL %s to its native route', (url, path, locale) => {
  expect(internalTarget(url)).toEqual({ path, locale });
});

it.each(['/reset', '/account/confirm'])('reads the existing e-mail fragment token on %s without losing its locale or kind', path => {
  const target = internalTarget(`https://arcana-sense.com/en${path}#token=single%2Buse%2Ftoken&kind=change_email`);
  expect(target.locale).toBe('en');
  expect(target.external).toBeUndefined();
  const url = new URL(target.path, 'https://native.invalid');
  expect(url.pathname).toBe(path);
  expect(url.searchParams.get('token')).toBe('single+use/token');
  expect(url.searchParams.get('kind')).toBe('change_email');
  expect(url.hash).toBe('');
});

it('uses the fragment token if an old query token is also present', () => {
  const result = internalTarget('/ru/reset?token=old#token=new');
  expect(result).toEqual({ locale: 'ru', path: '/reset?token=new' });
});

it.each(['/support', '/contacts', '/privacy', '/terms', '/refund', '/app-purchase-terms'])('opens the site’s own legal page inside the app: %s', path => {
  expect(internalTarget(`/en${path}`)).toEqual({ locale: 'en', path: `/web?path=${encodeURIComponent(path)}` });
});

it('opens individual readings, their samples and the bank return inside the app', () => {
  expect(internalTarget('https://arcana-sense.com/ru/matrix/individual/7')).toEqual({ locale: 'ru', path: '/individual-reading/7' });
  // the cabinet and the notifications give a ready reading by its public address
  expect(internalTarget('/ru/matrix/individual/5d1c2f0e-8b3a-4c6d-9e7f-0a1b2c3d4e5f')).toEqual({ locale: 'ru', path: '/individual-reading/5d1c2f0e-8b3a-4c6d-9e7f-0a1b2c3d4e5f' });
  expect(internalTarget('/en/matrix/individual-example/child')).toEqual({ locale: 'en', path: `/web?path=${encodeURIComponent('/matrix/individual-example/child')}` });
  expect(internalTarget('/ru/pay/done?order=arcana-12-0123abcd')).toEqual({ locale: 'ru', path: '/payment?order=arcana-12-0123abcd&outcome=done' });
  expect(internalTarget('/ru/pay/fail')).toEqual({ locale: 'ru', path: '/payment?latest=1' });
});

it('sends the old year address to the encyclopedia article', () => {
  expect(internalTarget('/ru/year/5')).toEqual({ locale: 'ru', path: '/encyclopedia/year/5' });
});

it.each([
  'https://arcana-sense.com/en/s/shared-token',
  'https://arcana-sense.com/ru/matrix/individual/2000-01-01',
  'https://arcana-sense.com/en/admin',
  'https://arcana-sense.com/payment-history',
  'https://arcana-sense.com/encyclopedia-invalid',
  'https://example.org/en/account',
  'https://arcana-sense.com.attacker.invalid/ru/account',
  'https://arcana-sense.com@attacker.invalid/account',
])('keeps unsupported pages and other hosts in the browser: %s', url => {
  expect(internalTarget(url)).toMatchObject({ path: url, external: true });
});

it.each(['mailto:support@arcana-sense.com', 'tel:+123456789'])('preserves an external contact link: %s', url => {
  expect(internalTarget(url)).toEqual({ path: url, external: true });
});

it.each(['javascript:alert(1)', 'data:text/html,hello', 'file:///private/session', 'intent://account', 'ftp://arcana-sense.com/account'])('rejects an unsafe or unsupported protocol: %s', url => {
  expect(() => internalTarget(url)).toThrow('Unsupported link');
});

it('opens the calculator for the site calculator address and keeps the home page for a plain «/»', () => {
  expect(internalTarget('/#calc')).toEqual({ locale: undefined, path: '/calculate' });
  expect(internalTarget('/ru/#calc')).toEqual({ locale: 'ru', path: '/calculate' });
  expect(internalTarget('/').path).toBe('/');
});

it.each([
  ['https://arcana-sense.ru/ru/account?tab=profile', '/settings'],
  ['https://arcana-sense.com/en/today', '/'],
  ['https://arcana-sense.com/ru/matrix/example', '/encyclopedia/demo'],
])('opens the letters\' and the site\'s %s on its app screen', (url, path) => {
  expect(internalTarget(url)).toMatchObject({ path });
});

it('a letter\'s ?login= signs in first and then opens the page; a page the app lacks keeps it for the browser', () => {
  expect(internalTarget('https://arcana-sense.ru/ru/report?m=30&login=a.b-c')).toEqual({ locale: 'ru',
    path: `/mail-login?token=a.b-c&next=${encodeURIComponent('/report?id=30')}` });
  expect(internalTarget('https://arcana-sense.com/en/account?tab=profile&login=a.b-c')).toEqual({ locale: 'en',
    path: `/mail-login?token=a.b-c&next=${encodeURIComponent('/settings')}` });
  expect(internalTarget('https://arcana-sense.com/ru/admin?login=a.b-c')).toEqual({ path: 'https://arcana-sense.com/ru/admin?login=a.b-c', external: true });
});

it('every site page the app claims as an App Link opens on an app screen, not in a browser tab', () => {
  const data = appConfig({ config: {} } as never).android!.intentFilters![0].data as { host?: string; path?: string; pathPrefix?: string }[];
  const hosts = data.flatMap(d => d.host ? [d.host] : []);
  const paths = data.flatMap(d => d.path ? [d.path] : d.pathPrefix ? [`${d.pathPrefix}1`] : []);
  expect(hosts).toContain('arcana-sense.ru');
  expect(paths.length).toBeGreaterThan(20);
  // the site in the app's window (/web, /purchase?site=) is not an app screen either
  const web = (path: string) => { const target = internalTarget(`https://arcana-sense.ru${path}`);
    return target.external || /^\/(web|purchase)\?/.test(target.path) ? path : null; };
  expect(paths.filter(web)).toEqual([]);
  expect(['/ru/pay', '/ru/support', '/ru/matrix/individual-example/child', '/ru/s/share'].filter(web)).toHaveLength(4);
});
