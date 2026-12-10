"use client";

import { useEffect, useRef, useState } from "react";
import ReportSections from "@/components/matrix/ReportSections";
import { useLocale } from "@/components/ui/LocaleProvider";
import type { SectionOut } from "@/lib/publicSpec";

export default function ExampleRest() {
  const L = useLocale();
  const mark = useRef<HTMLDivElement>(null);
  const [sections, setSections] = useState<SectionOut[] | null>(null);

  useEffect(() => {
    const node = mark.current;
    if (!node) return;
    let alive = true;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      fetch("/api/sections?example=1", { headers: { "Accept-Language": L } })
        .then((response) => (response.ok ? response.json() : null))
        .then((body) => {
          if (alive && body?.sections) setSections(body.sections as SectionOut[]);
        })
        .catch(() => /* quiet: netwatch reports the request; the sample keeps its first part */ undefined);
    }, { rootMargin: "0px 0px 1500px 0px" });
    observer.observe(node);
    return () => {
      alive = false;
      observer.disconnect();
    };
  }, [L]);

  return sections
    ? <ReportSections locale={L} sections={sections} listOnly />
    : <div ref={mark} data-testid="example-rest" aria-busy="true" />;
}
