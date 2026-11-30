import { expect, it } from '@jest/globals';
import { redirectSystemPath } from '../../app/+native-intent';
import { onLinkLocale } from '../linkLocale';

it.each([
  ['arcanasense:///report?birth=2000-01-01', '/report?birth=2000-01-01'],
  ['arcanasense://report?id=42', '/report?id=42'],
  ['arcanasense:report?id=42', '/report?id=42'],
  ['arcanasense:///en/readings/42', '/reading/42'],
  ['arcanasense://ru/account/delete', '/settings'],
  ['arcanasense:///en/reset#token=a%2Bb&kind=password', '/reset?token=a%2Bb&kind=password'],
  ['arcanasense://ru/account/confirm#token=single-use', '/account/confirm?token=single-use'],
  ['arcanasense:///', '/'],
  ['exp+arcana-sense://', '/'],
  ['exp+arcana-sense://?__expo_url=http%3A%2F%2F127.0.0.1%3A8081', '/'],
  ['exp+arcana-sense://expo-development-client/?url=http%3A%2F%2F127.0.0.1%3A8081', '/'],
  ['arcanasense://', '/'],
  ['/', '/'],
  ['https://arcana-sense.com/en/account/delete', '/settings'],
  ['https://arcana-sense.ru/ru/account?login=a.b-c', `/mail-login?token=a.b-c&next=${encodeURIComponent('/account')}`],
  ['https://arcana-sense.ru/ru/account/confirm#token=signup-token&kind=signup', '/account/confirm?token=signup-token&kind=signup'],
])('opens the native destination for %s', (path, expected) => {
  expect(redirectSystemPath({ path, initial: true })).toBe(expected);
  expect(redirectSystemPath({ path, initial: false })).toBe(expected);
});

it('keeps a supported custom scheme from generating an accidental double slash website path', () => {
  expect(redirectSystemPath({ path: 'arcanasense:///encyclopedia/arcanum/5', initial: true }))
    .toBe('/encyclopedia/arcanum/5');
});

it('sends a legitimate unsupported website page to the external link screen', () => {
  const path = 'https://arcana-sense.com/en/s/share-token';
  expect(redirectSystemPath({ path, initial: true })).toBe(`/external?url=${encodeURIComponent(path)}`);
});

it.each(['javascript:alert(1)', 'file:///private/token', 'http://[invalid'])('rejects an unsafe or malformed system link %s', path => {
  expect(redirectSystemPath({ path, initial: true })).toBe('/+not-found');
});

it('leaves the VK ID return to the waiting browser session instead of navigating', () => {
  for (const initial of [true, false])
    expect(redirectSystemPath({ path: 'vk54915115://vk.ru/blank.html?code=c&state=s&device_id=d', initial })).toBe('');
});

it('switches the language once per opened link, not on every return to its screen', () => {
  onLinkLocale(() => {})();
  const applied: string[] = [];
  const stop = onLinkLocale(locale => applied.push(locale));
  redirectSystemPath({ path: 'https://arcana-sense.com/en/today', initial: false });
  expect(applied).toEqual(['en']);
  redirectSystemPath({ path: 'arcanasense:///report?id=42', initial: false });
  expect(applied).toEqual(['en']);
  stop();
  redirectSystemPath({ path: 'https://arcana-sense.ru/ru/today', initial: true });
  const late: string[] = [];
  onLinkLocale(locale => late.push(locale))();
  expect(late).toEqual(['ru']);
});
