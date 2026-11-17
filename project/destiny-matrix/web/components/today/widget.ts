import { addDays, cellLit, checkBirth, dateOf, dayLit, dmy, isEvening, keyOf, noon, parseBirth } from "@/lib/today/model";
import { cap, escHtml as esc } from "@/lib/today/text";
import { todayCards } from "@/lib/today/cards";
import { todayPhrases } from "@/lib/today/phrases";
import { todayUi } from "@/lib/today/ui";
import { byId, hit, lifecycle, linkHTML } from "./dom";
import type { TodayDeps } from "./types";
import type { Day, TodayView } from "@/lib/today/model";

export function mountToday(deps: TodayDeps): () => void {
  const SHADOW_ROOT = deps.shadow;
  const PH = todayPhrases(deps.lang);
  const CD = todayCards(deps.lang, deps.data || null);
  const UI = todayUi(deps.lang);
  const { on, every, later, frame: nextFrame, stop } = lifecycle();
  const $ = <T extends Element = HTMLElement>(id: string) => byId<T>(SHADOW_ROOT, id);
  const local: { v4render?: (birth: string | null) => void } = {};

(() => {
const EN = deps.engine;
const TD = deps.data || null;
const app = $('app');

type Mode = 'new' | 'known' | 'first';
type Ring = 'month' | 'year';
interface State {
  birth: string | null; mode: Mode; sel: number; focus: string | null; manual: boolean;
  open: Record<Ring, boolean>; dayOpen: boolean; r: TodayView | null; pts: Record<string, number>;
  rot: number; hand: { a: number; L: number }; kept: boolean; asked: boolean; changing: boolean; ymark: number | null; swiped: boolean;
}

// point -> [chapter, position key, other chapters]: web/lib/today/points.ts


const TODAY = (() => {
  const n = new Date();
  return noon(n.getFullYear(), n.getMonth(), n.getDate());
})();
const HOUR = new Date().getHours();
const EVENING = isEvening(new Date());
const PAID = deps.paid;
const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const MQ = matchMedia('(max-width: 999px)');
let COMPACT = false;
const LOCK = '<svg width="11" height="12" viewBox="0 0 11 12" aria-hidden="true"><rect x="1" y="5" width="9" height="6.5" rx="1.5" fill="currentColor"/><path d="M3 5V3.6a2.5 2.5 0 0 1 5 0V5" fill="none" stroke="currentColor" stroke-width="1.3"/></svg>';

// the site keeps the date (deps.saveBirth); this only tells whether the browser lets it persist
const storageBlocked = (() => {
  try { localStorage.setItem('__t', '1'); localStorage.removeItem('__t'); return false; } catch (e) { return true; }
})();

const saved = parseBirth(deps.birth) ? deps.birth : null;
const S: State = {
  birth: saved,
  mode: 'new', sel: 0, focus: null, manual: false,
  open: { month: false, year: false }, dayOpen: false, r: null, pts: {},
  rot: 0, hand: { a: -90, L: 0 }, kept: !!saved, asked: false, changing: false, ymark: null, swiped: false,
};
// the known screens run only with a date: these read it without a null check at every use
function view(): TodayView { if (!S.r) throw new Error('today: no date'); return S.r; }
function me(): string { if (!S.birth) throw new Error('today: no date'); return S.birth; }
S.mode = S.birth ? 'known' : 'new';
const kept = deps.restore as { date?: string; day?: number } | null;
if (kept && kept.date === keyOf(TODAY) && Number.isInteger(kept.day) && kept.day! >= 0 && kept.day! <= 6) S.sel = kept.day!;
deps.keepPick(() => ({ date: keyOf(TODAY), day: S.sel }));

const T = (n: number) => CD.title(n);
const nt = (n: number) => `${n}&nbsp;· ${T(n)}`;
const lab = (k: string) => CD.label(k);
const FAIL = `<p class="fail">${UI.loadFail} <button class="linkbtn" type="button" onclick="location.reload()">${UI.reloadPage}</button></p>`;
const dayDate = (d: Day) => noon(d.date.getFullYear(), d.date.getMonth(), d.date.getDate());
const longDate = (d: Date) => `${PH.weekday(d.getDay())}, ${PH.dayMonth(d)}`;

/* geometry: web/lib/matrixMap.ts — same angles and radius ratios (R_IN = R_OUT·142/248) */
const C = 200;
const P = (a: number, r: number): [number, number] => { const t = a * Math.PI / 180; return [C + r * Math.cos(t), C + r * Math.sin(t)]; };
const f1 = (n: number) => n.toFixed(1);
type RingKey = 'o' | 'i' | 'm' | 'h' | 'c';
type Size = 'big' | 'mid' | 'sm' | 'ctr';
const GEO: Array<[string, number, RingKey, Size]> = [
  ['A',180,'o','big'],['B',-90,'o','big'],['C',0,'o','big'],['D',90,'o','big'],
  ['F',225,'o','mid'],['G',-45,'o','mid'],['H',45,'o','mid'],['I',135,'o','mid'],
  ['J',180,'i','mid'],['K',-90,'i','mid'],['L',0,'i','mid'],['M',90,'i','mid'],
  ['N',90,'m','sm'],['O',180,'m','sm'],['P',-90,'m','sm'],['Q',0,'m','sm'],
  ['S',180,'h','sm'],['T',-90,'h','sm'],
  ['R',45,'i','sm'],['R1',67.5,'i','sm'],['R2',22.5,'i','sm'],
  ['E',0,'c','ctr'],
];
function layout(RO: number) {
  const RI = RO * 142 / 248, R: Record<RingKey, number> = { o: RO, i: RI, m: (RO + RI) / 2, h: RI / 2, c: 0 };
  return GEO.map(([k, a, ring, sz]) => { const r = R[ring]; const [x, y] = P(a, r); return { k, a, r, sz, x, y }; });
}
function frame(RO: number) {
  const RI = RO * 142 / 248;
  const poly = (as: number[], r: number) => as.map(a => P(a, r).map(f1).join(',')).join(' ');
  let s = `<polygon class="side" points="${poly([180, 225, -90, -45, 0, 45, 90, 135], RO)}"/>`;
  s += `<polygon class="diag" points="${poly([-90, 0, 90, 180], RI)}"/><polygon class="diag" points="${poly([-45, 45, 135, 225], RI)}"/>`;
  for (const a of [180, 225, -90, -45]) { const [x1, y1] = P(a, RO), [x2, y2] = P(a + 180, RO); s += `<line class="axis" x1="${f1(x1)}" y1="${f1(y1)}" x2="${f1(x2)}" y2="${f1(y2)}"/>`; }
  return s;
}
function sector(r1: number, r2: number, a1: number, a2: number) {
  const [x1, y1] = P(a1, r2), [x2, y2] = P(a2, r2), [x3, y3] = P(a2, r1), [x4, y4] = P(a1, r1);
  const lg = a2 - a1 > 180 ? 1 : 0;
  return `M${f1(x1)} ${f1(y1)}A${r2} ${r2} 0 ${lg} 1 ${f1(x2)} ${f1(y2)}L${f1(x3)} ${f1(y3)}A${r1} ${r1} 0 ${lg} 0 ${f1(x4)} ${f1(y4)}Z`;
}
function arc(r: number, a1: number, a2: number) {
  const [x1, y1] = P(a1, r), [x2, y2] = P(a2, r);
  return `M${f1(x1)} ${f1(y1)}A${r} ${r} 0 ${a2 - a1 > 180 ? 1 : 0} 1 ${f1(x2)} ${f1(y2)}`;
}

const RO = 122, WI = 136, WO = 156, WM = 146, MI = 160.5, MO = 170, MC = 165.5, YR = 185;
const SZ: Record<Size, number> = { big: 11, mid: 9.5, sm: 8, ctr: 15 }, FS: Record<Size, number> = { big: 11.5, mid: 10, sm: 8.8, ctr: 14.5 };
const SZC: Record<Size, number> = { big: 4.6, mid: 3.8, sm: 3.1, ctr: 8 }, BLOOM = 15;
const ptSize = (sz: Size, lit: boolean) => !COMPACT ? SZ[sz] : lit ? BLOOM : SZC[sz];
const W = 360 / 7, GM = 16, GY = 22;
const yearFrac = (d: Date) => { const y = d.getFullYear(); return (d.getTime() - new Date(y, 0, 1).getTime()) / (new Date(y + 1, 0, 1).getTime() - new Date(y, 0, 1).getTime()); };
const yAng = (f: number) => -90 + GY / 2 + f * (360 - GY);
const daysIn = (d: Date) => new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
const mAng = (day: number, N: number) => -90 + GM / 2 + (day - 0.5) * (360 - GM) / N;
const RING: Record<RingKey, number> = { o: 0, i: .25, m: .45, h: .55, c: .7 };

function dialSVG(blank: boolean) {
  const r = blank ? null : view();
  const y = TODAY.getFullYear();
  const fMay = yearFrac(noon(y, 4, 1)), fSep = yearFrac(noon(y, 8, 1));
  const per = [[0, fMay], [fMay, fSep], [fSep, 1]];
  const cur = r ? r.year.current : (TODAY.getMonth() <= 3 ? 0 : TODAY.getMonth() <= 7 ? 1 : 2);
  const label = blank ? UI.dialSample : UI.dialMine;
  const cp = !blank && COMPACT;
  let s = `<svg class="dial${blank ? ' blank' : ''}${cp ? ' cp' : ''}" viewBox="0 0 400 400" role="group" aria-label="${label}">`;
  s += `<defs><radialGradient id="disc${blank ? 'b' : ''}" cx="50%" cy="42%" r="60%"><stop offset="0" stop-color="${blank ? '#2b4258' : '#21405e'}"/><stop offset=".62" stop-color="${blank ? '#22374c' : '#16283c'}"/><stop offset="1" stop-color="${blank ? '#1b2d3f' : '#101e2f'}"/></radialGradient>`;
  s += `<radialGradient id="halo"><stop offset="0" stop-color="#5fd3c9" stop-opacity=".85"/><stop offset=".55" stop-color="#5fd3c9" stop-opacity=".28"/><stop offset="1" stop-color="#5fd3c9" stop-opacity="0"/></radialGradient>`;
  s += `<filter id="soft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>`;
  s += `<circle cx="200" cy="200" r="199.5" fill="url(#disc${blank ? 'b' : ''})"/><circle class="rim" cx="200" cy="200" r="197.5"/>`;

  s += `<g class="yr">`;
  per.forEach(([a, b], i) => { s += `<path class="arc ${i < cur ? 'past' : i === cur ? 'cur' : ''}" d="${arc(YR, yAng(a) + 1.8, yAng(b) - 1.8)}"/>`; });
  per.forEach(([a, b], i) => {
    const [x, yy] = P(yAng((a + b) / 2), YR);
    s += `<g class="chip pchip${i === cur ? ' cur' : ''}" id="pc${i}" style="--dl:.5s"><circle class="c" cx="${f1(x)}" cy="${f1(yy)}" r="${cp ? 10.5 : 9.5}"/><text x="${f1(x)}" y="${f1(yy)}" font-size="${cp ? 12 : 10}">${r ? r.year.periods[i] : ''}</text></g>`;
  });
  s += `<g class="chip" id="ychip" style="--dl:.55s"><circle class="chalo" cx="200" cy="${200 - YR}" r="22"/><circle class="c" cx="200" cy="${200 - YR}" r="${cp ? 11 : 10.5}"/><text x="200" y="${200 - YR}" font-size="${cp ? 12.5 : 11}">${r ? r.year.n : ''}</text></g>`;
  s += `<g id="ymark" class="ymark"><path d="M200 ${200 - YR - 4} l-3.8 -7 h7.6 z"/><circle cx="200" cy="${200 - YR}" r="2.4"/></g>`;
  s += `<circle class="ringhit" data-ring="year" cx="200" cy="200" r="186" stroke-width="22"/></g>`;

  const N = daysIn(TODAY), td = TODAY.getDate();
  s += `<g class="mo">`;
  for (let d = 1; d <= N; d++) {
    const a = mAng(d, N), [x1, y1] = P(a, d === td ? MI - 0.5 : MI + 1.5), [x2, y2] = P(a, d === td ? MO + 1 : MO - 1.5);
    s += `<line class="tick${d < td ? ' past' : ''}${d === td ? ' today' : ''}" id="mt${d}" x1="${f1(x1)}" y1="${f1(y1)}" x2="${f1(x2)}" y2="${f1(y2)}"/>`;
  }
  s += `<g class="chip" id="mchip" style="--dl:.5s"><circle class="chalo" cx="200" cy="${200 - MC}" r="19"/><circle class="c" cx="200" cy="${200 - MC}" r="${cp ? 9 : 8.5}"/><text x="200" y="${200 - MC}" font-size="${cp ? 11 : 9.5}">${r ? r.month.n : ''}</text></g>`;
  s += `<circle class="ringhit" data-ring="month" cx="200" cy="200" r="165" stroke-width="10"/></g>`;

  s += `<g class="wk" id="wk">`;
  for (let i = 0; i < 7; i++) {
    const a = -90 + i * W;
    s += `<path class="seg" data-i="${i}" d="${sector(WI, WO, a - W / 2 + 1, a + W / 2 - 1)}"/>`;
  }
  for (let i = 0; i < 7; i++) {
    const a = -90 + i * W, [x, yy] = P(a, WM);
    const wd = r ? PH.weekdayShort(r.week[i].date.getDay()).toUpperCase() : '';
    s += `<g class="wl" id="wl${i}" data-x="${f1(x)}" data-y="${f1(yy)}"><text class="wd" x="${f1(x - 7.5)}" y="${f1(yy + 0.4)}" font-size="6.4" style="--dl:.45s">${wd}</text><text class="wn" x="${f1(cp ? x : x + 6)}" y="${f1(yy)}" font-size="${cp ? 15 : 11.5}" style="--dl:.45s">${r ? r.week[i].n : ''}</text></g>`;
  }
  const [tx, ty] = P(-90, WI - 3.4);
  s += `<circle class="tdot" cx="${f1(tx)}" cy="${f1(ty)}" r="1.7"/>`;
  s += `</g>`;

  s += `<g class="d-frame">${frame(RO)}</g>`;
  s += `<path id="ghand" class="ghand" d=""/>`;
  s += `<g id="hand" class="hand off" filter="url(#soft)"><path id="handp" d=""/><circle class="tail" cx="200" cy="200" r="3.4"/></g>`;
  if (blank) {
    s += `<g class="sweep">`;
    for (let i = 0; i < 7; i++) s += `<line x1="200" y1="200" x2="${f1(P(-90 - i * 3.2, RO + 4)[0])}" y2="${f1(P(-90 - i * 3.2, RO + 4)[1])}" stroke-width="${2.2 - i * .22}" opacity="${(0.9 - i * .13).toFixed(2)}"/>`;
    s += `</g>`;
  }
  s += `<g class="pts">`;
  for (const p of layout(RO)) {
    const rr = cp ? SZC[p.sz] : SZ[p.sz], RR = cp ? BLOOM + (p.sz === 'ctr' ? 1 : 0) : rr, val = blank ? '' : S.pts[p.k];
    const aria = blank ? '' : ` tabindex="0" role="button" aria-label="${esc(lab(p.k))}: ${val} · ${esc(T(S.pts[p.k]))}"`;
    s += `<g class="pt ${p.sz}" data-k="${p.k}"${aria} style="--dl:${(0.08 + RING[GEO.find(g => g[0] === p.k)![2]]).toFixed(2)}s">`;
    s += `<circle class="hit" cx="${f1(p.x)}" cy="${f1(p.y)}" r="${cp ? 13.5 : Math.max(rr + 4, 12.5)}"/>`;
    s += `<circle class="halo" cx="${f1(p.x)}" cy="${f1(p.y)}" r="${RR + 14}"/>`;
    s += `<circle class="tmr" cx="${f1(p.x)}" cy="${f1(p.y)}" r="${rr + (cp ? 5.5 : 4)}"/>`;
    s += `<circle class="foc" cx="${f1(p.x)}" cy="${f1(p.y)}" r="${rr + 3.4}"/>`;
    s += `<circle class="dot" cx="${f1(p.x)}" cy="${f1(p.y)}" r="${rr}"/>`;
    if (cp) s += `<circle class="bloom" cx="${f1(p.x)}" cy="${f1(p.y)}" r="${RR}"/>`;
    s += `<text class="num" x="${f1(p.x)}" y="${f1(p.y + 0.3)}" font-size="${cp ? 14.5 : FS[p.sz]}">${val}</text></g>`;
  }
  s += `</g></svg>`;
  return s;
}


/* tweening */
type Channel = 'wk' | 'hand' | 'y';
const tok: Record<Channel, number> = { wk: 0, hand: 0, y: 0 };
const ease = (t: number) => 1 - Math.pow(1 - t, 3);
function tween(ch: Channel, dur: number, fn: (t: number) => void) {
  const id = ++tok[ch];
  if (RM || !dur) { fn(1); return; }
  const t0 = performance.now();
  const step = (now: number) => { if (id !== tok[ch]) return; const t = Math.min(1, (now - t0) / dur); fn(ease(t)); if (t < 1) nextFrame(step); };
  nextFrame(step);
}
const shortest = (from: number, to: number) => from + ((((to - from) % 360) + 540) % 360 - 180);
function handPath(L: number) {
  if (L < 1) return '';
  return `M${C - 15} ${C - 1.5}L${C + L - 7} ${C - 1.25}L${C + L} ${C}L${C + L - 7} ${C + 1.25}L${C - 15} ${C + 1.5}Z`;
}

/* summary state */
function compute() { S.r = EN.today(me(), TODAY); S.pts = S.r.points; }
function ctxAt(i: number) { return i === 0 ? view() : EN.today(me(), dayDate(view().week[i])); }
function focusOf(lit: string[]) {
  if (S.focus && (S.manual || lit.includes(S.focus))) return S.focus;
  return lit[0] || null;
}


const ARC = (n: number, cls = '') => `<img class="arcimg ${cls}" src="/img/arcana/gen-${String(n).padStart(2, '0')}.webp" alt="${esc(UI.cardAlt(n, T(n)))}" loading="lazy">`;
function captionHTML(i: number, d: Day, fk: string | null) {
  const m = CD.caption({ i, date: dayDate(d), birth: me(), points: S.pts, focus: fk, paid: PAID });
  let s = `<h2>${esc(m.lead)} · ${m.n}&nbsp;· ${esc(m.name)}</h2>`;
  if (m.dayTitle) s += `<p class="cap-title">${esc(m.dayTitle)}</p>`;
  if (TD) s += `<p class="short">${esc(m.short)}</p>`;
  if (m.none || !m.where || !m.chapter) s += `<p class="where none">${esc(m.none ?? '')}</p>`;
  else {
    s += `<button class="where" type="button" data-go="point">${esc(m.where.text)}<span class="arr">&nbsp;↓</span></button>`;
    s += `<p class="chrow">${linkHTML(m.chapter, 'chl')}${m.chapter.locked ? `<span class="lockn">${LOCK}${esc(CD.lockNote)}</span>` : ''}</p>`;
  }
  if (m.coincidence) s += `<div><span class="coinc">✧ ${esc(m.coincidence)}</span></div>`;
  const e = CD.energy({ i, date: dayDate(d), n: d.n });
  if (e.failed || !e.plus || !e.minus) return `<div class="cap-row">${ARC(d.n, 'cap-img')}<div class="cap-t">${s}</div></div>${FAIL}`;
  const tog = `<button class="cap-tog" type="button" data-toggle="day" aria-expanded="${S.dayOpen}" aria-label="${esc(UI.dayMore)}">${chev}</button>`;
  return `<div class="cap-row">${ARC(d.n, 'cap-img')}<div class="cap-t">${s}</div>${tog}</div>${dayMoreHTML(e)}`;
}

function dayMoreHTML(m: ReturnType<typeof CD.energy>) {
  if (!m.plus || !m.minus) return '';
  const step = m.day ? `<p class="step cap-step"><b>${esc(m.day.stepLabel)}</b> ${esc(m.day.step)}</p>` : '';
  return `${step}<div class="cap-body">${m.day ? `<p class="dt-text">${esc(m.day.text)}</p>` : ''}
    <div class="kw">${m.words.map(k => `<span>${esc(k)}</span>`).join('')}</div>
    <div class="pm"><div><h4>${esc(m.plus.head)}</h4><ul>${m.plus.items.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>
    <div><h4>${esc(m.minus.head)}</h4><ul>${m.minus.items.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div></div>
    ${linkHTML(m.link, 'go')}
    <p class="honest">${esc(CD.honest)}</p>
    <p class="howcalc">${esc(m.howCalc)} ${linkHTML(m.howLink)}</p></div>`;
}

function pointCardHTML(i: number, d: Day, lit: string[], fk: string | null) {
  if (!fk) {
    const m = CD.noPoint({ i, date: dayDate(d), birth: me() });
    return `<p class="kick">${esc(m.kick)}</p><h3>${esc(m.title)}</h3><p class="lede">${esc(m.lede)}</p><p>${linkHTML(m.link, 'go')}</p><p class="small dim" style="margin:0">${esc(m.hint)}</p>`;
  }
  const m = CD.point({ i, date: dayDate(d), lit, focus: fk, points: S.pts, paid: PAID });
  const tabs = m.tabs.length ? `<div class="ptabs" role="group" aria-label="${UI.litPoints}">${m.tabs.map(x => `<button type="button" class="ptab${x.key === fk ? ' on' : ''}" data-k="${x.key}">${esc(x.label)}</button>`).join('')}</div>` : '';
  const text = m.text ? `<p class="ptext${m.text.cut ? ' cut' : ''}">${esc(m.text.text)}</p>` : FAIL;
  let ch = `<p>${esc(m.section.lede)}</p>${linkHTML(m.section.link, 'go')}${m.section.locked ? `<span class="lockn">${LOCK}${esc(CD.lockNote)}</span>` : ''}`;
  if (m.centre) ch += `<p style="margin:10px 0 6px">${esc(m.centre.text)}</p>${linkHTML(m.centre.link, 'go')}`;
  const back = m.back ? `<p style="margin:12px 0 0"><button type="button" class="linkbtn" data-back>${esc(m.back)}</button></p>` : '';
  return `${ARC(m.n, 'fr pc-img')}<p class="kick">${esc(m.kick)}</p>${tabs}<h3>${esc(m.title)}<span class="sym">${fk}</span></h3>
    <p class="hint">${esc(m.hint)}</p><p class="arcline">${esc(m.here)} <b>${m.n}&nbsp;· ${esc(m.name)}</b></p>${text}<div class="ch">${ch}</div>${back}`;
}

const ringIcon = (which: 'week' | Ring) => {
  const rr = { week: 9, month: 12.5, year: 16 };
  let s = '<svg class="rc-ico" viewBox="0 0 36 36" aria-hidden="true">';
  for (const k of ['week', 'month', 'year'] as const) s += `<circle cx="18" cy="18" r="${rr[k]}" fill="none" stroke="${k === which ? '#0e8f88' : '#c4d2d9'}" stroke-width="${k === which ? 2.6 : 1.2}"/>`;
  return s + '<circle cx="18" cy="18" r="3" fill="#16283c"/></svg>';
};
const chev = '<svg class="chev" width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M4 7l5 5 5-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';

function monthCardHTML(d: Day, ctx: TodayView) {
  const m = CD.month({ date: dayDate(d), n: ctx.month.n });
  const body = TD ? `<p>${esc(m.text)}</p>${m.step ? `<p class="step"><b>${esc(m.step.label)}</b> ${esc(m.step.text)}</p>` : ''}` : FAIL;
  return `<button class="rc-head" type="button" data-toggle="month" aria-expanded="${S.open.month}">${ringIcon('month')}<span class="t">
      <p class="kick">${esc(m.kick)}</p><h3>${esc(m.title)}</h3><p>${esc(m.sub)}</p></span>${ARC(m.n, 'rc-img')}${chev}</button>
    <div class="rc-body">${body}<p class="rc-links">${m.links.map(l => linkHTML(l, 'go')).join('')}</p></div>`;
}

function yearCardHTML(d: Day, ctx: TodayView) {
  const dd = dayDate(d), y = dd.getFullYear();
  const next = dd.getMonth() === 11 ? EN.today(me(), noon(y + 1, 0, 15)).year : undefined;
  const m = CD.year({ date: dd, today: TODAY, year: ctx.year, next });
  const per = m.periods.map(p => `<li class="${p.now ? 'cur' : ''}">${ARC(p.n, 'per-img')}<span class="pnum">${p.n}</span><span><b>${esc(p.range)}</b> · ${esc(p.name)}${p.now ? `<span class="now">${esc(m.nowLabel)}</span>` : ''}
      ${TD ? `<span class="s">${esc(p.short)}</span>` : ''}${linkHTML(p.link)}</span></li>`).join('');
  return `<button class="rc-head" type="button" data-toggle="year" aria-expanded="${S.open.year}">${ringIcon('year')}<span class="t">
      <p class="kick">${esc(m.kick)}</p><h3>${esc(m.title)}</h3><p>${esc(m.sub)}</p>${m.next ? `<p class="next-year">${esc(m.next)}</p>` : ''}</span>${ARC(m.n, 'rc-img')}${chev}</button>
    <div class="rc-body">${TD ? `<p>${esc(m.text)}</p>` : FAIL}<ul class="periods">${per}</ul><p class="rc-links">${m.links.map(l => linkHTML(l, 'go')).join('')}</p></div>`;
}

function themeCardHTML(i: number, d: Day, th: number) {
  const m = CD.theme({ i, date: dayDate(d), n: th, points: S.pts, lit: dayLit(S.pts, th) });
  return `${ARC(th, 'fr th-img')}<p class="kick">${esc(m.kick)}</p><h3>${esc(m.head)}</h3>
    ${TD ? `<p class="tt">${esc(m.title)}</p><p class="q">${esc(m.question)}</p><p class="step"><b>${esc(m.step.label)}</b> ${esc(m.step.text)}</p>` : FAIL}
    ${TD ? `<details class="th-more"><summary>${esc(m.more.label)}</summary>${m.more.paragraphs.map(x => `<p>${esc(x)}</p>`).join('')}</details>` : ''}
    ${m.mine ? `<p class="th-mine">${esc(m.mine.lead)}<a href="#pointCard" data-focus="${m.mine.point}">${esc(m.mine.label)}</a>${esc(m.mine.more)}</p>` : ''}
    <p class="forall">${esc(m.forAll)}</p>`;
}


/* date form */
function formHTML(prefill: string | null, change: boolean) {
  const p = prefill ? parseBirth(prefill) : null;
  const opts = Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}"${p && p.m === i + 1 ? ' selected' : ''}>${cap(PH.month(i))}</option>`).join('');
  const blocked = storageBlocked;
  return `<form class="form" id="dform" novalidate>
      <h2 class="ftitle">${change ? UI.form.titleChange : UI.form.titleNew}</h2>
      <div class="fields">
        <div><label for="fd">${UI.form.day}</label><input id="fd" inputmode="numeric" maxlength="2" autocomplete="bday-day" placeholder="${UI.form.dd}" value="${p ? p.d : ''}"></div>
        <div><label for="fm">${UI.form.month}</label><select id="fm" autocomplete="bday-month"><option value=""${p ? '' : ' selected'} disabled>${UI.form.month}</option>${opts}</select></div>
        <div><label for="fy">${UI.form.year}</label><input id="fy" inputmode="numeric" maxlength="4" autocomplete="bday-year" placeholder="${UI.form.yyyy}" value="${p ? p.y : ''}"></div>
      </div>
      <p class="err" id="ferr" role="alert" aria-live="polite"></p>
      <button class="btn wide fsubmit" type="submit">${UI.form.submit}</button>
      ${change ? '<p style="margin:10px 0 0;text-align:center"><button type="button" class="linkbtn" data-cancel>' + UI.form.cancel + '</button></p>' : `<p class="fnote">${esc(UI.form.noSex)}</p>`}
    </form>`;
}
function validate(): { iso: string } | { err: string } {
  const fd = $<HTMLInputElement>('fd'), fm = $<HTMLSelectElement>('fm'), fy = $<HTMLInputElement>('fy');
  [fd, fm, fy].forEach(el => el.classList.remove('bad'));
  const r = checkBirth({ d: fd.value, m: fm.value, y: fy.value }, TODAY, deps.lang);
  if ('iso' in r) return { iso: r.iso };
  const el = { d: fd, m: fm, y: fy }[r.field];
  el.classList.add('bad'); el.focus();
  return { err: r.message };
}
function bindForm(change: boolean) {
  const f = $<HTMLFormElement>('dform');
  const fd = $<HTMLInputElement>('fd'), fy = $<HTMLInputElement>('fy');
  fd.addEventListener('input', () => { fd.value = fd.value.replace(/\D/g, ''); });
  fy.addEventListener('input', () => { fy.value = fy.value.replace(/\D/g, ''); });
  f.addEventListener('submit', e => {
    e.preventDefault();
    const v = validate(), err = $('ferr');
    if (!('iso' in v)) { err.textContent = v.err; return; }
    err.textContent = '';
    enter(v.iso, change);
  });
  const c = f.querySelector('[data-cancel]');
  if (c) c.addEventListener('click', () => { S.changing = false; $('changebox').innerHTML = ''; });
}

function enter(iso: string, change: boolean) {
  deps.saveBirth(iso); S.kept = true;
  S.birth = iso; S.mode = change ? 'known' : 'first'; S.sel = 0; S.focus = null; S.manual = false; S.changing = false;
  S.hand = { a: -90, L: 0 }; S.rot = 0;
  render(true);
  // only when the page went past the widget's top: bring it back right under the site header
  const top = deps.root.getBoundingClientRect().top, bar = parseFloat(getComputedStyle(deps.root).getPropertyValue('--hdr')) || 0;
  if (top < bar) window.scrollBy({ top: top - bar, behavior: RM ? 'auto' : 'smooth' });
}
function mineHTML() {
  const m = CD.mine(deps.accountDates || []);
  return m ? `<div class="mine"><p class="kick">${esc(m.kick)}</p><h2 class="ftitle">${esc(m.title)}</h2>${m.items.map(i => `<button class="btn wide" type="button" data-mine="${esc(i.birth)}">${esc(i.label)}</button>`).join('')}</div>` : '';
}

/* screens */
function renderNew() {
  deps.root.classList.add('is-new');
  const m = CD.start({ n: EN.themeOfDay(TODAY) });
  app.innerHTML = `<div class="newgrid">
      <div><p class="lead-new">${esc(m.lead)}</p><div class="dialbox blank">${dialSVG(true)}</div></div>
      <div>${mineHTML()}${formHTML(null, false)}
        <p class="themeline">${esc(m.theme.head)}<b>${nt(m.theme.n)}</b>${m.theme.title ? ` — ${esc(m.theme.title)}` : ''}. ${linkHTML(m.about)}</p>
        <div class="see"><p class="kick">${esc(m.seeKick)}</p><ol>${m.see.map(line => `<li>${esc(line)}</li>`).join('')}</ol></div>
        <p class="honest">${esc(CD.honest)}</p>
        <p class="sample">${linkHTML(m.sample)}</p></div></div>`;
  placeYearMark(TODAY, false);
  bindForm(false);
}

function renderKnown(reveal: boolean) {
  deps.root.classList.remove('is-new');
  compute();
  const first = S.mode === 'first';
  const meta = `<span title="${UI.date.yours}">${dmy(me())}</span> · <button class="linkbtn" type="button" data-change>${UI.date.change}</button> · <button class="linkbtn" type="button" data-forget>${UI.date.forget}</button>`;
  const warn = storageBlocked ? `<span class="warnline">${UI.date.noStorage}</span>` : '';
  deps.root.classList.toggle('evening', EVENING);
  const hint = `<span class="rl">${ringIcon('week')}${esc(CD.ui.week)}</span><span class="rl">${ringIcon('month')}${cap(PH.month(TODAY.getMonth()))}</span><span class="rl">${ringIcon('year')}${esc(CD.ui.year(TODAY.getFullYear()))}</span><span class="rl-t">${UI.tapRing}</span>`;
  // the date heads the dial column: on a wide screen the day's card stands beside it instead of below an empty row
  app.innerHTML = `<div class="layout">
      <div class="col-dial">
        <div class="dayhead">${EVENING ? `<p class="dh-k">${UI.evening(HOUR)}</p>` : ''}<p class="dh-date">${cap(longDate(TODAY))}</p><p class="dh-meta">${meta}${warn}</p></div>
        <div id="changebox" class="changebox"></div>${first ? '<div class="toast" id="ask" role="status"></div>' : ''}
        <div class="dialbox" id="dialbox">${dialSVG(false)}</div>
        <div class="pager"><div class="rail" id="rail" role="group" aria-label="${UI.daysOfWeek}"></div><button class="pg" type="button" id="prev" aria-label="${esc(CD.ui.prevDay)}">${esc(CD.ui.back)}</button><div class="pg-mid" id="pgmid" aria-live="polite"></div><button class="pg" type="button" id="next" aria-label="${esc(CD.ui.nextDay)}">${esc(CD.ui.next)}</button></div>
        <p class="ringhint rlegend rh-d">${hint}</p>
      </div>
      <div class="col-cap">
        <div class="cap" id="cap" aria-live="polite"></div>
        <div id="tmrw"></div>
        ${first ? `<p class="cap-cta"><a class="btn sm" href="/report">${UI.readMine}</a></p>` : ''}
        <p class="ringhint rlegend rh-m">${hint}</p>
      </div>
      <div class="col-cards">
        <article class="card point" id="pointCard"></article>
        <article class="card ringcard" id="monthCard"></article>
        <article class="card ringcard" id="yearCard"></article>
        <article class="card theme" id="themeCard"></article>
        <article class="card closecard" id="closeCard"></article>
      </div>
    </div>`;
  renderClose();
  if (first) renderAsk();
  bindKnown();
  const dial = SHADOW_ROOT.querySelector<SVGSVGElement>('#dialbox .dial')!;
  if (reveal && !RM) {
    dial.classList.add('reveal');
    update(false, true);
    later(() => update(true), 750);
  } else update(false);
}

// a daily hook into the other tab: the day of each saved close person
function renderClose() {
  const el = $('closeCard'); if (!el) return;
  const people = (deps.people || []).filter(p => p && /^\d{4}-\d{2}-\d{2}$/.test(p.birth));
  const m = CD.closeToday({ people: people.map(p => ({ name: p.name || dmy(p.birth), n: EN.dayNumber(p.birth, TODAY) })), mine: view().week[0].n });
  const go = linkHTML(m.link, 'go');
  if (m.empty) { el.innerHTML = `<p class="kick">${esc(m.kick)}</p><h3>${esc(m.empty.title)}</h3><p class="lede">${esc(m.empty.lede)}</p>${go}`; return; }
  el.innerHTML = `<p class="kick">${esc(m.kick)}</p><div class="cl-row">${m.chips.map(c => `<span class="cl-chip${c.same ? ' same' : ''}">${esc(c.name)} · <b>${c.n}</b>${c.same ? ' ✧' : ''}</span>`).join('')}</div>${m.same ? `<p class="lede">${esc(m.same)}</p>` : ''}${go}`;
}

function renderAsk() {
  const el = $('ask'); if (!el) return;
  if (S.asked) { el.remove(); return; }
  if (!S.kept) { el.remove(); return; }
  el.innerHTML = `<p><span class="ok">${UI.date.remembered}</span> · <button class="linkbtn" type="button" data-forget>${UI.date.forgetShort}</button></p>`;
}


function placeYearMark(date: Date, anim: boolean) {
  const g = $('ymark'); if (!g) return;
  const to = yAng(yearFrac(date)) + 90;
  const from = S.ymark == null ? to : S.ymark;
  tween('y', anim ? 500 : 0, t => { const v = from + (to - from) * t; S.ymark = v; g.setAttribute('transform', `rotate(${f1(v)} 200 200)`); });
}

function update(anim: boolean, silentHand = false) {
  const i = S.sel, d = view().week[i], ctx = ctxAt(i), theme = EN.themeOfDay(dayDate(d));
  const lit = d.where, fk = focusOf(lit);
  const handKey = fk && lit.includes(fk) ? fk : (lit[0] || null);
  const tmr = i < 6 ? view().week[i + 1].where : [];
  const dial = SHADOW_ROOT.querySelector<SVGSVGElement>('#dialbox .dial')!;

  dial.querySelectorAll<SVGGElement>('.pt').forEach(g => {
    const k = g.dataset.k ?? '';
    g.classList.toggle('lit', lit.includes(k));
    g.classList.toggle('tm', tmr.includes(k) && !lit.includes(k));
    g.classList.toggle('focus', k === fk && !lit.includes(k));
  });
  dial.querySelectorAll<SVGPathElement>('.wk .seg').forEach(p => { p.classList.toggle('sel', Number(p.dataset.i) === i); p.classList.toggle('tmr', Number(p.dataset.i) === i + 1); });
  dial.querySelectorAll<SVGTextElement>('.wk .wn, .wk .wd').forEach(t => t.classList.toggle('sel', (t.parentNode as Element).id === `wl${i}`));

  const dd = dayDate(d);
  const sameMonth = dd.getMonth() === TODAY.getMonth();
  dial.querySelectorAll('.mo .tick').forEach(t => t.classList.remove('sel'));
  if (sameMonth && i > 0) { const t = $(`mt${dd.getDate()}`); if (t) t.classList.add('sel'); }
  const mchip = $('mchip'), ychip = $('ychip');
  mchip.classList.toggle('hot', sameMonth && d.n === ctx.month.n);
  ychip.classList.toggle('hot', d.n === ctx.year.n);
  mchip.classList.toggle('warm', !lit.length && !mchip.classList.contains('hot'));
  ychip.classList.toggle('warm', !lit.length && !ychip.classList.contains('hot'));
  placeYearMark(dd, anim);

  const wk = $<SVGGElement>('wk'), labels = [...wk.querySelectorAll<SVGGElement>('.wl')];
  const rTo = -i * W, rFrom = S.rot;
  tween('wk', anim ? 560 : 0, t => {
    const v = rFrom + (rTo - rFrom) * t; S.rot = v;
    wk.setAttribute('transform', `rotate(${f1(v)} 200 200)`);
    labels.forEach(l => l.setAttribute('transform', `rotate(${f1(-v)} ${l.dataset.x} ${l.dataset.y})`));
  });

  const hand = $('hand'), hp = $('handp');
  if (!silentHand && handKey && handKey !== 'E') {
    const p = layout(RO).find(q => q.k === handKey)!;
    const aTo = shortest(S.hand.a, p.a), aFrom = S.hand.a, LFrom = S.hand.L, LTo = p.r - ptSize(p.sz, true) - 1.5;
    hand.classList.remove('off');
    tween('hand', anim ? 700 : 0, t => {
      const a = aFrom + (aTo - aFrom) * t, L = LFrom + (LTo - LFrom) * t;
      S.hand = { a, L };
      hp.setAttribute('d', handPath(L));
      hand.setAttribute('transform', `rotate(${f1(a)} 200 200)`);
    });
  } else {
    hand.classList.add('off');
  }

  const gh = $('ghand');
  const tk = EVENING && i === 0 ? view().week[1].where.filter(k => k !== 'E')[0] : null;
  if (tk) { const q = layout(RO).find(x => x.k === tk)!; const [ex, ey] = P(q.a, q.r - ptSize(q.sz, false) - 7); const [sx2, sy2] = P(q.a, ptSize('ctr', false) + 3); gh.setAttribute('d', `M${f1(sx2)} ${f1(sy2)}L${f1(ex)} ${f1(ey)}`); }
  else gh.setAttribute('d', '');
  $<HTMLButtonElement>('prev').disabled = i === 0;
  $<HTMLButtonElement>('next').disabled = i === 6;
  $('pgmid').innerHTML = `<small>${esc(CD.relative(i))}</small><span>${longDate(dd)}</span>`;
  $('rail').innerHTML = view().week.map((w, j) => { const wd = dayDate(w); return `<button type="button" class="rd${j === i ? ' on' : ''}${j === 0 ? ' today' : ''}" data-day="${j}" aria-pressed="${j === i}" aria-label="${longDate(wd)} · ${nt(w.n)}"><small>${j === 0 ? UI.rel.railToday : PH.weekdayShort(wd.getDay())}</small><b>${w.n}</b>${w.where.length ? '<i></i>' : ''}</button>`; }).join('');
  $('cap').innerHTML = captionHTML(i, d, fk);
  const capEl = $('cap');
  capEl.classList.toggle('open', S.dayOpen);
  capEl.classList.toggle('fold', !!capEl.querySelector('[data-toggle="day"]'));

  const tw = $('tmrw');
  if (EVENING && i === 0) {
    const m = CD.tomorrow({ birth: me(), points: S.pts, date: dayDate(view().week[0]) });
    tw.innerHTML = `<button class="tmrw" type="button" data-next><b>${esc(m.title)}</b><span>${esc(m.light)}</span><span class="go">${esc(m.go)}</span></button>`;
  } else tw.innerHTML = '';

  $('pointCard').innerHTML = pointCardHTML(i, d, lit, fk);
  const mc = $('monthCard'), yc = $('yearCard');
  mc.innerHTML = monthCardHTML(d, ctx); mc.classList.toggle('open', S.open.month);
  yc.innerHTML = yearCardHTML(d, ctx); yc.classList.toggle('open', S.open.year);
  $('themeCard').innerHTML = themeCardHTML(i, d, theme);
}

on(SHADOW_ROOT, 'click', e => {
  const j = hit(e, '[data-jump]'); if (!j) return;
  const el = $(j.dataset.jump ?? ''); if (!el) return;
  e.preventDefault(); el.scrollIntoView({ behavior: RM ? 'auto' : 'smooth', block: 'start' });
});
on(SHADOW_ROOT, 'click', e => {
  const b = hit(e, '#rail [data-day]'); if (!b) return;
  const n = Number(b.dataset.day); if (n === S.sel) return;
  S.sel = n; S.focus = null; S.manual = false; update(true);
  const nb = SHADOW_ROOT.querySelector<HTMLButtonElement>(`#rail [data-day="${n}"]`); if (nb) nb.focus({ preventScroll: true });
});
function go(delta: number) {
  const n = Math.max(0, Math.min(6, S.sel + delta));
  if (n === S.sel) return;
  S.sel = n; S.focus = null; S.manual = false;
  update(true);
}
function focusPoint(k: string, scroll: boolean) {
  const lit = view().week[S.sel].where;
  S.focus = k; S.manual = !lit.includes(k);
  update(true);
  const card = $('pointCard');
  card.classList.remove('flash'); void card.offsetWidth; card.classList.add('flash');
  if (scroll) {
    const r = card.getBoundingClientRect();
    if (r.top > innerHeight - 140 || r.top < 60) card.scrollIntoView({ behavior: RM ? 'auto' : 'smooth', block: 'start' });
  }
}
function openRing(which: Ring) {
  S.open[which] = true;
  const el = $(which === 'year' ? 'yearCard' : 'monthCard');
  el.classList.add('open');
  el.querySelector('.rc-head')?.setAttribute('aria-expanded', 'true');
  el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
  el.scrollIntoView({ behavior: RM ? 'auto' : 'smooth', block: 'start' });
}

function bindKnown() {
  const dial = SHADOW_ROOT.querySelector<SVGSVGElement>('#dialbox .dial')!;
  $('prev').addEventListener('click', () => go(-1));
  $('next').addEventListener('click', () => go(1));
  dial.addEventListener('click', e => {
    if (S.swiped) { S.swiped = false; return; }
    const pt = hit<SVGGElement>(e, '.pt'); if (pt) { focusPoint(pt.dataset.k ?? '', true); return; }
    const seg = hit<SVGPathElement>(e, '.seg'); if (seg) { S.sel = Number(seg.dataset.i); S.focus = null; S.manual = false; update(true); return; }
    const ring = hit<SVGCircleElement>(e, '.ringhit'); if (ring) openRing(ring.dataset.ring === 'year' ? 'year' : 'month');
  });
  $('themeCard').addEventListener('click', e => {
    const f = hit(e, '[data-focus]'); if (!f) return;
    e.preventDefault(); focusPoint(f.dataset.focus ?? '', true);
  });
  dial.addEventListener('keydown', e => {
    const pt = hit<SVGGElement>(e, '.pt');
    if (pt && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); focusPoint(pt.dataset.k ?? '', true); }
    if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
  });
  let sx: number | null = null, sy: number | null = null;
  dial.addEventListener('pointerdown', e => { sx = e.clientX; sy = e.clientY; });
  dial.addEventListener('pointerup', e => {
    if (sx == null) return;
    const dx = e.clientX - sx, dy = e.clientY - (sy ?? e.clientY); sx = null;
    if (Math.abs(dx) > 48 && Math.abs(dy) < 36) { S.swiped = true; go(dx < 0 ? 1 : -1); }
  });
}

function bindApp() {
  app.addEventListener('click', e => {
    const t = e.target; if (!(t instanceof Element)) return;
    const mine = t.closest<HTMLElement>('[data-mine]');
    if (mine?.dataset.mine) { enter(mine.dataset.mine, false); return; }
    if (S.mode === 'new') return;
    const tab = t.closest<HTMLElement>('.ptab'); if (tab) { focusPoint(tab.dataset.k ?? '', false); return; }
    if (t.closest('[data-back]')) { S.focus = null; S.manual = false; update(true); return; }
    if (t.closest('[data-go="point"]')) { $('pointCard').scrollIntoView({ behavior: RM ? 'auto' : 'smooth', block: 'start' }); return; }
    if (t.closest('[data-next]')) { go(1); return; }
    if (t.closest('[data-toggle="day"]') || (t.closest('.cap.fold') && !t.closest('a,button,.cap-body'))) {
      S.dayOpen = !S.dayOpen; $('cap').classList.toggle('open', S.dayOpen);
      $('cap').querySelector('[data-toggle="day"]')?.setAttribute('aria-expanded', String(S.dayOpen)); return;
    }
    const tg = t.closest<HTMLElement>('[data-toggle]');
    if (tg) { const w: Ring = tg.dataset.toggle === 'year' ? 'year' : 'month'; S.open[w] = !S.open[w]; tg.closest('.ringcard')?.classList.toggle('open', S.open[w]); tg.setAttribute('aria-expanded', String(S.open[w])); return; }
    if (t.closest('[data-forget]')) { deps.forget(); return; }
    if (t.closest('[data-change]')) { S.changing = true; const box = $('changebox'); box.innerHTML = formHTML(me(), true); bindForm(true); box.scrollIntoView({ block: 'nearest' }); return; }
  });
}

function render(reveal: boolean) {
  if (S.mode === 'new') renderNew(); else renderKnown(reveal);
  if (local.v4render) local.v4render(S.mode === 'new' ? null : S.birth);
}

every(() => { const n = new Date(); if (keyOf(n) !== keyOf(TODAY)) { $('nightText').textContent = UI.newDayOn(PH.dayMonth(n)); $('nightbar').hidden = false; } }, 30000);

on(MQ, 'change', () => { if (S.mode !== 'new') render(false); });
bindApp();
render(false);
})();


