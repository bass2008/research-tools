import { computePair } from "@/lib/pair/engine";
import { FREE } from "@/lib/pair/spheres";

type Points = Record<string, number>;

// The unit of a sphere in the couple corpus (web/content/<lang>/pair-units.json) for a couple's points.
export function unitKey(id: string, p: Points): string | null {
  switch (id) {
    case "meet": return `meet:${p.A}+${p.B}`;
    case "atmosphere": return `atmosphere:${p.E}`;
    case "image": return `image:${p.A}`;
    case "fills": return `fills:${p.F}`;
    case "material": return `material:${p.C}`;
    case "money": return `money:${p.L}-${p.R2}-${p.R}`;
    case "relations": return `relations:${p.R}-${p.R1}-${p.M}`;
    case "tasks": return `tasks:${p.M}-${p.N}-${p.D}`;
    case "spoils": return `spoils:${p.G}`;
    case "values": return `values:${p.spiritual}`;
  }
  return null;
}

export const UNIT_KEY = /^[a-z]+:[0-9+-]+$/;

// Keys of the open spheres for the couples of `me` with each of `births`: only their texts travel.
export function openUnitKeys(me: string, births: string[]): string[] {
  const out = new Set<string>();
  for (const birth of births) {
    try {
      const p = computePair(me, birth).p as unknown as Points;
      for (const id of FREE) { const key = unitKey(id, p); if (key) out.add(key); }
    } catch { /* quiet: an impossible date has no couple */ }
  }
  return [...out].sort();
}
