type Locale = 'ru' | 'en';

let pending: Locale | null = null;
const listeners = new Set<() => void>();

// A link's language applies once, when it opens: a route param would stay on its screen and win again on every return
export function offerLinkLocale(locale: Locale) {
  pending = locale;
  listeners.forEach(listener => listener());
}

export function onLinkLocale(apply: (locale: Locale) => void) {
  const take = () => {
    if (!pending) return;
    const locale = pending;
    pending = null;
    apply(locale);
  };
  listeners.add(take);
  take();
  return () => { listeners.delete(take); };
}
