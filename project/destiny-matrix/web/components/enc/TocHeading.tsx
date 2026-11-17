import type { ReactNode } from "react";

// Heading that the encyclopedia frame lists in the "This article" menu. The frame shows the menu
// only on pages whose article carries a `data-toc-root` — the server decides, so nothing shifts.
export const TOC_MIN = 5;

// `label` is the section's short name for the menu; the heading on the page keeps its full text
export default function TocHeading({ id, label, children }: { id: string; label?: string; children: ReactNode }) {
  return <h2 id={id} data-toc={label ?? ""}>{children}</h2>;
}
