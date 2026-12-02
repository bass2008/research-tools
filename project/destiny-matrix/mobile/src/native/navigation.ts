export const LEGAL = ['/support', '/contacts', '/privacy', '/terms', '/refund', '/app-purchase-terms'];

export function internalTarget(href: string): { locale?: 'ru' | 'en'; path: string; external?: boolean } {
  const url = new URL(href, 'https://arcana-sense.com');
  if (['mailto:', 'tel:'].includes(url.protocol)) return { path: url.href, external: true };
  if (!['https:', 'http:'].includes(url.protocol)) throw new Error('Unsupported link');
  if (!['arcana-sense.com', 'test.arcana-sense.com', 'arcana-sense.ru'].includes(url.hostname)) return { path: url.href, external: true };
  // a letter's link signs in with ?login= (api/app/mail.py signed); a page the app lacks keeps it for the browser
  const login = url.searchParams.get('login');
  if (login) {
    const page = new URL(url.href);
    page.searchParams.delete('login');
    const next = internalTarget(page.href);
    return next.external ? { path: url.href, external: true }
      : { locale: next.locale, path: `/mail-login?token=${encodeURIComponent(login)}&next=${encodeURIComponent(next.path)}` };
  }
  let path = url.pathname;
  const prefix = path.match(/^\/(ru|en)(\/|$)/);
  const locale = prefix?.[1] as 'ru' | 'en' | undefined;
  if (prefix) path = path.slice(3) || '/';
  const search = new URLSearchParams(url.search);
  // Existing account e-mails carry single-use tokens in the fragment.
  if (path === '/account/confirm' || path === '/reset') {
    const fragment = new URLSearchParams(url.hash.slice(1));
    for (const key of ['token', 'kind']) if (fragment.has(key)) search.set(key, fragment.get(key)!);
  }
  const query = search.size ? `?${search}` : '';
  // the site's calculator lives on its home page
  if (path === '/' && url.hash === '#calc') return { locale, path: '/calculate' };
  if (path === '/account/delete') return { locale, path: '/settings' + query };
  // the site's profile tab is the app's settings: «Подтвердить почту в профиле» of the letters
  if (path === '/account' && search.get('tab') === 'profile') return { locale, path: '/settings' };
  if (path === '/today') return { locale, path: '/' };
  // the site's sample reading is the one bundled into the app (web/app/matrix/example: the same date)
  if (path === '/matrix/example') return { locale, path: '/encyclopedia/demo' };
  if (path === '/purchase') return { locale, path: path + query };
  if (path === '/pay/done' || path === '/pay/fail') {
    const order = search.get('order');
    return { locale, path: order ? `/payment?order=${encodeURIComponent(order)}&outcome=${path.slice(5)}` : '/payment?latest=1' };
  }
  if (/^\/pay(?:\/|$)/.test(path)) return { locale, path: `/purchase?site=${encodeURIComponent(path + query)}` };
  // an individual reading by its number or by its public address (a uuid, api/app/individual_readings.py `href`): the native reader
  const individual = /^\/matrix\/individual\/([1-9]\d*|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/.exec(path);
  if (individual) return { locale, path: `/individual-reading/${individual[1]}` };
  if (/^\/matrix\/individual-example\/[a-z-]+$/.test(path)) return { locale, path: `/web?path=${encodeURIComponent(path + query)}` };
  if (path === '/individual') return { locale, path: '/individual' + query };
  if (/^\/matrices\/\d+$/.test(path)) return { locale, path: `/report?id=${path.split('/').pop()}` };
  if (/^\/readings\/\d+$/.test(path)) return { locale, path: `/reading/${path.split('/').pop()}` };
  if (['/', '/matrix', '/my-date', '/calculate', '/compatibility', '/year', '/login', '/register', '/forgot', '/reset', '/settings', '/account', '/account/confirm'].includes(path)) return { locale, path: path + query };
  if (/^\/encyclopedia(?:\/|$)/.test(path)) return { locale, path: path + query };
  // the site's receipt links a bought matrix as /report?m=<reading id>; the «Матрица» tab reads it as id
  if (path === '/report' && search.has('m') && !search.has('id')) { search.set('id', search.get('m')!); search.delete('m'); return { locale, path: `/report?${search}` }; }
  if (path === '/report') return { locale, path: path + query };
  if (/^\/year\/[^/]+$/.test(path)) return { locale, path: `/encyclopedia${path}${query}` };
  // the legal pages and support are the site's own: one text with the requisites, word for word
  if (LEGAL.includes(path)) return { locale, path: `/web?path=${encodeURIComponent(path + query)}` };
  return { locale, path: url.href, external: true };
}
