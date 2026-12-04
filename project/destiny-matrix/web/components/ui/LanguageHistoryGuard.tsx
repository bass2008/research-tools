"use client";

import { useEffect } from "react";
import { splitPublicPath } from "@/lib/publicRouting";

// The language switch rewrites the address in place. A history step to an entry of the other language may restore
// a page Next keeps under another root layout (app/[site]/[lang]) and leave this one's <html>: load that entry anew.
export default function LanguageHistoryGuard() {
  useEffect(() => {
    let timer = 0;
    const check = () => {
      const wanted = splitPublicPath(location.pathname).locale;
      if (wanted && !document.documentElement.lang.startsWith(wanted)) location.reload();
    };
    // after Next has rendered the restored entry: a reload only where its <html> kept the other language
    const later = () => { clearTimeout(timer); timer = window.setTimeout(check, 400); };
    addEventListener("popstate", later);
    return () => { removeEventListener("popstate", later); clearTimeout(timer); };
  }, []);
  return null;
}
