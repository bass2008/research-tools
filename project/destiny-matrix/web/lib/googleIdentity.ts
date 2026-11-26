import type { GoogleAuthChallenge } from "./api";
import type { Lang } from "./i18n/lang";

export interface GoogleCredential { credential: string }
export interface GoogleIdentity {
  initialize(options: { client_id: string; nonce: string; callback: (response: GoogleCredential) => void;
    auto_select: false; ux_mode: "popup" }): void;
  renderButton(element: HTMLElement, options: { type: "standard"; theme: "outline"; size: "large" | "medium";
    text: "signin_with" | "signup_with" | "continue_with"; shape: "rectangular"; locale: Lang; width?: number }): void;
}

export function googleIdentity(): GoogleIdentity | undefined {
  return (window as Window & { google?: { accounts?: { id?: GoogleIdentity } } }).google?.accounts?.id;
}

/** GIS owns its branded button and popup; there is no custom OAuth button or One Tap. */
export function renderGoogleButton(identity: GoogleIdentity, element: HTMLElement, challenge: GoogleAuthChallenge,
  locale: Lang, mode: "login" | "register" | "link", callback: (response: GoogleCredential) => void) {
  identity.initialize({ client_id: challenge.client_id, nonce: challenge.nonce, callback, auto_select: false, ux_mode: "popup" });
  if (mode === "link") {
    identity.renderButton(element, { type: "standard", theme: "outline", size: "medium", text: "continue_with", shape: "rectangular", locale });
    return;
  }
  // GIS draws at most 400 px; the rest of the form's buttons take its full width
  identity.renderButton(element, { type: "standard", theme: "outline", size: "large",
    text: mode === "register" ? "signup_with" : "signin_with", shape: "rectangular", locale,
    width: Math.min(400, Math.max(200, Math.round(element.clientWidth) || 400)) });
}
