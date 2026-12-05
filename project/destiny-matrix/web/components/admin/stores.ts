import type { AppStore } from "@/lib/api";

export const STORE_NAMES: Record<AppStore, string> = { rustore: "RuStore", google: "Google Play", apple: "App Store" };

export function storeName(store: string): string | undefined {
  return Object.hasOwn(STORE_NAMES, store) ? STORE_NAMES[store as AppStore] : undefined;
}

// what an install says it is (mobile/src/native/build.ts): the admin dictionary's Russian key, null for an unknown one
export function buildLabel(build: string): string | null {
  if (build === "dev") return "дев";
  const [store, kind, ...rest] = build.split("-");
  const name = storeName(store);
  if (!name || rest.length || (kind !== "prerelease" && kind !== "release")) return null;
  return `${name} ${kind === "prerelease" ? "пре-релиз" : "релиз"}`;
}
