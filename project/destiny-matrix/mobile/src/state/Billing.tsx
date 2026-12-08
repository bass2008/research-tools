import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import * as SecureStore from 'expo-secure-store';
import type { ProductOrSubscription, Purchase } from 'expo-iap';
import { useApp } from './AppState';
import { config } from '../native/config';
import { isRecord, record } from '../native/http';
import { purchaseHaptic } from '../native/haptics';
import { useRemote } from './useRemote';
import { isTariffs } from '../native/contracts';
import { forLocale as plansForLocale } from '@/lib/payPlans';
import type { Tariff } from '@/lib/tariffs';
import type { StoreOrder } from '@/lib/inApp';
import type { StorePrices } from '@/lib/storePrices';
import { router, type Href } from 'expo-router';

export type ProductId = 'single' | 'pair' | 'month';
type MockState = 'purchased' | 'pending' | 'canceled' | 'refunded' | 'renewed' | 'grace' | 'hold' | 'expired';
export interface Receipt { order_id: string; reading_id: number | null; state: string; access: boolean; expires_at: string | null; auto_renewing: boolean; finalized: boolean;
  product_id?: string }
export const isReceipt = (v: unknown): v is Receipt => record(v) && typeof v.order_id === 'string' && typeof v.state === 'string' && typeof v.access === 'boolean' &&
  (v.reading_id === null || Number.isInteger(v.reading_id)) && (v.expires_at === null || typeof v.expires_at === 'string' && Number.isFinite(Date.parse(v.expires_at))) &&
  typeof v.auto_renewing === 'boolean' && typeof v.finalized === 'boolean';
// `sku`: what the store sells for the product today (the New Year sale has its own), `offer`: the subscription's sale offer
interface Status { provider: 'mock' | 'google_play' | 'app_store' | null; products: { product_id: ProductId; type: 'in-app' | 'subs'; sku?: string; offer?: string }[]; subscriptions: Receipt[] }
export const isStatus = (v: unknown): v is Status => record(v) && (v.provider === null || v.provider === 'mock' || v.provider === 'google_play' || v.provider === 'app_store') &&
  Array.isArray(v.products) && v.products.every(p => record(p) && ['single', 'pair', 'month'].includes(String(p.product_id)) && ['in-app', 'subs'].includes(String(p.type))) &&
  Array.isArray(v.subscriptions) && v.subscriptions.every(isReceipt);
// Google Play's billing is off in Russia; the App Store's is the only way an iPhone app may sell, Russia included (3.1.1)
export function purchaseAllowed(country: string | null, available: boolean, store: 'google' | 'rustore' | 'apple' = 'google') {
  return available && !!country && /^[A-Z]{2,3}$/.test(country) && (store === 'apple' || !['RU', 'RUS'].includes(country));
}
// A buyer always has a way to pay (docs/mobile-requirements.md «Схема по регионам»): the store where its rules
// apply and it sells this product, T-Bank everywhere else; only the App Store build may offer nothing (rule 3.1.1)
export function paymentChannel(store: 'google' | 'rustore' | 'apple', country: string | null, sells: boolean): 'google' | 'apple' | 'tbank' | 'none' {
  if (purchaseAllowed(country, sells, store)) return store === 'apple' ? 'apple' : 'google';
  return store === 'apple' ? 'none' : 'tbank';
}
// the store sells only what it has fetched: a store that returned no products at all falls back to T-Bank, not to nothing
export const storeSells = (provider: Status['provider'] | undefined, connected: boolean, products: number, local: boolean) =>
  connected && !!provider && (provider === 'mock' ? local : products > 0);
