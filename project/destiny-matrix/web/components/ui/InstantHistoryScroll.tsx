"use client";

import { useEffect } from "react";

// Back and Forward put the page back where it was at once: the smooth scroll of <html> is meant for anchors,
// and the browser restoring a long page flew it from the top through the order form
export default function InstantHistoryScroll() {
  useEffect(() => {
    const html = document.documentElement;
    let timer = 0;
    const instant = () => {
      html.style.scrollBehavior = "auto";
      clearTimeout(timer);
      timer = window.setTimeout(() => { html.style.scrollBehavior = ""; }, 1000);
    };
    addEventListener("popstate", instant);
    return () => { removeEventListener("popstate", instant); clearTimeout(timer); };
  }, []);
  return null;
}
