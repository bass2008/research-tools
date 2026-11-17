// Contract with the mobile app (mobile/app.config.ts: scheme; WebPage: applicationNameForUserAgent).
export const APP_UA = "ArcanaSenseApp";
export const APP_SCHEME = "arcanasense";

// Before the first paint, so the site's header and footer never flash inside the app's window.
export const IN_APP_SCRIPT = `if(navigator.userAgent.indexOf("${APP_UA}")>=0)document.documentElement.classList.add("in-app")`;

export const isAppRequest = (req: Request) => (req.headers.get("user-agent") ?? "").includes(APP_UA);