// The store's own price labels: during the sale the subscription is sold by its sale offer (`offer` of the server's
// product), so that offer's price is shown, and the base plan's beside it as the regular one
export function storeLabels(products: ProductOrSubscription[], sold: Status['products'], id: ProductId): { price: string | null; regular: string | null } {
  const sku = sold.find(p => p.product_id === id)?.sku ?? id;
  const product = products.find(p => p.id === sku);
  const sale = sold.find(p => p.product_id === id)?.offer;
  const offers = product && 'subscriptionOffers' in product ? product.subscriptionOffers ?? [] : [];
  const offer = sale ? offers.find(o => o.id === sale && o.basePlanIdAndroid === 'quarterly') : undefined;
  return offer ? { price: offer.displayPrice, regular: product?.displayPrice ?? null } : { price: product?.displayPrice ?? null, regular: null };
}
// the store's products the server takes (api/app/routers/mobile.py ReceiptIn): the site's, the sale's and individual orders'
export const STORE_PRODUCT = /^(single|pair|month|single_ny|pair_ny|individual_[1-9][0-9]{0,5})$/;
const individualOrder = (sku: string | undefined) => !!sku?.startsWith('individual_');
interface BillingState {
  status: Status | null; country: string | null; canPurchase: boolean; products: ProductOrSubscription[];
  // Google Play Billing where its rules allow it, the site's T-Bank checkout everywhere else; the App Store build
  // sells through the App Store only and never offers T-Bank (docs/mobile-apple.md «Оплата»)
  channel: 'google' | 'apple' | 'tbank' | 'none'; canBuy: boolean;
  price: (product: ProductId) => string | null; error: string; busy: boolean; receipt: Receipt | null;
  // the regular price beside a New Year sale price: T-Bank's, and the store's subscription beside its sale offer; the
  // discount in per cent is T-Bank's only
  regular?: (product: ProductId) => string | null; discount?: number | null;
  purchase: (product: ProductId, target: { reading_id?: number; inputs?: Record<string, unknown> }, mockState?: MockState) => Promise<void>;
  // an individual order of the site's landing (web/lib/inApp.ts payInStore): the server made it, the store charges it
  purchaseOrder: (order: StoreOrder) => Promise<void>;
  // the store's own prices of individual-order products, for the landing in the site's window (web/lib/storePrices.ts)
  storePrices: (skus: string[]) => Promise<StorePrices>;
  restore: () => Promise<void>; refresh: () => Promise<void>; setMockCountry: (country: string) => Promise<void>;
  simulate: (state: MockState) => Promise<void>;
}
const Context = createContext<BillingState | null>(null);
export function BillingProvider({ children }: { children: ReactNode }) {
  const apple = config.store === 'apple', storeQuery = apple ? '?store=apple' : '';
  // the store this build sells through, by the server's name for it
  const native = apple ? 'app_store' : 'google_play';
  const app = useApp(); const latest = useRef(app);
  useLayoutEffect(() => { latest.current = app; }, [app]);
  const [status, setStatus] = useState<Status | null>(null), [country, setCountry] = useState<string | null>(null);
  const [products, setProducts] = useState<ProductOrSubscription[]>([]), [error, setError] = useState('');
  const [busy, setBusy] = useState(false), [receipt, setReceipt] = useState<Receipt | null>(null);
  const [connected, setConnected] = useState(false);
  const sdk = useRef<typeof import('expo-iap') | null>(null);
  const priced = useRef<StorePrices>({});
  const celebrated = useRef(new Set<string>());
  const accept = useCallback((value: Receipt) => {
    if (value.state === 'purchased' && value.access && !celebrated.current.has(value.order_id)) {
      celebrated.current.add(value.order_id);
      purchaseHaptic();
    }
    setReceipt(value);
    latest.current.invalidateAccess(!value.access && !['pending', 'canceled'].includes(value.state) ? value.reading_id : undefined);
    // a paid individual order: the payment screen tells it as after the bank (api /payments/sync)
    if (value.access && individualOrder(value.product_id)) router.push(`/payment?order=${encodeURIComponent(value.order_id)}` as Href);
  }, []);
  const refresh = useCallback(async () => {
    if (latest.current.session?.deletion) return;
    setStatus(await latest.current.api(`/mobile/billing/status${storeQuery}`, isStatus));
  }, [storeQuery]);
  const restore = useCallback(async () => {
    if (!latest.current.session || latest.current.session.deletion) return;
    const purchases = sdk.current ? await sdk.current.getAvailablePurchases() : [];
    const result = await latest.current.api('/mobile/billing/restore', isRecord, { method: 'POST', body: { ...(apple ? { store: 'apple' } : {}), purchases: purchases
      .filter(p => p.purchaseToken && STORE_PRODUCT.test(p.productId))
      .map(p => ({ purchase_token: p.purchaseToken, product_id: p.productId, ...(apple ? { store: 'apple' } : {}) })) } });
    if (result.failed) throw new Error(latest.current.t('Не все покупки удалось проверить. Повторите позже.', 'Some purchases could not be checked. Try again later.'));
    if (Array.isArray(result.items)) for (const value of result.items) if (isReceipt(value) && !value.access && !['pending', 'canceled'].includes(value.state)) latest.current.invalidateAccess(value.reading_id);
    latest.current.invalidateAccess();
    await refresh();
  }, [refresh, apple]);
  useEffect(() => {
    if (!app.ready || app.session?.deletion) return;
    let live = true; let purchased: { remove: () => void } | undefined, failed: { remove: () => void } | undefined;
    let module: typeof import('expo-iap') | undefined;
    void (async () => {
      await Promise.resolve();
      if (!live) return;
      setReceipt(null); setCountry(null); setProducts([]); setConnected(false); setError(''); setBusy(false);
      const state = await latest.current.api(`/mobile/billing/status${storeQuery}`, isStatus);
      if (!live) return; setStatus(state);
      if (state.provider === 'mock' && config.local) {
        const chosen = await SecureStore.getItemAsync('arcana.mock-country');
        if (live) { setCountry(chosen ?? 'RU'); setConnected(true); }
        if (latest.current.session) await restore();
        return;
      }
      // the RuStore build sells through T-Bank only (docs/mobile-rustore.md); each store's billing is its build's alone
      if (state.provider !== native || config.store === 'rustore') return;
      module = await import('expo-iap');
      await module.initConnection();
      if (!live) { await module.endConnection(); return; }
      sdk.current = module;
      purchased = module.purchaseUpdatedListener((p: Purchase) => {
        if (!p.purchaseToken || !latest.current.session) return;
        void latest.current.api('/mobile/billing/verify', isReceipt, { method: 'POST', body: { product_id: p.productId, purchase_token: p.purchaseToken, ...(apple ? { store: 'apple' } : {}) } })
          // Apple has no server-side finish: the transaction is finished once the server has recorded it, or StoreKit
          // offers it again on the next launch
          .then(async value => { if (apple) await module?.finishTransaction({ purchase: p, isConsumable: p.productId !== 'month' }); return value; })
          .then(value => { if (live) { accept(value); void refresh(); } })
          .catch(e => { if (live) setError(e.message); }).finally(() => { if (live) setBusy(false); });
      });
      failed = module.purchaseErrorListener(e => { if (live) { setBusy(false); setError(e.code === 'user-cancelled' ? latest.current.t('Покупка отменена', 'Purchase canceled') : latest.current.t('Покупка не завершена. Попробуйте ещё раз.', 'Purchase did not complete. Try again.')); } });
      const storefront = await module.getStorefront();
      const fetched = await module.fetchProducts({ skus: state.products.map(p => p.sku ?? p.product_id), type: 'all' });
      if (live) { setCountry(storefront.toUpperCase()); setProducts(fetched ?? []); setConnected(true); }
      if (latest.current.session) await restore();
    })().catch(e => { if (live) { setError(e.message); setConnected(false); } });
    return () => { live = false; purchased?.remove(); failed?.remove(); sdk.current = null; if (module) void module.endConnection(); };
  }, [app.ready, app.base, app.session?.user.id, app.session?.token, app.session?.deletion, refresh, restore, accept, apple, native, storeQuery]);
  const sells = storeSells(status?.provider, connected, products.length, config.local);
  const canPurchase = !app.session?.deletion && purchaseAllowed(country, sells, config.store);
  const channel = paymentChannel(config.store, country, sells && !app.session?.deletion);
  const personal = useRemote(channel === 'tbank' ? '/tariffs' : null, isTariffs);
  const pair = useRemote(channel === 'tbank' ? '/tariffs?product=pair' : null, isTariffs);
  const tariff = (id: ProductId) => [...(personal.data?.items ?? []), ...(pair.data?.items ?? [])].find(x => x.id === id);
  const rub = (id: ProductId) => {
    const item = tariff(id);
    return item ? plansForLocale(app.locale).priceLabel(item as Tariff) : null;
  };
  const onSale = (id: ProductId) => {
    const item = channel === 'tbank' ? tariff(id) : undefined;
    return item && typeof item.regular_price === 'number' && item.regular_price > item.price ? { ...item, regular_price: item.regular_price } : null;
  };
  const regular = (id: ProductId) => {
    if (channel !== 'tbank') return status?.provider === 'mock' ? null : storeLabels(products, status?.products ?? [], id).regular;
    const item = onSale(id);
    return item ? plansForLocale(app.locale).priceLabel({ ...item, price: item.regular_price } as Tariff) : null;
  };
  const lead = onSale('single');
  const discount = lead ? Math.round((1 - lead.price / lead.regular_price) * 100) : null;
  const skuOf = (id: ProductId) => status?.products.find(p => p.product_id === id)?.sku ?? id;
  const price = (id: ProductId) => channel === 'tbank' ? rub(id) : status?.provider === 'mock' && config.local ? (id === 'month' ? '€8.00' : '€5.00') : storeLabels(products, status?.products ?? [], id).price;
  const purchase: BillingState['purchase'] = async (id, target, mockState = 'purchased') => {
    if (!canPurchase || !app.session) throw new Error(app.t('Покупка сейчас недоступна', 'Purchases are currently unavailable'));
    setBusy(true); setError(''); setReceipt(null);
    try {
      const order = await app.api('/mobile/billing/orders', isRecord, { method: 'POST', body: { product_id: id, ...target, ...(apple ? { store: 'apple' } : {}) } });
      if (typeof order.order_id !== 'string' || typeof order.obfuscated_account_id !== 'string' || typeof order.obfuscated_profile_id !== 'string') throw new Error('Unsupported order response');
      if (status?.provider === 'mock' && config.local) {
        accept(await app.api('/mobile/billing/mock', isReceipt, { method: 'POST', body: { order_id: order.order_id, state: mockState } }));
        await refresh(); setBusy(false); return;
      }
      if (!sdk.current) throw new Error(apple ? app.t('App Store недоступен', 'App Store unavailable') : app.t('Google Play недоступен', 'Google Play unavailable'));
      if (apple) {
        // appAccountToken ties the signed transaction to this order (api/app/payments/app_store.py)
        if (typeof order.app_account_token !== 'string') throw new Error('Unsupported order response');
        const request = { apple: { sku: id, appAccountToken: order.app_account_token } };
        await (id === 'month' ? sdk.current.requestPurchase({ type: 'subs', request }) : sdk.current.requestPurchase({ type: 'in-app', request }));
        return;
      }
      // the server names the store's product: during the New Year sale it is the sale's own (`single_ny`) or an offer of `month`
      const sku = typeof order.product_id === 'string' ? order.product_id : id;
      const product = products.find(p => p.id === sku);
      const google = { skus: [sku], obfuscatedAccountId: order.obfuscated_account_id, obfuscatedProfileId: order.obfuscated_profile_id };
      if (id === 'month') {
        const sale = typeof order.offer === 'string' ? order.offer : null;
        const offer = product?.subscriptionOffers?.find(o => o.offerTokenAndroid && o.basePlanIdAndroid === 'quarterly' && (sale ? o.id === sale : o.id !== 'newyear'));
        if (!offer?.offerTokenAndroid) throw new Error(app.t('Подписка на 3 месяца недоступна', 'The 3-month subscription is unavailable'));
        await sdk.current.requestPurchase({ type: 'subs', request: { google: { ...google, subscriptionOffers: [{ sku, offerToken: offer.offerTokenAndroid }] } } });
      } else await sdk.current.requestPurchase({ type: 'in-app', request: { google } });
      // Entitlement and acknowledgement/consumption are handled by our server, after verification.
    } catch (e) { setBusy(false); throw e; }
  };
  const purchaseOrder: BillingState['purchaseOrder'] = async order => {
    if ((channel !== 'google' && channel !== 'apple') || !app.session) throw new Error(app.t('Покупка сейчас недоступна', 'Purchases are currently unavailable'));
    setBusy(true); setError(''); setReceipt(null);
    try {
      if (status?.provider === 'mock' && config.local) {
        accept(await app.api('/mobile/billing/mock', isReceipt, { method: 'POST', body: { order_id: order.order_id, state: 'purchased' } }));
        setBusy(false); return;
      }
      if (!sdk.current) throw new Error(apple ? app.t('App Store недоступен', 'App Store unavailable') : app.t('Google Play недоступен', 'Google Play unavailable'));
      // a product the app has not shown yet: the store sells only what it has described
      if (!products.some(p => p.id === order.product_id)) await sdk.current.fetchProducts({ skus: [order.product_id], type: 'in-app' });
      if (apple) {
        // appAccountToken ties the signed transaction to this order (api/app/payments/app_store.py)
        if (!order.app_account_token) throw new Error('Unsupported order response');
        await sdk.current.requestPurchase({ type: 'in-app', request: { apple: { sku: order.product_id, appAccountToken: order.app_account_token } } });
        return;
      }
      await sdk.current.requestPurchase({ type: 'in-app', request: { google: { skus: [order.product_id],
        obfuscatedAccountId: order.obfuscated_account_id, obfuscatedProfileId: order.obfuscated_profile_id } } });
    } catch (e) { setBusy(false); throw e; }
  };
  const storePrices: BillingState['storePrices'] = async skus => {
    // the automatic reading and the subscription are already priced for the purchase screen: the landing names them
    // beside the individual order
    for (const id of ['single', 'month'] as const) {
      const known = products.find(p => p.id === skuOf(id));
      if (skus.includes(id) && known && typeof known.price === 'number' && known.currency) priced.current[id] = { price: known.price, currency: known.currency, display: known.displayPrice };
    }
    const wanted = skus.filter(sku => individualOrder(sku) && STORE_PRODUCT.test(sku) && !(sku in priced.current));
    if (status?.provider === 'mock' && config.local) {
      // the test store prices as the real one is priced: roubles ÷ 78, a whole euro (api/app/pricing.py euros)
      for (const sku of wanted) { const eur = Math.round(Number(sku.split('_')[1]) / 78); priced.current[sku] = { price: eur, currency: 'EUR', display: `€${eur}.00` }; }
      if (skus.includes('month')) priced.current.month = { price: 8, currency: 'EUR', display: '€8.00' };
      if (skus.includes('single')) priced.current.single = { price: 5, currency: 'EUR', display: '€5.00' };
    } else if (wanted.length && sdk.current) {
      for (const p of await sdk.current.fetchProducts({ skus: wanted, type: 'in-app' }) ?? []) {
        if (typeof p.price === 'number' && p.currency) priced.current[p.id] = { price: p.price, currency: p.currency, display: p.displayPrice };
      }
    }
    return Object.fromEntries(skus.filter(sku => sku in priced.current).map(sku => [sku, priced.current[sku]]));
  };
  return <Context.Provider value={{ status, country, canPurchase, channel, canBuy: !app.session?.deletion && channel !== 'none', products, price, regular, discount, error, busy, receipt, purchase, purchaseOrder, storePrices, restore, refresh,
    setMockCountry: async value => { if (!config.local || status?.provider !== 'mock') return; await SecureStore.setItemAsync('arcana.mock-country', value); setCountry(value); },
    simulate: async state => { if (!config.local || status?.provider !== 'mock' || !receipt) return;
      accept(await app.api('/mobile/billing/mock', isReceipt, { method: 'POST', body: { order_id: receipt.order_id, state } })); await refresh(); },
  }}>{children}</Context.Provider>;
}
export function useBilling() { const context = useContext(Context); if (!context) throw new Error('BillingProvider missing'); return context; }
