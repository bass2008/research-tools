import { internalTarget } from '../native/navigation';
import { offerLinkLocale } from '../native/linkLocale';
import { screenName, track } from '../native/analytics';
export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  // VK ID returns its code to vk<application id>://; the waiting browser session reads it (native/vkSignIn.ts),
  // and an empty path keeps expo-router where it is
  if (/^vk\d+:/i.test(path)) return '';
  try {
    // A development client restores its Metro launcher URL after Android recreates
    // the activity (for example when changing display size). This is an app launch.
    if (/^exp\+arcana-sense:\/\//i.test(path)) {
      const launcher = new URL(path);
      if (launcher.host === 'expo-development-client' || launcher.searchParams.has('__expo_url')
        || !launcher.host && (!launcher.pathname || launcher.pathname === '/')) return '/';
    }
    const incoming = /^arcanasense:/i.test(path) ? new URL(path) : null;
    const route = incoming ? [incoming.host, incoming.pathname.replace(/^\/+/, '')].filter(Boolean).join('/') : '';
    const normalized = incoming ? `https://arcana-sense.com/${route}${incoming.search}${incoming.hash}` : path;
    const target = internalTarget(normalized);
    // letters and App Links come as https, the widget and reminders as arcanasense:
    if (path !== '/' && !/^arcanasense:\/*$/i.test(path))
      track('link_opened', { kind: incoming ? 'app' : 'web', screen: target.external ? 'external' : screenName(target.path.split('?')[0]) });
    if (target.external) return `/external?url=${encodeURIComponent(target.path)}`;
    if (target.locale) offerLinkLocale(target.locale);
    return target.path;
  } catch { return '/+not-found'; }
}
