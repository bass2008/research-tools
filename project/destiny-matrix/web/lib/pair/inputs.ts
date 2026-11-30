export type PairPartner = { birth?: string; name?: string | null };

// api/app/products.py NAME_LIMIT keeps the same length
export const PAIR_NAME_MAX = 60;

export function pairInputs(dates: { a: string; b: string }, names: { a?: string | null; b?: string | null } = {}) {
  const partner = (birth: string, name?: string | null) => (name?.trim() ? { birth, name: name.trim() } : { birth });
  return { a: partner(dates.a, names.a), b: partner(dates.b, names.b) };
}

// The same couple in either order: a saved record whose key differs takes the newly typed names on the next save.
export function pairNamesKey(a?: PairPartner, b?: PairPartner): string {
  return [a, b].map((p) => `${p?.birth}=${(p?.name ?? "").trim()}`).sort().join("|");
}
