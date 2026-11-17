import { setScheme, type Scheme } from './scheme';

// A new scheme remounts every screen; the veil in app/_layout covers that, and blocks mounted
// meanwhile skip their entrance animation (components/lux/motion.tsx Reveal).
let quietUntil = 0;
const veils = new Set<(next: Scheme) => void>();

export const schemeSettling = () => Date.now() < quietUntil;

export function applyScheme(next: Scheme) {
  quietUntil = Date.now() + 1500;
  setScheme(next);
}

export function changeScheme(next: Scheme) {
  if (!veils.size) { applyScheme(next); return; }
  veils.forEach(veil => veil(next));
}

export function onSchemeChange(veil: (next: Scheme) => void) {
  veils.add(veil);
  return () => { veils.delete(veil); };
}
