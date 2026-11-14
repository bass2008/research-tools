"use client";

import { usePathname } from "next/navigation";
import { useLayoutEffect } from "react";
import { fitHeader } from "@/components/ui/fitHeader";

export default function HeaderFit() {
  const path = usePathname();
  useLayoutEffect(() => {
    const row = document.querySelector<HTMLElement>(".site-header .hrow");
    const header = document.querySelector<HTMLElement>(".site-header");
    if (!row || !header) return;
    // the header's real height for bars that stick under it: it differs by width and language
    const measure = () => document.documentElement.style.setProperty("--site-hdr", `${header.offsetHeight}px`);
    let frame = 0;
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => { fitHeader(row); measure(); });
    };
    fitHeader(row);
    measure();
    const observer = new ResizeObserver(schedule);
    observer.observe(header);
    observer.observe(row);
    for (const el of row.children) observer.observe(el);
    void document.fonts?.ready.then(schedule);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [path]);
  return null;
}
