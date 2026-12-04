// as in the app: store build 1.2.0 with JS update 7 is «1.2.7», the third number belongs to updates
// (docs/mobile-requirements.md «Версии и обновления»); no update — the build's own version
export function appVersionLabel(runtime: string, update: number | null | undefined): string {
  if (!update) return runtime;
  const parts = /^(\d+)\.(\d+)\.(\d+)$/.exec(runtime);
  return parts ? `${parts[1]}.${parts[2]}.${Number(parts[3]) + update}` : `${runtime}+${update}`;
}

// «7,4 МБ», «747 КБ» in thousands, as Android shows sizes: how much a phone downloads
export function appFileSize(bytes: number, locale: "ru" | "en"): string {
  if (bytes < 1000) return locale === "ru" ? "< 1 КБ" : "< 1 KB";
  const mb = bytes >= 1_000_000, value = mb ? bytes / 1_000_000 : bytes / 1000;
  const number = value.toLocaleString(locale === "ru" ? "ru-RU" : "en-GB", { maximumFractionDigits: mb ? 1 : 0 });
  return `${number} ${locale === "ru" ? (mb ? "МБ" : "КБ") : (mb ? "MB" : "KB")}`;
}
