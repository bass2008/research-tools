import { cache } from "react";
import { apiUpstream } from "./settings/server";

export interface NyFlags { design: boolean; sale: boolean }

// read at render so <html data-ny-design> comes with the markup; null — the API was silent, the browser asks itself.
// A minute's revalidation keeps the pages static: a switch in the price table reaches them within a minute.
export const newYearFlags = cache(async (): Promise<NyFlags | null> => {
  try {
    const res = await fetch(`${apiUpstream()}/api/newyear`, { next: { revalidate: 60 }, signal: AbortSignal.timeout(1000) });
    if (!res.ok) return null;
    const body = await res.json();
    return { design: body.design === true, sale: body.sale === true };
  } catch {
    return null;
  }
});
