// kopecks and a store's cents are both minor units: the currency decides how they read
export function paymentAmount(minor: number, currency: string | undefined, roubles: (kopecks: number) => string, locale: string): string {
  const code = (currency || "RUB").toUpperCase();
  if (code === "RUB") return `${roubles(minor)} ₽`;
  return new Intl.NumberFormat(locale === "en" ? "en-US" : "ru-RU", { style: "currency", currency: code }).format(minor / 100);
}
