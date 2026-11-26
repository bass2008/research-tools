import { afterEach, expect, it, vi } from "vitest";
import { forLocale } from "./api";
import { renderGoogleButton, type GoogleIdentity } from "./googleIdentity";

afterEach(() => vi.unstubAllGlobals());
it.each(["ru", "en"] as const)("renders the official localized button with the exact server nonce (%s)", locale => {
  const identity: GoogleIdentity = { initialize: vi.fn(), renderButton: vi.fn() };
  const element = {} as HTMLElement, callback = vi.fn();
  renderGoogleButton(identity, element, { client_id: "client-id", challenge: "server-challenge", nonce: "server-nonce" }, locale, "login", callback);
  expect(identity.initialize).toHaveBeenCalledExactlyOnceWith({ client_id: "client-id", nonce: "server-nonce", callback, auto_select: false, ux_mode: "popup" });
  expect(identity.renderButton).toHaveBeenCalledWith(element, expect.objectContaining({ type: "standard", locale, text: "signin_with" }));
  // Rendering or cancelling a popup is not authentication. Only a received credential calls back.
  expect(callback).not.toHaveBeenCalled();
});
it("sends the credential with the way back as a JSON POST and hands over a letter answer", async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({ ok: true, verification_sent: true, email: "ivan@mail.ru" }))
    .mockResolvedValueOnce(Response.json({ authenticated: true, user: { id: 5, has_password: false } }));
  vi.stubGlobal("fetch", fetcher);
  const api = forLocale("en").api;
  await expect(api.googleLogin("id-token-secret", "one-use-challenge", "?return=pair")).resolves.toMatchObject({ verification_sent: true, email: "ivan@mail.ru" });
  await expect(api.googleLinkConfirm("letter-token")).resolves.toMatchObject({ authenticated: true });
  expect(fetcher.mock.calls[0][0]).toBe("/api/auth/google");
  expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body))).toEqual({ credential: "id-token-secret", challenge: "one-use-challenge", back: "?return=pair" });
  expect(fetcher.mock.calls[1][0]).toBe("/api/auth/google/link/confirm");
});
it("does not automatically replay a one-use login after a network failure", async () => {
  const fetcher = vi.fn(async () => { throw new Error("Offline"); }); vi.stubGlobal("fetch", fetcher);
  await expect(forLocale("en").api.googleLogin("credential", "challenge")).rejects.toMatchObject({ status: 0 });
  expect(fetcher).toHaveBeenCalledOnce();
});
