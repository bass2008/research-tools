// Self-contained: Header inlines its source so the header is fitted before the first paint.
// Each step only adds compression to the one before, so narrowing the window never brings back
// a word, a logo or a link that a wider window had already dropped. Sections become icons with the
// open one still named; once not even that name fits, they move to the bottom tab bar
// (html[data-bnav]). «Купить» stays.
export function fitHeader(row: HTMLElement): void {
  const nav = row.querySelector<HTMLElement>(".hnav");
  const logo = row.querySelector<HTMLElement>(".logo");
  if (!nav || !logo) return;
  const order = ["short-logo", "icons", "bar", "no-reg", "tight", "small", "tiny"];
  const fits = () => {
    if (row.scrollWidth > row.clientWidth + 1) return false;
    const firstLine = logo.getBoundingClientRect().bottom;
    for (let i = 0; i < row.children.length; i++) {
      const el = row.children[i] as HTMLElement;
      // a squeezed block (sign-in links, «Кабинет») overlaps its neighbour without widening the row
      if (el.scrollWidth > el.clientWidth + 1) return false;
      if (el !== nav && el.getBoundingClientRect().top >= firstLine) return false;
    }
    return true;
  };
  // the open section keeps its name among the icons; every section is tried as the open one, so the
  // header looks the same on every page of one width and does not jump when another section opens
  const links = Array.from(nav.querySelectorAll<HTMLElement>("a"));
  // the class attributes go back exactly as React rendered them, or hydration sees a mismatch
  const classes = links.map((a) => a.getAttribute("class"));
  const fitsAny = () => {
    let ok = true;
    for (const a of links) {
      for (const b of links) b.classList.toggle("on", b === a);
      if (!fits()) { ok = false; break; }
    }
    links.forEach((a, i) => { const c = classes[i]; if (c === null) a.removeAttribute("class"); else a.setAttribute("class", c); });
    return ok && fits();
  };
  const apply = (n: number) => {
    for (let i = 0; i < order.length; i++) (order[i] === "icons" ? nav : row).classList.toggle(order[i], i < n);
    // an attribute React does not render: a class on <html> would fail hydration
    if (order.indexOf("bar") < n) document.documentElement.setAttribute("data-bnav", "");
    else document.documentElement.removeAttribute("data-bnav");
  };
  row.classList.add("fitting", "fitted", "oneline");
  for (let n = 0; n <= order.length; n++) {
    apply(n);
    if (fitsAny()) break;
  }
  row.classList.remove("fitting");
}
