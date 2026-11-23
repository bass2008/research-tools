import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
vi.mock("@/components/ui/LocaleProvider", () => ({ useLocale: () => "en", useSite: () => "com" }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }) }));
import AuthForm from "./AuthForm";
import { authDestination } from "@/lib/afterSignIn";
import PasswordSetup, { passwordlessVia } from "./PasswordSetup";

it("keeps password login and renders no fake Google button or global script before configuration", () => {
  const html = renderToStaticMarkup(<AuthForm mode="login" locale="en" />);
  expect(html).toContain('data-testid="auth-email"'); expect(html).toContain('data-testid="auth-password"');
  expect(html).not.toContain("accounts.google.com"); expect(html).not.toContain('data-testid="google-sign-in"');
});
it.each([
  ["?order=arcana-12-abcdef12", false, "/pay/done?order=arcana-12-abcdef12"],
  ["?reading=42", false, "/matrix/individual/42"],
  ["?reading=42&order=arcana-12-abcdef12", true, "/account/delete"],
  ["?return=account-delete", false, "/account/delete"],
  ["?reading=https://evil.example&return=https://evil.example", false, "/account"],
  ["?order=arcana-12-abcdef12%26redirect%3Dhttps://evil.example", false, "/account"],
] as const)("preserves the safe post-login destination (%s)", (search, deletion, expected) => {
  expect(authDestination(search, deletion)).toBe(expected);
});
it.each(["ru", "en"] as const)("offers Google-only users the existing email password setup flow (%s)", locale => {
  const html = renderToStaticMarkup(<PasswordSetup email="person@example.test" locale={locale} via="google" />);
  expect(html).toContain('data-testid="password-setup"');
  expect(html).toContain(locale === "en" ? "Email a password setup link" : "Получить ссылку для установки пароля");
  expect(html).not.toContain('type="password"');
});
it.each(["login", "register"] as const)("offers password recovery on the %s form before any error", mode => {
  const html = renderToStaticMarkup(<AuthForm mode={mode} locale="ru" />);
  expect(html).toMatch(/href="[^"]*\/forgot/);
  expect(html).toContain("Восстановить");
});

it.each([["vk", "вход через VK ID", "Вход через VK ID сохранится"], ["google", "вход Google", "Вход Google сохранится"],
  [null, "У аккаунта пока нет пароля", "чтобы входить"]] as const)(
  "names the sign-in the passwordless account really uses (%s)", (via, uses, keeps) => {
    const html = renderToStaticMarkup(<PasswordSetup email="person@example.test" locale="ru" via={via} />);
    expect(html).toContain(uses);
    expect(html).toContain(keeps);
  });

it("names VK or Google only when the account really has it", () => {
  const me = (extra: object) => ({ user: { id: 1, email: "a@b.ru" }, ...extra }) as unknown as Parameters<typeof passwordlessVia>[0];
  expect(passwordlessVia(me({ vk: { name: "Сергей" } }))).toBe("vk");
  expect(passwordlessVia(me({ vk: null, google: true }))).toBe("google");
  // after unlinking VK nothing is left: neither VK nor Google is named
  expect(passwordlessVia(me({ vk: null, google: false }))).toBeNull();
  expect(passwordlessVia(null)).toBeNull();
});
