import Constants from 'expo-constants';
const extra = Constants.expoConfig?.extra ?? {};
export const config = {
  apiBase: String(extra.apiBase ?? 'https://arcana-sense.com'),
  local: extra.local === true,
  prerelease: extra.prerelease === true,
  errorsDsn: String(extra.errorsDsn ?? ''),
  release: String(extra.release ?? 'mobile@0.1.0'),
  // base64 user:password of the password-protected test domain; empty in store builds
  basic: String(extra.basic ?? ''),
  // the developer panel's stands: the computer on the home network, and the test stand's password
  localBase: String(extra.localBase ?? 'http://192.168.0.95:3000'),
  testBasic: String(extra.testBasic ?? ''),
  appmetricaKey: String(extra.appmetricaKey ?? ''),
  channel: String(extra.channel ?? 'production'),
  store: (extra.store === 'rustore' || extra.store === 'apple' ? extra.store : 'google') as 'google' | 'rustore' | 'apple',
};