(() => {
// the week, month and year in cells; drawn into #v4cells under the dial
const T = deps.engine;
const DATA = deps.data || null;



const realNow = new Date();
const today = noon(realNow.getFullYear(), realNow.getMonth(), realNow.getDate());
const TODAY = keyOf(today);
const dateLong = (d: Date) => cap(PH.weekday(d.getDay())) + ', ' + PH.dayMonth(d);
const dateShort = (d: Date) => PH.dayMonth(d);
const relDay = (d: Date) => { const k = Math.round((d.getTime() - today.getTime()) / 864e5); return k === 0 ? 'today' : k === 1 ? 'tomorrow' : k === -1 ? 'yesterday' : ''; };

let birth: string | null = null;
let weekOff = 0, weekSel: string | null = null, monthOff = 0, monthSel: string | null = null, yearShown = today.getFullYear();
let monthOpen = false, yOpen = false;
let R: TodayView | null = null, PTS: Record<string, number> = {};
const ecache = new Map<string, number>();
// the cells are drawn only with a date: these read it without a null check at every use
function owner(): string { if (!birth) throw new Error('cells: no date'); return birth; }
function view(): TodayView { if (!R) throw new Error('cells: no date'); return R; }

const savedBirth = dateOf(deps.birth);
if (savedBirth && savedBirth <= today) birth = keyOf(savedBirth);

const title = (n: number) => CD.title(n);
const short = (n: number) => DATA ? DATA.arcana[n].short : null;
const FAIL = `<span class="err-text">${UI.loadFail} <button class="tbtn" data-act="reload">${UI.reload}</button></span>`;
const txt = (s: string | null | undefined) => s ? esc(s) : FAIL;
const card = (n: number, w: number, extra = '') => `<img class="cardimg ${extra}" src="/img/arcana/gen-${String(n).padStart(2, '0')}.webp" alt="${esc(UI.cardAlt(n, title(n)))}" width="${w}" loading="lazy">`;

function energy(d: Date): number { const k = keyOf(d); let n = ecache.get(k); if (n === undefined) { n = T.dayNumber(owner(), d); ecache.set(k, n); } return n; }
const whereOf = (n: number) => cellLit(PTS, n);

type Rgb = [number, number, number];
const STOPS: Array<[number, Rgb]> = [[0, [214, 238, 234]], [.25, [134, 205, 197]], [.5, [35, 161, 151]], [.72, [15, 116, 114]], [.88, [24, 80, 95]], [1, [22, 40, 60]]];
const tOf = (n: number) => Math.max(0, Math.min(1, (n - 3) / 11));
function rgbOf(n: number): number[] { const t = tOf(n); for (let i = 1; i < STOPS.length; i++) { if (t <= STOPS[i][0]) { const [t0, c0] = STOPS[i - 1], [t1, c1] = STOPS[i]; const k = (t - t0) / (t1 - t0); return c0.map((v, j) => Math.round(v + (c1[j] - v) * k)); } } return STOPS[STOPS.length - 1][1]; }
const BASE: Rgb = [243, 247, 247];
function col(n: number, a = 1) { return 'rgb(' + rgbOf(n).map((v, j) => Math.round(v * a + BASE[j] * (1 - a))).join(',') + ')'; }
function fgc(n: number, a = 1) { return a < .6 || tOf(n) < .42 ? '#16283c' : '#ffffff'; }
const tileStyle = (n: number, a = 1) => `--c:${col(n, a)};--f:${fgc(n, a)}`;
// days to come are pale: they have not happened yet
function cellAlpha(d: Date) { return keyOf(d) > TODAY ? .2 : 1; }

function fabric(year: number) {
  const curP = year === today.getFullYear() ? view().year.current : -1;
  let h = `<div class="fab clickable" role="img" aria-label="${esc(UI.yearCellsAria(year))}">`;
  let idx = 0;
  for (let p = 0; p < 3; p++) {
    h += `<div class="band${p === curP ? ' cur' : ''}">`;
    for (let m = p * 4; m < p * 4 + 4; m++) {
      h += `<div class="frow"><span class="fm">${PH.monthShort(m)}</span>`;
      const dim = new Date(year, m + 1, 0).getDate();
      for (let d = 1; d <= 31; d++) {
        if (d > dim) { h += '<i class="fc x"></i>'; continue; }
        const dt = new Date(year, m, d), k = keyOf(dt); idx++;
        const st = k === TODAY ? 'today' : k < TODAY ? 'past' : 'future';
        const n = energy(dt), a = cellAlpha(dt);
        h += `<i class="fc ${st}" style="${tileStyle(n, a)};--dl:${Math.round(idx * 2.6)}ms" data-act="fab-day" data-d="${k}" title="${dateShort(dt)} · ${n} · ${esc(title(n))}"></i>`;
      }
      h += '</div>';
    }
    h += '</div>';
  }
  return h + '</div>';
}

function legend() {
  return `<div class="legend"><span class="sc"><span class="lt">${UI.scale.lighter} </span><span class="bar" style="background:linear-gradient(90deg,${col(3)},${col(6)},${col(9)},${col(12)},${col(14)})"></span><span class="lt"> ${UI.scale.darker}</span> ${UI.scale.energy}</span></div>`;
}

function setBirth(v: string) {
  birth = v; ecache.clear();
  PTS = T.points(birth);
  R = T.today(birth, today);
}

function dayDetail(d: Date | null) {
  if (!d) return '';
  const n = energy(d), m = CD.cellDay({ date: d, today, n, lit: whereOf(n), theme: T.themeOfDay(d) });
  return `<div class="dd"><div class="dd-tile" style="${tileStyle(n)}">${n}</div><div>
    <p class="dd-h">${esc(m.date)}</p>
    ${card(n, 52, 'dd-img')}<h3>${n} · ${esc(m.name)} ${linkHTML(m.link, 'lnk dd-a')}</h3>
    <p>${m.short ? esc(m.short) : FAIL}</p>
    <div class="meta"><span>${esc(m.where ? m.where.text : m.none)}</span><span>${esc(m.forAll)}</span></div>
  </div></div>`;
}

function renderWeek() {
  const start = addDays(today, weekOff * 7), end = addDays(start, 6);
  if (!weekSel) weekSel = keyOf(addDays(today, 1));
  if (weekSel < keyOf(start) || weekSel > keyOf(end)) weekSel = keyOf(start);
  let tiles = '', tags = '';
  for (let i = 0; i < 7; i++) {
    const d = addDays(start, i), k = keyOf(d), n = energy(d), w = whereOf(n), rel = relDay(d);
    tiles += `<button class="wt${k === weekSel ? ' sel' : ''}" style="${tileStyle(n)}" data-act="wk-sel" data-d="${k}" aria-label="${dateLong(d)} · ${n} · ${esc(title(n))}"><span class="wd">${PH.weekdayShort(d.getDay())}</span><img class="wimg" src="/img/arcana/gen-${String(n).padStart(2, '0')}.webp" alt="" loading="lazy"><span class="wn">${n}</span><span class="wtt">${esc(title(n))}</span><span class="wdt">${d.getDate()}<span class="wmo"> ${PH.monthShort(d.getMonth())}</span></span><span class="wpt">${w.length ? esc(CD.label(w[0])) : UI.notInMatrix}</span></button>`;
    tags += `<span>${rel === 'today' || rel === 'tomorrow' ? `<i class="tl">${UI.rel[rel]}</i><i class="ts">${rel === 'today' ? UI.rel.todayShort : UI.rel.tomorrowShort}</i>` : ''}</span>`;
  }
  const head = CD.weekHead(weekOff);
  $('week').innerHTML = `<div class="sec-h"><div><span class="k">${esc(CD.ui.weekCells)}</span><h2 class="h2">${head}</h2></div></div>
    <div class="pager"><button class="pbtn" data-act="wk-prev">${esc(CD.ui.back)}</button><span>${PH.range(start, end)}</span><button class="pbtn" data-act="wk-next">${esc(CD.ui.next)}</button></div>
    <div class="wk">${tiles}</div><div class="wtag">${tags}</div>
    ${dayDetail(dateOf(weekSel))}`;
}

function renderMonth() {
  const base = new Date(today.getFullYear(), today.getMonth() + monthOff, 1);
  const y = base.getFullYear(), m = base.getMonth();
  const mn = T.today(owner(), new Date(y, m, 15)).month.n;
  const isCur = monthOff === 0;
  const lead = (base.getDay() + 6) % 7, dim = new Date(y, m + 1, 0).getDate();
  let cal = [1, 2, 3, 4, 5, 6, 0].map(w => `<span class="cw">${PH.weekdayShort(w)}</span>`).join('');
  for (let i = 0; i < lead; i++) cal += '<span class="cc x"></span>';
  for (let d = 1; d <= dim; d++) {
    const dt = new Date(y, m, d), k = keyOf(dt), n = energy(dt), a = cellAlpha(dt);
    cal += `<button class="cc${k === TODAY ? ' today' : ''}${k === monthSel ? ' sel' : ''}" style="${tileStyle(n, a)}" data-act="m-sel" data-d="${k}" aria-label="${dateShort(dt)} · ${n} · ${esc(title(n))}"><span class="cd">${d}</span><span class="cn">${n}</span></button>`;
  }
  let strip = '';
  for (let d = 1; d <= dim; d++) { const dt = new Date(y, m, d), k = keyOf(dt); strip += `<i class="${k === TODAY ? 'today' : ''}" style="${tileStyle(energy(dt), cellAlpha(dt))}"></i>`; }
  const mh = CD.monthCells({ date: base, n: mn });
  const desc = DATA ? `<p class="mt">${esc(mh.desc)}</p>` : `<p class="mt">${FAIL}</p>`;
  $('month').innerHTML = `<div class="mhead">${card(mn, 46)}<div><span class="k">${esc(mh.kick)}</span><h2>${esc(mh.title)}</h2>${desc}${linkHTML(mh.link, 'lnk')}</div></div>
    <div class="pager${monthOpen ? '' : ' closed'}"><button class="pbtn" data-act="m-prev">${esc(CD.ui.back)}</button><span>${cap(PH.month(m))} ${y}</span><button class="pbtn" data-act="m-next">${esc(CD.ui.next)}</button></div>
    <div class="mstrip" aria-hidden="true" style="grid-template-columns:repeat(${dim},minmax(0,1fr))">${strip}</div>
    <div class="cal${monthOpen ? ' open' : ''}">${cal}</div>
    <button class="ymore mtog" data-act="m-open" aria-expanded="${monthOpen}">${monthOpen ? UI.calendar.fold : UI.calendar.open}</button>
    ${monthSel ? dayDetail(dateOf(monthSel)) : ''}`;
}

function renderYear() {
  const cy = today.getFullYear(), Y = yearShown;
  const yr = T.today(owner(), new Date(Y, Y === cy ? today.getMonth() : 0, 15)).year;
  const tabs = today.getMonth() === 11 ? `<div class="ytabs"><button class="${Y === cy ? 'on' : ''}" data-act="y-set" data-y="${cy}">${cy}</button><button class="${Y === cy + 1 ? 'on' : ''}" data-act="y-set" data-y="${cy + 1}">${cy + 1}</button></div>` : '';
  const yt = DATA && DATA.years[yr.n];
  const cur = Y === cy ? yr.current : -1;
  const yh = CD.yearCells({ year: Y, n: yr.n, periods: yr.periods, current: cur >= 0 ? cur : null });
  const pers = yr.periods.map((pn, p) => `<div class="per${p === cur ? ' cur' : ''}">${card(pn, 46)}<div><p class="pk">${PH.month(p * 4)} – ${PH.month(p * 4 + 3)}${p === cur ? `<span class="now">${UI.now}</span>` : ''}</p><h3>${pn} · ${esc(title(pn))}</h3><p>${txt(short(pn))}</p><a href="/encyclopedia/year/${pn}">${UI.forYear(pn)}</a></div></div>`).join('');
  const ind = CD.individual(today);
  $('year').innerHTML = `<div class="yhead">${card(yr.n, 46, 'yh-img')}<div class="yh-t"><span class="k">${esc(yh.kick)}</span><h2>${esc(yh.title)}</h2><p class="ysub">${esc(yh.sub)}</p></div>${tabs}</div>
    <div class="yfab">${fabric(Y)}</div>
    ${legend()}
    <div class="indline"><p>✦ ${esc(ind.text)}</p>${linkHTML(ind.link)}<small>${esc(ind.note)}</small></div>
    <button class="ymore" data-act="y-more" aria-expanded="${yOpen}">${yOpen ? UI.yearMore.fold : UI.yearMore.open}</button>
    ${yOpen ? `<div class="yopen"><p class="ytext">${txt(yt && yt.short)}</p><a class="lnk" href="/encyclopedia/year/${yr.n}">${UI.aboutYear}</a>
      <div class="periods">${pers}</div></div>` : ''}`;
}

$('v4cells').addEventListener('click', e => {
  const a = hit(e, '[data-act]');
  if (!a) return;
  const day = a.dataset.d ?? null;
  const acts: Record<string, () => void> = {
      reload: () => location.reload(),
      'wk-prev': () => { weekOff--; renderWeek(); },
      'wk-next': () => { weekOff++; renderWeek(); },
      'wk-sel': () => { weekSel = day; renderWeek(); },
      'm-prev': () => { monthOff--; monthSel = null; renderMonth(); },
      'm-next': () => { monthOff++; monthSel = null; renderMonth(); },
      'm-sel': () => { monthSel = monthSel === day ? null : day; renderMonth(); },
      'fab-day': () => { const d = dateOf(day); if (!d) return; monthOpen = true; monthOff = (d.getFullYear() - today.getFullYear()) * 12 + d.getMonth() - today.getMonth(); monthSel = day; renderMonth(); $('month').scrollIntoView({ behavior: 'smooth', block: 'start' }); },
      'y-set': () => { yearShown = Number(a.dataset.y); renderYear(); },
      'y-more': () => { yOpen = !yOpen; renderYear(); },
      'm-open': () => { monthOpen = !monthOpen; renderMonth(); }
  };
  const act = acts[a.dataset.act ?? ''];
  if (act) { e.preventDefault(); act(); }
});

local.v4render = (b: string | null) => {
  const box = $('v4cells');
  if (!b) { box.hidden = true; return; }
  box.hidden = false;
  if (b !== birth || !R) setBirth(b);
  renderWeek(); renderMonth(); renderYear();
};
local.v4render(birth);
})();



  return stop;
}
