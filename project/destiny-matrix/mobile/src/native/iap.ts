// the store SDK loads only where a build sells; behind a function the tests can hand it in (jest has no import())
export const loadIap = () => import('expo-iap');
