export const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

const HTML: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const escHtml = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => HTML[c]);
