import { expect, it } from '@jest/globals';
import { authHref, purchaseReturn, safeAuthReturn } from '../authReturn';
import { internalTarget } from '../navigation';

it.each([
  '/account', '/year', '/report', '/compatibility', '/purchase', '/purchase?product=month', '/purchase?product=single', '/purchase?product=pair',
  '/report?id=42', '/reading/42', '/report?slug=12-8-21',
  '/report?birth=1992-08-12&sex=f', '/report?birth=1987-06-14&sex=m',
  '/compatibility?a=1987-06-14&b=1999-05-27',
  '/purchase?product=single&id=42&chapter=material_karma',
  '/purchase?product=single&chapter=purpose&birth=1989-09-21&sex=f',
  '/purchase?product=single&id=42', '/purchase?product=pair&id=81',
  '/purchase?birth=2000-02-29', '/purchase?product=month&birth=1992-08-12&sex=f',
  '/purchase?product=pair&a=1987-06-14&b=1999-05-27',
  '/purchase?product=pair&a=1987-06-14&b=1999-05-27&an=Anna&bn=Konstantin',
  '/purchase?product=pair&a=1987-06-14&b=1999-05-27&an=%D0%90%D0%BD%D0%BD%D0%B0+%D0%9C%D0%B0%D1%80%D0%B8%D1%8F',
  '/purchase?product=pair&id=81&an=Anna',
  '/buy', '/buy?for=all', '/individual',
])('preserves the known, typed native destination %s', target => {
  expect(safeAuthReturn(target)).toBe(target);
});

it.each([
  undefined, null, 42, {}, ['/reading/42'], ['/report?id=42', '/account'],
  'https://arcana-sense.com/account', 'https://example.org', '//example.org/account',
  'javascript:alert(1)', 'arcanasense://account', '/\\example.org', '/account\n', '/account\u0000',
  '/account#https://example.org', '/%61ccount', '/account%0a', '/%2f%2fexample.org',
  '/purchase?product=%70air&a=1987-06-14&b=1999-05-27', '/purchase?product=%2570air',
  '/reading/../account', '/account/../purchase', '/settings', '/login', '/admin',
  '/account?returnTo=//example.org', '/purchase?product=pair&redirect=/account',
  '/report?id=42&id=81', '/purchase?product=single&product=pair', '/report?id=42?birth=1992-08-12',
  '/reading/0', '/reading/-1', '/reading/01', '/reading/1.5', '/reading/9007199254740992',
  '/report?id=1e2', '/report?id=42&birth=1992-08-12', '/report?slug=23-1-1',
  '/report?birth=1991-02-29', '/report?birth=1900-02-29', '/report?birth=2000-02-30',
  '/report?birth=1899-12-31', '/report?birth=9999-01-01', '/report?birth=12.08.1992',
  '/report?birth=1992-08-12&sex=other', '/report?sex=f', '/year?birth=1992-08-12',
  '/compatibility?a=1987-06-14', '/compatibility?a=1987-06-14&b=1999-02-30',
  '/purchase?product=pair&birth=1992-08-12', '/purchase?product=single&a=1987-06-14&b=1999-05-27',
  '/purchase?product=pair&id=42&a=1987-06-14&b=1999-05-27', '/purchase?product=unknown',
  `/purchase?${'a'.repeat(1024)}`,
  '/purchase?product=single&birth=1992-08-12&an=Anna', '/purchase?product=pair&a=1987-06-14&b=1999-05-27&an=',
  '/purchase?product=pair&a=1987-06-14&b=1999-05-27&an=%0A', `/purchase?product=pair&a=1987-06-14&b=1999-05-27&an=${'x'.repeat(61)}`,
  '/purchase?product=pair&a=1987-06-14&b=1999-05-27&an=Anna&an=Olga', '/purchase?product=pair&a=1987-06-14&b=1999-05-27&cn=Anna',
  '/purchase?product=pair&a=1987-06-14&b=1999-05-27&an=a/b?c', '/buy?for=some', '/buy?next=/account', '/individual?personal=1',
])('falls back safely for an untrusted or ambiguous return target: %p', value => {
  expect(safeAuthReturn(value)).toBe('/account');
});

it('preserves both dates through the real AppLink route and login/register/forgot transitions', () => {
  const target = '/purchase?product=pair&a=1987-06-14&b=1999-05-27';
  let current = target;
  for (const mode of ['login', 'register', 'forgot', 'login'] as const) {
    const href = authHref(mode, current);
    expect(href).toBe(`/${mode}?returnTo=${encodeURIComponent(target)}`);
    const native = internalTarget(href);
    expect(native.external).toBeUndefined();
    const url = new URL(native.path, 'https://native.invalid');
    expect([...url.searchParams.keys()]).toEqual(['returnTo']);
    current = safeAuthReturn(url.searchParams.get('returnTo'));
  }
  expect(current).toBe(target);
});

it('does not decode an attacker-controlled return a second time', () => {
  const onceDecoded = new URL('https://native.invalid/login?returnTo=%252F%252Fevil.invalid').searchParams.get('returnTo');
  expect(safeAuthReturn(onceDecoded)).toBe('/account');
  expect(authHref('register', onceDecoded)).toBe('/register?returnTo=%2Faccount');
});

it('keeps typed pair names in any script through sign-in, so the buyer lands on the payment form', () => {
  const target = purchaseReturn({ product: 'pair', a: '1987-06-14', b: '1999-05-27', an: 'Анна-Мария', bn: 'Konstantin' });
  expect(target).not.toBe('/account');
  let current = target;
  for (const mode of ['login', 'register', 'forgot', 'login'] as const) {
    const native = internalTarget(authHref(mode, current));
    current = safeAuthReturn(new URL(native.path, 'https://native.invalid').searchParams.get('returnTo'));
  }
  expect(current).toBe(target);
  const names = new URL(current, 'https://native.invalid').searchParams;
  expect([names.get('an'), names.get('bn')]).toEqual(['Анна-Мария', 'Konstantin']);
});

it('lets a name as long as the field takes through sign-in, in any script', () => {
  for (const an of ['Ж'.repeat(60), '名'.repeat(60)]) {
    const target = purchaseReturn({ product: 'pair', a: '1987-06-14', b: '1999-05-27', an, bn: an });
    expect(target).not.toBe('/account');
    const native = internalTarget(authHref('login', target));
    expect(safeAuthReturn(new URL(native.path, 'https://native.invalid').searchParams.get('returnTo'))).toBe(target);
  }
});
