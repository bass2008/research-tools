import { record } from './http';
import type { ReadingItem, MatrixListItem, NotificationPage } from '@/lib/api';
import type { IndividualTerms } from '@/lib/individualPricing';
import { INDIVIDUAL_KINDS, type IndividualKind, type IndividualReading } from '@/lib/individualReading';

export interface Session {
  token: string;
  user: { id: number; email: string; email_verified_at?: string | null; has_password?: boolean };
  deletion?: { requested_at: string; delete_at: string; renewal_cancellation: 'complete' | 'pending' } | null;
  // VK ID gave a full birth date and «Моя дата» is empty: the «Данные из VK ID» step follows the sign-in
  vk_birth?: { birth: string; sex: 'm' | 'f' };
  // what the «Данные из VK ID» form ticked before the letter; applied after its link
  vk_apply?: { birth: string; sex: 'm' | 'f'; save: boolean; create: boolean };
  // this sign-in opened the account (api: register confirm, VK ID, Google): AppMetrica counts it as a sign-up
  created?: boolean;
}
export const vkBirthOf = (session: Session) => {
  const offer = session.vk_birth;
  return offer && /^\d{4}-\d{2}-\d{2}$/.test(offer.birth) && (offer.sex === 'm' || offer.sex === 'f') ? offer : null;
};
export const vkApplyOf = (session: Session) => {
  const chosen = session.vk_apply;
  return chosen && /^\d{4}-\d{2}-\d{2}$/.test(chosen.birth) && (chosen.sex === 'm' || chosen.sex === 'f')
    && typeof chosen.save === 'boolean' && typeof chosen.create === 'boolean' ? chosen : null;
};
export const isSession = (v: unknown): v is Session => record(v) && typeof v.token === 'string' &&
  record(v.user) && Number.isInteger(v.user.id) && typeof v.user.email === 'string' &&
  (v.user.has_password === undefined || typeof v.user.has_password === 'boolean') &&
  (v.deletion === undefined || v.deletion === null || record(v.deletion) &&
    typeof v.deletion.requested_at === 'string' && Number.isFinite(Date.parse(v.deletion.requested_at)) &&
    typeof v.deletion.delete_at === 'string' && Number.isFinite(Date.parse(v.deletion.delete_at)) &&
    ['complete', 'pending'].includes(String(v.deletion.renewal_cancellation)));
export const isUser = (v: unknown): v is { user: Session['user']; access: Record<string, unknown>; pending_email_change?: unknown; vk?: unknown; google?: unknown; google_profile?: unknown } =>
  record(v) && record(v.user) && Number.isInteger(v.user.id) && typeof v.user.email === 'string' &&
  (v.user.has_password === undefined || typeof v.user.has_password === 'boolean') && record(v.access);
const access = ['open', 'forever', 'granted', 'subscription', 'locked'];
export const isReading = (v: unknown): v is ReadingItem => record(v) && Number.isInteger(v.id) &&
  typeof v.product === 'string' && record(v.inputs) && access.includes(String(v.access)) &&
  (v.access_until === null || typeof v.access_until === 'string');
export const isMatrix = (v: unknown): v is MatrixListItem => record(v) && Number.isInteger(v.id) &&
  typeof v.birth === 'string' && (v.sex === 'f' || v.sex === 'm') && access.includes(String(v.access)) &&
  (v.access_until === null || typeof v.access_until === 'string');
export const isReadingList = (v: unknown): v is { items: ReadingItem[] } => record(v) && Array.isArray(v.items) && v.items.every(isReading);
export const isMatrixList = (v: unknown): v is { items: MatrixListItem[] } => record(v) && Array.isArray(v.items) && v.items.every(isMatrix);
export const isNotifications = (v: unknown): v is NotificationPage => record(v) && Array.isArray(v.items) &&
  typeof v.unread_count === 'number' && v.items.every(x => record(x) && typeof x.delivery_id === 'number' &&
    typeof x.title === 'string' && typeof x.text === 'string' && record(x.action) && typeof x.action.href === 'string');
export const isNumberTextMap = (v: unknown): v is Record<string, string> => record(v) && Object.values(v).every(x => typeof x === 'string');
export const isUrl = (v: unknown): v is { url: string } => record(v) && typeof v.url === 'string';

// /individual-orders/terms, the site's own type: the server's price table for this buyer and the writing time
export const isIndividualTerms = (v: unknown): v is IndividualTerms => record(v) && typeof v.max_days === 'number' &&
  (v.table === undefined || (record(v.table) && Array.isArray(v.table.rows) && typeof (v.table.rows[0] as Record<string, unknown> | undefined)?.mine === 'number'));
export interface IndividualItem { id: number; kind: IndividualKind; product: string; status: 'pending' | 'review' | 'done'; title: string | null; year: number | null; created_at: string; approved_at?: string | null; href: string; inputs: Record<string, unknown> }
export const isIndividualPage = (v: unknown): v is { items: IndividualItem[]; total: number } => record(v) && Array.isArray(v.items) && typeof v.total === 'number' &&
  v.items.every(x => record(x) && typeof x.id === 'number' && typeof x.status === 'string' && typeof x.href === 'string' && record(x.inputs)
    && typeof x.kind === 'string' && x.kind in INDIVIDUAL_KINDS);

// /individual-readings/…/open: the reading with its article, the site's own type (web/lib/individualReading.ts)
export const isIndividualOpen = (v: unknown): v is IndividualReading => record(v) && typeof v.id === 'number' && typeof v.kind === 'string'
  && typeof v.locale === 'string' && typeof v.status === 'string' && typeof v.href === 'string' && (v.article == null || record(v.article));

// /tariffs: the storefront of one product (the same offers as /pay on the site)
export interface TariffItem { id: string; name: string; price: number; regular_price?: number; scope: string[]; period_days: number | null; products?: string[]; per_reading?: boolean }

// /newyear: the two New Year flags, switched on the server without an app release
export interface NewYearFlags { design: boolean; sale: boolean; sale_last_day?: string }
export const isNewYear = (v: unknown): v is NewYearFlags => record(v) && typeof v.design === 'boolean' && typeof v.sale === 'boolean';
export const isTariffs = (v: unknown): v is { items: TariffItem[]; payment_providers?: unknown[] } => record(v) && Array.isArray(v.items) &&
  v.items.every(x => record(x) && typeof x.id === 'string' && typeof x.name === 'string' && typeof x.price === 'number' &&
    Array.isArray(x.scope) && (x.period_days === null || typeof x.period_days === 'number'));
