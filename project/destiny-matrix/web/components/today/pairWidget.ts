import { applyChange, BIRTHDAY_SOON, canAddHand, demoPeople, coupleOpen, groupArcs, initialOf, joinPeople, newPersonId, nextBirthday, pairIds as pickedPair, pickInto, sameDayGroups, shownPeople, steadyPairs } from "@/lib/today/close";
import { addDays, checkBirth, dayNumber, dmy, isEvening, keyOf, noon, PAIR_ORDER, parseBirth, type BirthCheck, type TodayView } from "@/lib/today/model";
import { cap, escHtml as esc } from "@/lib/today/text";
import { LINK } from "@/lib/richText";
const plainLinks = (t: string) => t.replace(LINK, "$1");
import { todayCards } from "@/lib/today/cards";
import { pairCards } from "@/lib/today/pairCards";
import { todayPhrases } from "@/lib/today/phrases";
import { todayUi } from "@/lib/today/ui";
import { SPHERES } from "@/lib/pair/spheres";
import type { SummedKey } from "@/lib/pair/engine";
import { byId, hit, lifecycle, linkHTML } from "./dom";
import type { TodayDeps } from "./types";
import type { PairData } from "@/lib/today/data";
import type { Person, PeopleChange } from "@/lib/today/close";

export function mountPair(deps: TodayDeps): () => void {
  const SHADOW_ROOT = deps.shadow;
  const { on, every, later, stop } = lifecycle();
  const $ = <T extends Element = HTMLElement>(id: string) => byId<T>(SHADOW_ROOT, id);

type Who = Person & { me?: boolean };
type FormValue = { d?: string; m?: string | number; y?: string; name?: string };
type FormError = { field: 'd' | 'm' | 'y'; msg: string };
type Panel = { type: 'add' | 'edit' | 'date'; id?: string | null; value?: FormValue; err?: FormError };
type Cell = { pid: string; i: number | null };
type Couple = ReturnType<TodayDeps['engine']['pair']>;
type Sphere = PairData['spheres'][number];
type OctMode = 'seal' | 'mini' | 'full';
// the couple chart's own points: the summed points without the side ones
type ChartKey = Exclude<SummedKey, 'sky' | 'ground' | 'male' | 'female'>;
type RenderOptions = { keepScroll?: boolean; focus?: string; scrollTo?: string };

(function () {
  const E = deps.engine;
  let PH = todayPhrases(deps.lang);
  let CD = todayCards(deps.lang, deps.data || null);
  let PC = pairCards(deps.lang, deps.data || null);
  let UI = todayUi(deps.lang);
  function li(x: string) { return '<li>' + esc(x) + '</li>'; }
  let D = deps.data || null;
  let Q = new URLSearchParams(location.search);
  const app = $('app');

  let DEMO_PEOPLE = demoPeople(UI.demo.names);

  function dayMonth(d: Date) { return PH.dayMonth(d); }
  function ARR() { return '<span class="ar" aria-hidden="true">→</span>'; }

  // --- хранилище ----------------------------------------------------------------
  function probe(kind: 'localStorage' | 'sessionStorage') { try { const s = window[kind], k = '__today_probe'; s.setItem(k, '1'); s.removeItem(k); return true; } catch (e) { return false; } }
  let LS_OK = probe('localStorage');

  // --- сегодня, режимы ---------------------------------------------------------
  let realNow = new Date();
  let TODAY = noon(realNow.getFullYear(), realNow.getMonth(), realNow.getDate());
  let HOUR = realNow.getHours();
  let EVENING = isEvening(realNow);
  let DEMO = Q.get('demo') === '1';
  let PAID = deps.paid;
  let renderedIso = keyOf(new Date());

  function validIsoBirth(s: string | null | undefined) { let p = parseBirth(s); return !!p && new Date(p.y, p.m - 1, p.d) <= TODAY; }

  let birth: string | null = null, birthSource: 'local' | 'session' | 'demo' | null = null, paramError: FormError | null = null, prefill: FormValue | null = null;
  if (!birth && !paramError) {
    let l = deps.birth;
    if (validIsoBirth(l)) { birth = l; birthSource = 'local'; }
  }
  if (!birth && DEMO && !paramError) { birth = '1993-03-31'; birthSource = 'demo'; }

  let saved: Person[] = (deps.people || []).filter(function (p) { return p && p.id && validIsoBirth(p.birth); });

  const state: { sel: string; wk: number; cell: Cell | null; panel: Panel | null; justEntered: boolean; pair: string[]; first: boolean; sph: number; whole: string | null } = {
    sel: 'me', wk: 0, cell: null, panel: null, justEntered: false,
    pair: [], first: true, sph: 0, whole: null
  };
  const kept = deps.restore as { date?: string; sel?: unknown; pair?: unknown } | null;
  if (kept && kept.date === keyOf(TODAY)) {
    if (typeof kept.sel === 'string') state.sel = kept.sel;
    if (Array.isArray(kept.pair)) state.pair = kept.pair.filter(function (id): id is string { return typeof id === 'string'; });
  }
  deps.keepPick(function () { return { date: keyOf(TODAY), sel: state.sel, pair: state.pair }; });

  function people(): Who[] { return (DEMO ? DEMO_PEOPLE.filter(function (p) { return validIsoBirth(p.birth); }) : []).concat(saved); }
  function meObj(): Who { return { id: 'me', name: PC.me, birth: birth ?? '', me: true, demo: birthSource === 'demo' }; }
  function everyone(): Who[] { return birth ? [meObj()].concat(people()) : []; }
  function personById(id: string | null) { let all = everyone(); for (let i = 0; i < all.length; i++) if (all[i].id === id) return all[i]; return null; }
  // the free sphere opens with its first paragraph; «Read in full» shows the rest, as in the app
  function unitText(paras: string[] | null, whole: boolean) {
    return (paras || []).slice(0, whole ? undefined : 1).map(function (t) {
      return '<p class="tx">' + esc(plainLinks(t)).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>') + '</p>';
    }).join('');
  }
  function initial(p: Who) { return p.me ? PC.me : initialOf(p.name || ''); }
  // shown at once; the account answers with its newest list
  function changePeople(change: PeopleChange) {
    saved = joinPeople(saved.filter(function (p) { return p.saved; }), applyChange(saved, change, deps.lang));
    deps.changePeople(change).then(function (list) {
      let next = shownPeople(list.filter(function (p) { return p && p.id && validIsoBirth(p.birth); }), deps.lang);
      const key = function (l: Person[]) { return JSON.stringify(l.map(function (p) { return [p.id, p.name, p.birth]; })); };
      if (key(next) !== key(saved)) { saved = next; render(); }
    });
  }

  let cache: Record<string, TodayView> = {};
  function calc(b: string, date: Date = TODAY): TodayView {
    const k = b + '|' + keyOf(date);
    if (!cache[k]) cache[k] = E.today(b, date);
    return cache[k];
  }

  // --- тексты ---------------------------------------------------------------
  function title(n: number) { return CD.title(n); }
  function label(k: string) { return CD.label(k); }
  function nt(n: number) { return n + ' · ' + title(n); }
  function img(n: number, cls?: string) { return '<img class="arc' + (cls ? ' ' + cls : '') + '" src="/img/arcana/gen-' + String(n).padStart(2, '0') + '.webp" alt="' + esc(title(n)) + '" loading="lazy" decoding="async">'; }
  function noText() { return '<div class="warnline">' + esc(UI.loadFail) + ' ' + esc(UI.reloadPage) + ' <button class="btn sm ghost" type="button" data-act="reload">' + esc(UI.reload) + '</button></div>'; }

  function sortWhere(where: string[]) { return PAIR_ORDER.filter(function (k) { return where.indexOf(k) >= 0; }); }

  // --- проверка даты --------------------------------------------------------
  function check(d: string, m: string | number, y: string): BirthCheck {
    return checkBirth({ d, m: String(m), y }, TODAY, deps.lang);
  }

  // --- схема матрицы (геометрия — web/lib/matrixMap.ts) -----------------------
  let RO = 248, RI = 142, RM = 195, RH = 71;
  const GEO: Record<string, [number, number]> = { A: [180, RO], B: [-90, RO], C: [0, RO], D: [90, RO], F: [225, RO], G: [-45, RO], H: [45, RO], I: [135, RO], J: [180, RI], K: [-90, RI], L: [0, RI], M: [90, RI], N: [90, RM], O: [180, RM], P: [-90, RM], Q: [0, RM], S: [180, RH], T: [-90, RH], R: [45, RI], R1: [67.5, RI], R2: [22.5, RI], E: [0, 0] };
  const SIZE: Record<string, string> = { A: 'big', B: 'big', C: 'big', D: 'big', F: 'mid', G: 'mid', H: 'mid', I: 'mid', J: 'in', K: 'in', L: 'in', M: 'in', E: 'c-c' };
  let DRAW = ['N', 'O', 'P', 'Q', 'S', 'T', 'R', 'R1', 'R2', 'J', 'K', 'L', 'M', 'F', 'G', 'H', 'I', 'A', 'B', 'C', 'D', 'E'];
  function xy(a: number, r: number): [number, number] { let t = a * Math.PI / 180; return [310 + r * Math.cos(t), 310 + r * Math.sin(t)]; }
  function f1(n: number) { return n.toFixed(1); }
  function frame() {
    let outer = [180, 225, -90, -45, 0, 45, 90, 135];
    function poly(as: number[], r: number) { return as.map(function (a) { return xy(a, r).map(f1).join(','); }).join(' '); }
    let axes = [180, 225, -90, -45].map(function (a) { let p = xy(a, RO), q = xy(a + 180, RO); return '<line class="o-axis" x1="' + f1(p[0]) + '" y1="' + f1(p[1]) + '" x2="' + f1(q[0]) + '" y2="' + f1(q[1]) + '"/>'; }).join('');
    return '<circle class="o-ring" cx="310" cy="310" r="286"/><circle class="o-ring" cx="310" cy="310" r="270"/>' + axes +
      '<polygon class="o-side" points="' + poly(outer, RO) + '"/><polygon class="o-diag" points="' + poly([-90, 0, 90, 180], RI) + '"/><polygon class="o-diag" points="' + poly([-45, 45, 135, 225], RI) + '"/>';
  }
  function oct(points: Record<string, number> | null, lit: string[], mode: OctMode, next?: string[], aria?: string) {
    const pts = points ?? {};
    const on: Record<string, boolean> = {}; (lit || []).forEach(function (k) { on[k] = true; });
    const nx: Record<string, boolean> = {}; (next || []).forEach(function (k) { nx[k] = true; });
    let out = '';
    DRAW.forEach(function (k) {
      let g = GEO[k], p = xy(g[0], g[1]), x = f1(p[0]), y = f1(p[1]), s = SIZE[k] || 'sm', isOn = !!on[k];
      if (mode === 'seal') {
        if (isOn) out += '<circle class="o-glow" cx="' + x + '" cy="' + y + '" r="92"/><circle class="o-lit" cx="' + x + '" cy="' + y + '" r="44"/>';
        return;
      }
      if (mode === 'mini') {
        if (isOn) out += '<circle class="o-glow" cx="' + x + '" cy="' + y + '" r="96"/><circle class="o-lit" cx="' + x + '" cy="' + y + '" r="44"/><text class="o-lit-n" x="' + x + '" y="' + y + '" font-size="46">' + pts[k] + '</text>';
        else out += '<circle class="o-dot o-' + s + '" cx="' + x + '" cy="' + y + '" r="' + ({ big: 15, mid: 12, 'in': 10, sm: 7, 'c-c': 19 } as Record<string, number>)[s] + '"/>';
        return;
      }
      const rr = ({ big: 24, mid: 19, 'in': 15, sm: 13, 'c-c': 31 } as Record<string, number>)[s] * (isOn ? 1.2 : 1);
      const fs = ({ big: 19, mid: 15.5, 'in': 13, sm: 11, 'c-c': 23 } as Record<string, number>)[s] * (isOn ? 1.15 : 1);
      out += '<g class="o-node o-' + s + (isOn ? ' is-lit' : '') + '"><title>' + esc(label(k) + ' · ' + nt(pts[k])) + '</title>' +
        (isOn ? '<circle class="o-glow" cx="' + x + '" cy="' + y + '" r="' + f1(rr + 40) + '"/>' : '') +
        (nx[k] ? '<circle class="o-next" cx="' + x + '" cy="' + y + '" r="' + f1(rr + 8) + '"/>' : '') +
        '<circle class="o-c" cx="' + x + '" cy="' + y + '" r="' + f1(rr) + '"/><text class="o-n" x="' + x + '" y="' + y + '" font-size="' + f1(fs) + '">' + pts[k] + '</text></g>';
    });
    return '<svg class="oct oct-' + mode + (mode === 'full' ? ' oct-full' : '') + '" viewBox="0 0 620 620" ' + (aria ? 'role="img" aria-label="' + esc(aria) + '"' : 'aria-hidden="true" focusable="false"') + '>' + frame() + out + '</svg>';
  }

  // --- факты дня ---------------------------------------------------------------
  function nextBday(p: Who) { return nextBirthday(p.birth, TODAY); }

  // --- значки и формы -----------------------------------------------------------
  let LOCK = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
  let INFO = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/></svg>';
  let HONEST = '<p class="honest">' + INFO + '<span>' + esc(CD.honest) + '</span></p>';

  function monthOptions(sel: string | number | undefined) {
    let o = '<option value="">—</option>';
    for (let i = 1; i <= 12; i++) o += '<option value="' + i + '"' + (String(sel) === String(i) ? ' selected' : '') + '>' + cap(PH.month(i - 1)) + '</option>';
    return o;
  }
  function dateForm(o: { kind: 'me' | 'person'; pid?: string; title?: string; submit: string; remember?: boolean; value?: FormValue | null; err?: FormError | null; note?: string }) {
    const v: FormValue = o.value || {};
    return '<form class="dform" data-form="' + o.kind + '"' + (o.pid ? ' data-pid="' + esc(o.pid) + '"' : '') + ' novalidate>' +
      (o.title ? '<p class="dform-t">' + o.title + '</p>' : '') +
      (o.kind === 'person' ? '<label class="fld"><span>' + esc(UI.form.name) + ' <i>' + esc(UI.form.optional) + '</i></span><input name="name" maxlength="40" autocomplete="off" placeholder="' + esc(UI.form.namePlaceholder) + '" value="' + esc(v.name || '') + '"></label>' : '') +
      '<div class="dfields">' +
      '<label class="fld"><span>' + esc(UI.form.day) + '</span><input name="d" inputmode="numeric" maxlength="2" autocomplete="off" placeholder="' + esc(UI.form.dd) + '" value="' + esc(v.d || '') + '"' + (o.err && o.err.field === 'd' ? ' aria-invalid="true"' : '') + '></label>' +
      '<label class="fld"><span>' + esc(UI.form.month) + '</span><select name="m"' + (o.err && o.err.field === 'm' ? ' aria-invalid="true"' : '') + '>' + monthOptions(v.m) + '</select></label>' +
      '<label class="fld"><span>' + esc(UI.form.year) + '</span><input name="y" inputmode="numeric" maxlength="4" autocomplete="off" placeholder="' + esc(UI.form.yyyy) + '" value="' + esc(v.y || '') + '"' + (o.err && o.err.field === 'y' ? ' aria-invalid="true"' : '') + '></label>' +
      '</div><p class="ferr" role="alert">' + (o.err ? esc(o.err.msg) : '') + '</p>' +
      '<button class="btn wide" type="submit">' + o.submit + '</button>' +
      (o.note ? '<p class="fnote">' + o.note + '</p>' : '') +
      '</form>';
  }
  function birthParts(isoStr: string | null): FormValue { const p = parseBirth(isoStr); return p ? { d: String(p.d), m: p.m, y: String(p.y) } : {}; }

  // --- новый посетитель -------------------------------------------------------
  function enterMe(iso: string) {
    birth = iso; cache = {};
    deps.saveBirth(iso); birthSource = LS_OK ? 'local' : 'session';
    state.justEntered = true; state.panel = null; state.sel = 'me'; state.pair = []; paramError = null; prefill = null;
    window.scrollTo(0, 0); render({ keepScroll: false });
  }
  function mineHTML() {
    const m = CD.mine(deps.accountDates || []);
    return m ? '<div class="mine"><p class="kick">' + esc(m.kick) + '</p><h2 class="ftitle">' + esc(m.title) + '</h2>' +
      m.items.map(function (i) { return '<button class="btn wide" type="button" data-act="mine" data-id="' + esc(i.birth) + '">' + esc(i.label) + '</button>'; }).join('') + '</div>' : '';
  }
  function renderNew() {
    let th = E.themeOfDay(TODAY);
    const T = D && D.themes ? D.themes[th] : null;
    const ghost = '<div class="prow ghost" aria-hidden="true"><span class="thread"></span>' +
      '<span class="person"><span class="seal">' + oct(null, [], 'seal') + '<span class="ini">' + esc(UI.people.me) + '</span><span class="badge">?</span></span><span class="pname">' + esc(UI.people.me) + '</span><span class="psub">' + esc(UI.people.yourDay) + '</span></span>' +
      UI.people.hints.map(function (w) { return '<span class="person slot"><span class="seal">+</span><span class="pname">' + esc(w) + '</span><span class="psub">' + esc(UI.people.plusDate) + '</span></span>'; }).join('') +
      '</div>';
    let formVal = prefill ? { d: prefill.d, m: prefill.m, y: prefill.y } : null;
    let limits = !LS_OK ? '<p class="fnote" style="margin-top:4px">' + esc(UI.date.noStorage) + '</p>' : '';
    return '<section class="hero hero-new"><div class="wrap hgrid">' +
      '<div class="copy fade"><h1><span class="h1-k">' + esc(UI.intro.kick) + '</span>' + esc(UI.intro.title) + '</h1>' +
      '<p class="lede">' + esc(UI.intro.lead) + '</p>' + ghost + '</div>' +
      '<div class="formcard fade d1" id="start">' + mineHTML() + dateForm({ kind: 'me', title: UI.form.titleNew, submit: UI.form.submit, remember: LS_OK, value: formVal, err: paramError, note: UI.form.noSex }) + limits + '</div>' +
      '<div class="themeline fade d2">' + img(th, 's46') + '<p><span class="k">' + esc(CD.start({ n: th }).theme.head) + nt(th) + '</span>' + (T ? esc(PH.quote(T.title)) + ' · ' : '') + '<a class="lnk" href="/encyclopedia/day">' + esc(UI.intro.aboutDay) + ARR() + '</a></p></div>' +
      '<div class="seewrap fade d3"><ul class="see">' +
      UI.intro.see.map(function (s, i) { return '<li><span class="ic">' + (i + 1) + '</span><span><b>' + esc(s[0]) + '</b>' + esc(s[1]) + '</span></li>'; }).join('') +
      '</ul><p class="see-honest">' + esc(UI.intro.honestFree) + '</p><p class="see-honest">' + linkHTML(CD.start({ n: th }).sample, 'lnk') + '</p></div>' +
      '</div></section>';
  }

  // --- знакомый: шапка с людьми ----------------------------------------------
  function personBtn(p: Who, sel: boolean, cross: boolean, idx: number) {
    let r = calc(p.birth), n = r.day.n, bd = p.me ? null : nextBday(p);
    let ps = PH.personSub({ evening: EVENING, tomorrow: r.week[1].n, birthdayIn: bd ? bd.days : null, title: title(n) });
    let sub = ps.text, bdCls = ps.birthday ? ' bd' : '';
    return '<span class="pbox"><button class="person' + (sel ? ' is-sel' : '') + (p.demo ? ' is-demo' : '') + '" type="button" data-act="sel" data-id="' + esc(p.id) + '" data-i="' + idx + '" aria-pressed="' + sel + '" aria-label="' + esc(p.name + ': ' + nt(n)) + '">' +
      '<span class="seal">' + oct(r.points, r.day.where, 'seal') + '<span class="ini" aria-hidden="true">' + esc(initial(p)) + '</span><span class="badge" aria-hidden="true">' + n + '</span></span>' +
      '<span class="pname">' + esc(p.name) + '</span><span class="psub' + bdCls + '">' + esc(sub) + '</span></button>' +
      (cross && !p.me && !p.demo ? '<button class="pdel" type="button" data-act="remove" data-id="' + esc(p.id) + '" aria-label="' + esc(p.saved ? UI.people.hideAria(p.name) : UI.people.removeAria(p.name)) + '">×</button>' : '') + '</span>';
  }

  function heroKnown() {
    let all = everyone(), ppl = people();
    // with one close person the pair is obvious; from three people on, the chosen two are marked
    const two = pairIds(), choosing = all.length >= 3;
    let groups = sameDayGroups(all.map(function (p) { return calc(p.birth).day.n; })), arcs = groupArcs(groups);
    let row = '<div class="prow' + (arcs.length ? ' has-arcs' : '') + '" data-arcs=\'' + JSON.stringify(arcs) + '\'><span class="thread"></span><svg class="arcs" aria-hidden="true"></svg>' +
      all.map(function (p, i) { const inPair = two.indexOf(p.id) >= 0; return personBtn(p, choosing && inPair, inPair, i); }).join('') +
      (canAddHand(saved) ? '<button class="person add' + (state.justEntered && !ppl.length ? ' pulse' : '') + '" type="button" data-act="add-open"><span class="seal" aria-hidden="true">+</span><span class="pname">' + esc(PC.add.label) + '</span><span class="psub">' + esc(PC.add.sub) + '</span></button>' : '') +
      '</div>';
    let coText = '';
    if (groups.length) {
      let line = PH.sameEnergy(groups.map(function (g) {
        return { names: g.map(function (i: number) { return all[i].me ? PH.you : all[i].name; }), label: nt(calc(all[g[0]].birth).day.n) };
      }));
      coText = '<p class="privacy" style="margin-top:6px"><span aria-hidden="true">✧</span><span>' + esc(line) + '</span></p>';
    }
    const src = birthSource === 'demo' ? UI.demo.sampleDate + dmy(birth ?? '') : dmy(birth ?? '');
    let acts = '<p class="date-acts">' + src + ' <span class="sep">·</span> ' +
      (birthSource === 'demo' ? '<button class="textbtn" type="button" data-act="date-change">' + esc(UI.form.enterYours) + '</button>' :
        '<button class="textbtn" type="button" data-act="date-change">' + esc(PC.dateActs.change) + '</button> <span class="sep">·</span> <button class="textbtn" type="button" data-act="date-forget">' + esc(PC.dateActs.forget) + '</button>') + '</p>';
    const bars: string[] = [];
    if (DEMO) bars.push('<div class="bar demo"><span class="sample">' + esc(UI.demo.sample) + '</span><span>' + esc(UI.demo.starred) + '<b>' + esc(UI.demo.madeUp) + '</b>' + esc(UI.demo.invented) + '<button class="textbtn" type="button" data-act="demo-off">' + esc(UI.demo.removeSample) + '</button></span></div>');
    if (state.justEntered && birthSource === 'local') bars.push('<div class="bar">' + LOCK + '<span>' + esc(UI.date.rememberedTomorrow) + '<button class="textbtn" type="button" data-act="date-forget">' + esc(UI.date.forgetShort) + '</button></span></div>');
    if (!LS_OK) bars.push('<div class="bar">' + INFO + '<span>' + esc(UI.date.noStorage) + '</span></div>');
    if (birthSource === 'session' && LS_OK) bars.push('<div class="bar">' + INFO + '<span>' + esc(UI.date.keptTab) + '<button class="textbtn" type="button" data-act="keep-now">' + esc(UI.date.rememberPhone) + '</button></span></div>');

    let panel = '';
    if (state.panel && state.panel.type === 'date') {
      panel = '<div class="panel" id="panel"><div class="panel-h"><h2>' + esc(UI.date.change) + '</h2><button class="textbtn" type="button" data-act="panel-close">' + esc(UI.form.close) + '</button></div>' +
        dateForm({ kind: 'me', submit: UI.form.submit, remember: LS_OK, value: state.panel.value || birthParts(birthSource === 'demo' ? '' : birth), err: state.panel.err }) + '</div>';
    } else if (state.panel && (state.panel.type === 'add' || state.panel.type === 'edit')) {
      const editing = state.panel.type === 'edit' ? personById(state.panel.id ?? null) : null;
      const val: FormValue = state.panel.value || (editing ? Object.assign({ name: editing.name }, birthParts(editing.birth)) : {});
      panel = '<div class="panel" id="panel"><div class="panel-h"><h2>' + esc(editing ? UI.form.editTitle(editing.name) : UI.form.addTitle) + '</h2><button class="textbtn" type="button" data-act="panel-close">' + esc(UI.form.close) + '</button></div>' +
        dateForm({ kind: 'person', pid: editing ? editing.id : '', submit: editing ? UI.form.save : UI.form.add, value: val, err: state.panel.err }) +
        (editing ? '<p class="fnote" style="margin-top:10px"><button class="textbtn" type="button" data-act="remove" data-id="' + esc(editing.id) + '">' + esc(UI.form.removeFromList) + '</button></p>' : '') + '</div>';
    }

    return '<section class="hero hero-known is-dark"><div class="wrap">' +
      '<div class="hero-top"><div class="fade">' + '<p class="date-k' + (EVENING ? '' : ' date-k-day') + '">' + esc(PC.dateKick(EVENING, HOUR)) + '</p>' +
      '<p class="date-h">' + cap(PH.weekday(TODAY.getDay())) + ', ' + dayMonth(TODAY) + '</p>' + acts + '</div>' +
      '<div class="people fade d1">' + row + coText +
      '</div></div>' +
      (bars.length ? '<div class="notes-top">' + bars.join('') + '</div>' : '') + panel +
      '</div></section>';
  }

  // --- день выбранного --------------------------------------------------------
  function dayCard(p: Who) {
    let m = PC.closeDay({ name: p.name, birth: p.birth, date: TODAY, evening: EVENING }), n = m.n, where = m.point.lit;
    let head = '<h2' + (m.title.length > 9 ? ' class="long"' : '') + '><span class="lead">' + esc(m.kick) + '</span>' + esc(m.title) + '<span class="roman">' + esc(m.roman) + '</span></h2>';
    let who = '<div class="dhead"><div class="who"><span class="mini-seal">' + esc(initial(p)) + '</span><div><b>' + esc(m.name) + (p.demo ? '<span class="sample">' + esc(UI.demo.sample) + '</span>' : '') + '</b><small>' + (p.demo ? esc(UI.demo.sampleDate) : '') + esc(m.date) + '</small></div></div>' +
      (p.demo || p.saved ? '' : '<div class="acts"><button class="textbtn" type="button" data-act="edit" data-id="' + esc(p.id) + '">' + esc(m.edit) + '</button><button class="textbtn" type="button" data-act="remove" data-id="' + esc(p.id) + '">' + esc(m.remove) + '</button></div>') + '</div>';
    let tomorrow = m.tomorrow ? '<p class="tomorrow"><span class="k">' + esc(m.tomorrow.kick) + '</span><b>' + esc(m.tomorrow.title) + '</b>' + (m.tomorrow.where ? '<span class="w">' + esc(m.tomorrow.where) + '</span>' : '') + '</p>' : '';
    let co = m.coincidence ? '<p class="co"><span aria-hidden="true">✧</span><span>' + esc(m.coincidence) + '</span></p>' : '';
    let point = where.length
      ? '<div class="point"><div class="phead"><p class="pk">' + esc(m.point.kick) + '</p><p class="pt">' + esc(m.point.head) + '</p></div>' + oct(m.points, where, 'mini') + '<div class="pbody">' + (m.point.more ? '<p class="ph">' + esc(m.point.more) + '</p>' : '') + '</div></div>'
      : '<div class="point none"><div><p class="pk">' + esc(m.point.kick) + '</p><p class="pt">' + esc(m.point.head) + '</p></div></div>';
    let pm = m.both ? '<details class="more"><summary>' + esc(m.both.summary) + '</summary><ul class="chips">' + m.both.words.map(li).join('') + '</ul><div class="pm2"><div><h3>' + esc(m.both.plus.head) + '</h3><ul>' + m.both.plus.items.map(li).join('') + '</ul></div><div><h3>' + esc(m.both.minus.head) + '</h3><ul>' + m.both.minus.items.map(li).join('') + '</ul></div></div></details>' : '';
    return '<article class="card paper day fade" id="day" aria-label="' + esc(m.kick + ' · ' + nt(n)) + '">' + who +
      '<div class="dtop"><div class="dnum" aria-hidden="true">' + n + '</div><div class="dname">' + head + '</div>' + img(n) +
      tomorrow + (D ? '<p class="dshort">' + esc(m.short) + '</p>' : noText()) + '</div>' + co + point + '<div class="links">' + linkHTML(m.link, 'lnk') + '</div>' + pm + HONEST + '</article>';
  }

  // a couple is open with a subscription or when this very pair is bought; only a pair with me can be bought or saved
  function coupleReading(a: Who, b: Who) { return a.me ? b.reading : undefined; }
  function couplePaid(a: Who, b: Who) { return coupleOpen(PAID, a.me ? b : {}); }
  function coupleHref(a: Who, b: Who) { return coupleReading(a, b) || '/compatibility'; }
  // a link to the calculator carries both dates: the page opens the couple, not the sample
  function pairData(a: Who, b: Who) {
    if (coupleReading(a, b)) return '';
    const named = function (attr: string, p: Who) { return p.name && !p.me && !/^\d/.test(p.name) ? ' data-pair-' + attr + '="' + esc(p.name) + '"' : ''; };
    return ' data-pair-a="' + esc(a.birth) + '" data-pair-b="' + esc(b.birth) + '"' + named('an', a) + named('bn', b);
  }

  // --- вы и близкий -------------------------------------------------------------
  function pairCard() {
    const two = pdPair(); if (!two) return '';
    const a = two[0], b = two[1], ra = calc(a.birth), rb = calc(b.birth);
    let same = 0; for (let i = 0; i < 30; i++) { const t = addDays(TODAY, i); if (dayNumber(a.birth, t) === dayNumber(b.birth, t)) same++; }
    const m = PC.offer({ first: a.me ? null : a.name, name: b.name, paid: couplePaid(a, b), saved: !!coupleReading(a, b), sameToday: ra.day.n === rb.day.n ? ra.day.n : null, same30: same });
    const couple = function (label: string) { return '<a class="lnk" href="' + esc(coupleHref(a, b)) + '"' + pairData(a, b) + '>' + esc(label) + '</a>'; };
    let head = '<section class="card pair fade" id="pair" aria-labelledby="pair-h"><span class="kicker">' + esc(m.kick) + '</span><h2 id="pair-h">' + esc(m.title) + '</h2>' +
      (m.fact ? '<p class="pair-fact">' + esc(m.fact) + '</p>' : '');
    if (m.read) return head + couple(m.read.label) + '</section>';
    return head +
      '<div class="tier"><span class="free">' + esc(m.free.label) + '</span><p>' + esc(m.free.text) + '</p>' + couple(m.free.link.label) + '</div>' +
      '<div class="tier"><span class="paid">' + esc(m.full.label) + '</span><p>' + esc(m.full.text) + '</p>' + linkHTML(m.full.link, 'lnk') + '</div></section>';
  }

  // --- циферблат пары -----------------------------------------------------------
  const PD: PairData | null = deps.pair || null;
  let PD_C = 200, PD_RO = 146, PD_RI = 84, PD_RM = 115, PD_RH = 42;
  const PD_PTS: Record<ChartKey, [number, number, string]> = { A: [180, PD_RO, 'big'], B: [-90, PD_RO, 'big'], C: [0, PD_RO, 'big'], D: [90, PD_RO, 'big'],
    F: [225, PD_RO, 'mid'], G: [-45, PD_RO, 'mid'], H: [45, PD_RO, 'mid'], I: [135, PD_RO, 'mid'],
    J: [180, PD_RI, 'mid'], K: [-90, PD_RI, 'mid'], L: [0, PD_RI, 'mid'], M: [90, PD_RI, 'mid'],
    N: [90, PD_RM, 'sm'], O: [180, PD_RM, 'sm'], P: [-90, PD_RM, 'sm'], Q: [0, PD_RM, 'sm'],
    S: [180, PD_RH, 'sm'], T: [-90, PD_RH, 'sm'], R: [45, PD_RI, 'sm'], R1: [67.5, PD_RI, 'sm'], R2: [22.5, PD_RI, 'sm'], E: [0, 0, 'ctr'] };
  const PD_SZ: Record<string, [number, number]> = { big: [14.5, 13.5], mid: [11.5, 11.5], sm: [9.2, 9.6], ctr: [22, 21] };
  function pdXY(k: ChartKey): [number, number] { const a = PD_PTS[k][0] * Math.PI / 180, r = PD_PTS[k][1]; return [PD_C + r * Math.cos(a), PD_C + r * Math.sin(a)]; }
  function pdPolar(deg: number, r: number): [number, number] { let a = deg * Math.PI / 180; return [PD_C + r * Math.cos(a), PD_C + r * Math.sin(a)]; }
  function pdUnitKey(id: string, p: Record<string, number>) { return deps.unitKey(id, p); }
  // texts of open spheres the page met after loading (a person added here, the sample couples)
  const asked: Record<string, boolean> = {};
  function needText(key: string | null) {
    if (!key || asked[key] || !PD) return;
    asked[key] = true;
    const pd = PD;
    deps.loadPairTexts([key]).then(function (units) { if (units[key]) { pd.units[key] = units[key]; render(); } });
  }
  function everyIds() { return everyone().map(function (p) { return p.id; }); }
  function pairIds() { return pickedPair(everyIds(), state.pair); }
  // in the row's order, so «Я» always comes first
  function pdPair(): [Who, Who] | null {
    const ids = pairIds(); if (ids.length < 2) return null;
    const two = everyone().filter(function (p) { return ids.indexOf(p.id) >= 0; });
    return [two[0], two[1]];
  }
  function pick(id: string) { state.pair = pickInto(everyIds(), state.pair, id); }
  function pdSVG(pr: Couple, sph: Sphere, spheres: Sphere[]) {
    const p = pr.p, a = pr.a, b = pr.b;
    const n = spheres.length, on: Record<string, boolean> = {};
    let i;
    (sph.cards || []).forEach(function (c) { on[c[0]] = true; });
    let s = '<svg class="pd-svg" viewBox="0 0 400 400" role="img" aria-label="' + esc(UI.couple.aria) + '">';
    s += '<defs><radialGradient id="pdDisc" cx="50%" cy="42%" r="62%"><stop offset="0" stop-color="#22405f"/><stop offset=".62" stop-color="#15283f"/><stop offset="1" stop-color="#0d1b2c"/></radialGradient>' +
      '<radialGradient id="pdHalo"><stop offset="0" stop-color="#5fd3c9" stop-opacity=".8"/><stop offset=".55" stop-color="#5fd3c9" stop-opacity=".22"/><stop offset="1" stop-color="#5fd3c9" stop-opacity="0"/></radialGradient>' +
      '<linearGradient id="pdSecOn" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#14a198"/><stop offset="1" stop-color="#0b6f6a"/></linearGradient>' +
      '<filter id="pdGlow" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="2.4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>';
    s += '<circle cx="200" cy="200" r="198" fill="url(#pdDisc)"/>';
    // sphere ring
    let r1 = 162, r2 = 196, rm = 179;
    for (i = 0; i < n; i++) {
      let a0 = -90 - 15 + i * 30, a1 = a0 + 30, mid = a0 + 15;
      let p0 = pdPolar(a0, r2), p1 = pdPolar(a1, r2), p2 = pdPolar(a1, r1), p3 = pdPolar(a0, r1);
      let d = 'M' + p0[0].toFixed(2) + ' ' + p0[1].toFixed(2) + ' A' + r2 + ' ' + r2 + ' 0 0 1 ' + p1[0].toFixed(2) + ' ' + p1[1].toFixed(2) +
        ' L' + p2[0].toFixed(2) + ' ' + p2[1].toFixed(2) + ' A' + r1 + ' ' + r1 + ' 0 0 0 ' + p3[0].toFixed(2) + ' ' + p3[1].toFixed(2) + ' Z';
      let norm = ((mid % 360) + 360) % 360, bottom = norm > 0 && norm < 180;
      let q0 = pdPolar(bottom ? a1 - 1 : a0 + 1, rm), q1 = pdPolar(bottom ? a0 + 1 : a1 - 1, rm);
      let tp = 'M' + q0[0].toFixed(2) + ' ' + q0[1].toFixed(2) + ' A' + rm + ' ' + rm + ' 0 0 ' + (bottom ? 0 : 1) + ' ' + q1[0].toFixed(2) + ' ' + q1[1].toFixed(2);
      const sp = spheres[i];
      s += '<g class="sec' + (sp.free ? ' free' : '') + (sp.id === sph.id ? ' on' : '') + '" data-act="sph" data-id="' + i + '" tabindex="0" role="button" aria-pressed="' + (sp.id === sph.id) + '" aria-label="' + esc(sp.title) + '"><title>' + esc(sp.title) + '</title><path class="s" d="' + d + '"/>' +
        '<path id="pdt' + i + '" d="' + tp + '" fill="none"/><text class="lbl"><textPath href="#pdt' + i + '" startOffset="50%">' + esc(PC.sphereShort(sp.id)) + '</textPath></text></g>';
    }
    // octagram
    const poly = function (ks: ChartKey[]) { return '<polygon class="ln" points="' + ks.map(function (k) { return pdXY(k).map(function (v) { return v.toFixed(1); }).join(','); }).join(' ') + '"/>'; };
    const line = function (from: ChartKey, to: ChartKey, cls?: string) { const x = pdXY(from), y = pdXY(to); return '<line class="ln' + (cls ? ' ' + cls : '') + '" x1="' + x[0].toFixed(1) + '" y1="' + x[1].toFixed(1) + '" x2="' + y[0].toFixed(1) + '" y2="' + y[1].toFixed(1) + '"/>'; };
    s += '<circle class="ln soft" cx="200" cy="200" r="' + PD_RI + '" stroke-dasharray="2 5"/>';
    s += poly(['A', 'B', 'C', 'D']) + poly(['F', 'G', 'H', 'I']);
    s += line('A', 'C', 'soft') + line('B', 'D', 'soft') + line('F', 'H', 'soft') + line('G', 'I', 'soft');
    const cards = (sph.cards || []).map(function (c) { return c[0]; }).filter(function (k): k is ChartKey { return k in PD_PTS; });
    if (cards.length > 1) s += '<polyline class="path" points="' + cards.map(function (k) { return pdXY(k).map(function (v) { return v.toFixed(1); }).join(','); }).join(' ') + '"/>';
    let any = cards.length > 0;
    (Object.keys(PD_PTS) as ChartKey[]).forEach(function (k) {
      let xy = pdXY(k), sz = PD_SZ[PD_PTS[k][2]], isOn = !!on[k];
      let cls = 'pt ' + PD_PTS[k][2] + (k === 'E' ? ' ctr' : '') + (isOn ? ' on' : (any ? ' dim' : ''));
      s += '<g class="' + cls + '" data-act="sph-pt" data-id="' + k + '" tabindex="0" role="button" aria-label="' + esc(PC.couplePoint(k) + ': ' + a[k] + ' + ' + b[k] + ' = ' + p[k]) + '"><title>' + esc(PC.couplePoint(k)) + ': ' + a[k] + ' + ' + b[k] + ' = ' + p[k] + '</title>' +
        '<circle class="halo" cx="' + xy[0].toFixed(1) + '" cy="' + xy[1].toFixed(1) + '" r="' + (sz[0] * 2.3).toFixed(1) + '"/>' +
        '<circle class="d" cx="' + xy[0].toFixed(1) + '" cy="' + xy[1].toFixed(1) + '" r="' + sz[0] + '"/>' +
        '<text x="' + xy[0].toFixed(1) + '" y="' + (xy[1] + (k === 'E' ? 1 : 0.5)).toFixed(1) + '" font-size="' + sz[1] + '">' + p[k] + '</text></g>';
    });
    s += sph.id === 'values' ? '<g class="val on" data-act="sph" data-id="11"><rect x="162" y="224" width="76" height="20" rx="10"/><text x="200" y="234.5">' + esc(UI.couple.values) + ' · ' + p.spiritual + '</text></g>' : '<text class="ctr-cap" x="200" y="232">' + esc(UI.couple.atmosphere) + '</text>';
    return s + '</svg>';
  }
  // switching spheres re-renders the page; keep the dial where the finger is
  function keepDial(change: () => void) {
    const el = $('pdial'), top = el ? el.getBoundingClientRect().top : null;
    const ae = SHADOW_ROOT.activeElement, fAct = ae ? ae.getAttribute('data-act') : null, fId = ae ? ae.getAttribute('data-id') : null;
    let y = window.scrollY;
    change(); render({ keepScroll: false });
    window.scrollTo({ top: y, behavior: 'instant' });
    let now = $('pdial');
    if (now && top !== null) window.scrollTo({ top: window.scrollY + now.getBoundingClientRect().top - top, behavior: 'instant' });
    if (fAct) {
      let sel = '[data-act="' + fAct + '"]' + (fId !== null ? '[data-id="' + fId + '"]' : '');
      const back = SHADOW_ROOT.querySelector<HTMLElement | SVGElement>('#pdial ' + sel); if (back) back.focus({ preventScroll: true });
    }
  }
  function pairDialEmpty() {
    const me = meObj(), pts = calc(me.birth).points as Record<string, number>;
    let s = '<svg class="pd-svg pd-blank" viewBox="0 0 400 400" aria-hidden="true"><defs><radialGradient id="pdDisc0" cx="50%" cy="42%" r="62%"><stop offset="0" stop-color="#22405f"/><stop offset=".62" stop-color="#15283f"/><stop offset="1" stop-color="#0d1b2c"/></radialGradient></defs><circle cx="200" cy="200" r="198" fill="url(#pdDisc0)"/>';
    for (let i = 0; i < 12; i++) {
      let a0 = -105 + i * 30, a1 = a0 + 30, p0 = pdPolar(a0, 196), p1 = pdPolar(a1, 196), p2 = pdPolar(a1, 162), p3 = pdPolar(a0, 162);
      s += '<path d="M' + p0.join(' ') + ' A196 196 0 0 1 ' + p1.join(' ') + ' L' + p2.join(' ') + ' A162 162 0 0 0 ' + p3.join(' ') + ' Z" fill="rgba(255,255,255,.03)" stroke="rgba(250,247,240,.12)"/>';
    }
    const ln = function (ks: ChartKey[]) { return '<polygon fill="none" stroke="rgba(250,247,240,.2)" points="' + ks.map(function (k) { return pdXY(k).join(','); }).join(' ') + '"/>'; };
    s += ln(['A', 'B', 'C', 'D']) + ln(['F', 'G', 'H', 'I']);
    (Object.keys(PD_PTS) as ChartKey[]).forEach(function (k) {
      let xy = pdXY(k), sz = PD_SZ[PD_PTS[k][2]];
      s += '<circle cx="' + xy[0].toFixed(1) + '" cy="' + xy[1].toFixed(1) + '" r="' + sz[0] + '" fill="#1f3a57" stroke="rgba(250,247,240,.4)"/>' +
        '<text x="' + xy[0].toFixed(1) + '" y="' + (xy[1] + 0.5).toFixed(1) + '" font-size="' + sz[1] + '" fill="rgba(238,242,244,.78)">' + (PD_PTS[k][2] === 'big' || k === 'E' ? (pts && pts[k] != null ? pts[k] + '+?' : '?') : '') + '</text>';
    });
    s += '</svg>';
    let me0 = PC.emptyDial;
    return '<section class="card pdial fade" id="pdial" aria-labelledby="pd-h">' +
      '<div class="pd-top"><span class="kicker">' + esc(me0.kick) + '</span><h2 id="pd-h">' + esc(me0.title) + '</h2>' +
      '<p class="pd-today">' + esc(me0.text) + '</p></div>' +
      '<div class="pd-stage">' + s + '</div>' +
      '<div class="pd-panel"><div class="pd-acts" style="margin:0"><button class="btn" type="button" data-act="add-open">' + esc(me0.add) + '</button><a class="lnk" href="?demo=1' + (Q.get('date') ? '&amp;date=' + esc(Q.get('date')) : '') + '&amp;mode=pair">' + esc(me0.sample) + '</a></div></div></section>';
  }
  function pairDialCard() {
    if (!PD || !E.pair) return '';
    const pd = PD;
    const two = pdPair(); if (!two) return pairDialEmpty();
    const a = two[0], b = two[1], pr = E.pair(a.birth, b.birth);
    const idx = Math.max(0, Math.min(pd.spheres.length - 1, state.sph || 0)), sph = pd.spheres[idx];
    let ra = calc(a.birth), rb = calc(b.birth);
    let spec = SPHERES.filter(function (x) { return x.id === sph.id; })[0];
    const key = pdUnitKey(sph.id, pr.p), u = key ? pd.units[key] : undefined;
    if (sph.free && u && u.m == null && u.x == null) needText(key);
    let paid = couplePaid(a, b), href = esc(coupleHref(a, b));
    const m = PC.dial({ first: a.me ? null : a.name, name: b.name, myN: ra.day.n, theirN: rb.day.n, index: idx, total: pd.spheres.length, sphere: { id: sph.id, free: sph.free },
      cards: ((spec && spec.cards) || []).map(function (c) { return { key: c[0], role: c[1], n: pr.p[c[0]], a: pr.a[c[0]], b: pr.b[c[0]] }; }),
      unit: u || null, paid: paid, saved: !!coupleReading(a, b) });
    let cards = m.cards.map(function (c) {
      return '<div class="pd-c">' + img(c.n, 's46') + '<span><span class="k">' + esc(c.role) + '</span><span class="n">' + esc(c.n + ' · ' + c.name) + '</span><span class="sum">' + esc(c.sum) + '</span></span></div>';
    }).join('');
    const couple = function (label: string) { return '<a class="lnk" href="' + href + '"' + pairData(a, b) + '>' + esc(label) + '</a>'; };
    const wholeKey = a.id + '+' + b.id + '|' + key, whole = state.whole === wholeKey;
    let unit = m.unit.free
      ? (m.unit.badge ? '<span class="pd-free">' + esc(m.unit.badge) + '</span>' : '') + '<div class="pd-unit">' + (m.unit.title ? '<p class="tt">' + esc(m.unit.title) + '</p>' : '') + (m.unit.meaning ? '<p class="mn">' + esc(m.unit.meaning) + '</p>' : '') + unitText(m.unit.text, whole) + '</div>' +
        '<div class="pd-acts">' + (!whole && m.unit.text && m.unit.text.length > 1 ? '<button class="lnk" type="button" data-act="unit-more" data-id="' + esc(wholeKey) + '">' + esc(m.unit.more) + '</button>' : '') + couple(m.unit.link.label) + '</div>'
      : (m.unit.title ? '<div class="pd-unit"><p class="tt">' + esc(m.unit.title) + '</p></div>' : '') +
        '<div class="pd-lock"><span class="lk">' + (m.unit.open ? '' : LOCK + ' ') + esc(m.unit.lock) + '</span><p>' + esc(m.unit.text) + '</p>' +
        '<div class="pd-acts" style="margin:4px 0 0">' + m.unit.links.map(function (l) { return l.to.kind === 'page' && l.to.path === '/pay/month' ? linkHTML(l, 'lnk') : couple(l.label); }).join('') + '</div></div>';
    return '<section class="card pdial fade" id="pdial" aria-labelledby="pd-h">' +
      '<div class="pd-top"><span class="kicker">' + esc(m.kick) + '</span><h2 id="pd-h">' + esc(m.title) + '</h2>' +
      '<p class="pd-today">' + esc(m.today) + '</p></div>' +
      '<div class="pd-stage">' + pdSVG(pr, sph, pd.spheres) + '</div>' +
      '<p class="pd-hint">' + esc(m.hint) + '</p>' +
      '<div class="pd-panel" aria-live="polite"><div class="pd-nav"><button class="pg" type="button" data-act="sph-prev">' + esc(m.back) + '</button><span class="mid">' + esc(m.nav) + '</span><button class="pg" type="button" data-act="sph-next">' + esc(m.next) + '</button></div>' +
      '<h3 class="pd-h">' + esc(m.sphere.title) + '</h3><p class="pd-lead">' + esc(m.sphere.lead) + '</p>' +
      (cards ? '<div class="pd-cards">' + cards + '</div>' : '') + unit +
      '<p class="pd-how">' + esc(m.how) + '</p></div></section>';
  }

  // --- неделя всех -------------------------------------------------------------
  function weekCard() {
    let all = everyone(), start = addDays(TODAY, 7 * state.wk);
    let rows = all.map(function (p) { return { p: p, w: calc(p.birth, start).week }; });
    let days = rows[0].w.map(function (d) { return d.date; });
    const cell: Cell = state.cell || { pid: state.sel, i: state.wk === 0 ? 0 : null };
    let head = '<tr><th scope="col"><span class="vh">' + esc(UI.couple.who) + '</span></th>' + days.map(function (d) {
      let isT = keyOf(d) === keyOf(TODAY), we = d.getDay() === 0 || d.getDay() === 6;
      return '<th scope="col" class="' + (isT ? 'today' : '') + (we ? ' we' : '') + '">' + (isT ? esc(PC.week.today) : PH.weekdayShort(d.getDay())) + '<b>' + d.getDate() + '</b></th>';
    }).join('') + '</tr>';
    const steady: string[] = [], steadyKey: Record<string, boolean> = {};
    steadyPairs(rows.map(function (r) { return r.w.map(function (d) { return d.n; }); })).forEach(function (pr) {
      steady.push(PC.week.pairName(rows[pr[0]].p.me ? PC.you : rows[pr[0]].p.name, rows[pr[1]].p.name)); steadyKey[pr[0] + '-' + pr[1]] = true;
    });
    let body = rows.map(function (row, ri) {
      return '<tr><th scope="row" title="' + esc(row.p.name) + '"><span class="wkn">' + esc(row.p.name) + '</span></th>' + row.w.map(function (d, i) {
        let n = d.n, co = rows.some(function (o, oi) { return o !== row && o.w[i].n === n && !steadyKey[Math.min(ri, oi) + '-' + Math.max(ri, oi)]; });
        let isT = keyOf(d.date) === keyOf(TODAY), on = cell.pid === row.p.id && cell.i === i;
        return '<td class="' + (isT ? 'today' : '') + '"><button class="cell' + (d.where.length ? ' lit' : '') + (on ? ' on' : '') + '" type="button" data-act="cell" data-id="' + esc(row.p.id) + '" data-i="' + i + '" aria-label="' + esc(row.p.name + ', ' + dayMonth(d.date) + ': ' + nt(n)) + '">' + n + (co ? '<span class="co-m" aria-hidden="true">✧</span>' : '') + '</button></td>';
      }).join('') + '</tr>';
    }).join('');
    let det = '<span class="dim">' + esc(PC.week.hint) + '</span>';
    if (cell.i !== null && cell.i !== undefined) {
      let rr = rows.filter(function (x) { return x.p.id === cell.pid; })[0] || rows[0];
      let dd = rr.w[cell.i], wm = PC.week.detail({ me: !!rr.p.me, name: rr.p.name, date: dd.date, n: dd.n, lit: sortWhere(dd.where) });
      // whose day it is comes first: the table mixes everyone, and the day is always one person's own
      det = '<span class="wd-txt"><span class="wd-who"><span class="wd-ini" aria-hidden="true">' + esc(initial(rr.p)) + '</span>' + esc(wm.who) + '</span>' +
        '<b class="wd-h">' + esc(wm.head) + '</b>' + esc(wm.where) + (D ? '. ' + esc(wm.short) : '') + '</span>' + img(dd.n);
    }
    return '<section class="card week fade d1" id="week" aria-labelledby="wk-h"><div class="wk-h"><h2 id="wk-h">' + esc(PC.week.head(state.wk)) + '</h2></div>' +
      '<div class="wk-nav"><button class="pager" type="button" data-act="wk-prev"' + (state.wk <= -8 ? ' disabled' : '') + '>' + esc(PC.week.back) + '</button><span class="rng">' + esc(PC.week.range(days[0], days[6])) + '</span><button class="pager" type="button" data-act="wk-next"' + (state.wk >= 8 ? ' disabled' : '') + '>' + esc(PC.week.next) + '</button></div>' +
      '<table class="wk"><thead>' + head + '</thead><tbody>' + body + '</tbody></table>' +
      '<div class="wk-det" aria-live="polite">' + det + '</div>' +
      '<p class="legend"><span><span class="dot"></span>' + esc(PC.week.legendLit) + '</span>' + (all.length > 1 ? '<span>' + esc(PC.week.legendShared) + '</span>' : '') +
      (steady.length ? '<span><b>' + esc(PC.week.steady(steady)) + '</b></span>' : '') + '</p></section>';
  }

  // --- подписка ------------------------------------------------------------------
  function subCard() {
    let ppl = people(); if (!ppl.length || PAID) return '';
    let m = PC.subscription({ total: 1 + ppl.length, price: deps.prices.month, perDay: deps.prices.perDay, renews: false });
    return '<section class="card sub fade d2" id="sub" aria-labelledby="sub-h"><span class="kicker">' + esc(m.kick) + '</span><p class="big" id="sub-h">' + esc(m.big) + '</p>' +
      '<p>' + esc(m.text) + '</p><ul class="facts">' + m.facts.map(li).join('') + '</ul>' +
      '<div class="links"><a class="lnk" href="/pay/month" data-goal="buy_click">' + esc(m.link.label) + '</a></div></section>';
  }

  // --- тема дня -------------------------------------------------------------------
  function themeCard() {
    let th = E.themeOfDay(TODAY), m = CD.theme({ i: 0, date: TODAY, n: th, points: {}, lit: [] });
    return '<section class="card theme fade" id="theme" aria-labelledby="th-h"><div class="th-top">' + img(th, 's46') + '<div><span class="kicker">' + esc(m.head) + '</span>' +
      '<h2 id="th-h">' + esc(m.title) + '</h2></div></div>' +
      (D ? '<p class="qq">' + esc(m.question) + '</p><p class="step"><b>' + esc(m.step.label) + '</b> ' + esc(m.step.text) + '</p>' : noText()) +
      (D ? '<details class="th-more"><summary>' + esc(m.more.label) + '</summary>' + m.more.paragraphs.map(function (x) { return '<p>' + esc(x) + '</p>'; }).join('') + '</details>' : '') + '</section>';
  }

  // --- месяц и год ----------------------------------------------------------------

  // --- дни рождения ------------------------------------------------------------
  function bdCard() {
    let ppl = people(); if (!ppl.length) return '';
    const list = ppl.flatMap(function (p) { const b = nextBday(p); return b ? [{ p: p, b: b }] : []; }).sort(function (a, b) { return a.b.days - b.b.days; });
    let giftDone = false;
    let items = list.map(function (x) {
      let soon = x.b.days <= BIRTHDAY_SOON, it = PC.birthdays.item(x.b), gift = '';
      if (soon && !giftDone) {
        giftDone = true;
        let g = PC.birthdays.gift({ date: x.b.date, days: x.b.days, ready: 3, price: deps.prices.gift });
        gift = '<div class="ind"><p><b>' + esc(g.title) + '</b>' + esc(g.text) + '</p><a href="/individual" data-goal="individual_click">' + esc(g.link.label) + '</a></div>';
      }
      return '<li><span class="i">' + esc(initial(x.p)) + '</span><span><b>' + esc(x.p.name) + (x.p.demo ? '<span class="sample">' + esc(UI.demo.sample) + '</span>' : '') + '</b><small>' + esc(it.meta) + '</small></span>' +
        '<span class="d' + (soon ? ' soon' : '') + '">' + (it.days ? '<em>' + it.days.n + '</em>' + esc(it.days.unit) : '<em style="font-size:17px;font-weight:700">' + esc(it.word) + '</em>') + '</span>' + gift + '</li>';
    }).join('');
    return '<section class="card bdays fade" id="bdays" aria-labelledby="bd-h"><span class="kicker">' + esc(PC.birthdays.kick) + '</span><h2 id="bd-h">' + esc(PC.birthdays.title) + '</h2><ul class="bd-list">' + items + '</ul></section>';
  }

  // --- моя матрица ------------------------------------------------------------

  // --- заметка, мои дни, напоминание -------------------------------------------

  // --- сборка -----------------------------------------------------------------
  let wideMq = window.matchMedia('(min-width: 980px)');
  function renderKnown() {
    let sel = personById(state.sel) || meObj();
    if (sel.id !== state.sel) state.sel = 'me';
    let ppl = people();
    const two = pdPair(), other = two ? (two[0].me ? two[1] : two[0]) : null;
    const S = {
      // the day of someone on the dial is always there, as in the app
      day: sel.me ? (other ? dayCard(other) : '') : dayCard(sel),
      dial: pairDialCard(), pair: pairCard(), week: weekCard(), sub: subCard(), theme: themeCard(), bd: bdCard()
    };
    let body: string;
    if (wideMq.matches) {
      body = '<div class="cols"><div class="colL">' + S.dial + S.day + '</div>' +
        '<div class="colR">' + S.week + S.pair + S.sub + S.bd + S.theme + '</div></div>';
    } else {
      body = '<div class="cols"><div class="colL">' + S.dial + S.day + S.pair + S.sub + S.week + S.theme + S.bd + '</div></div>';
    }
    return heroKnown() + '<div class="wrap">' + body + '</div>';
  }

  let shownPanel: Panel | null = null;
  function render(opts: RenderOptions = {}) {
    let y = window.scrollY;
    // a late render (pair texts, the saved list) must not wipe what is being typed into the same open form
    const typing = state.panel && state.panel === shownPanel ? app.querySelector<HTMLFormElement>('#panel form') : null;
    let caret: { name: string; at: number | null } | null = null;
    if (typing && state.panel) {
      const fd = new FormData(typing), active = SHADOW_ROOT.activeElement;
      state.panel.value = { name: String(fd.get('name') ?? ''), d: String(fd.get('d') ?? ''), m: String(fd.get('m') ?? ''), y: String(fd.get('y') ?? '') };
      if (active instanceof HTMLInputElement && active.name && typing.contains(active)) caret = { name: active.name, at: active.selectionStart };
    }
    app.innerHTML = birth ? renderKnown() : renderNew();
    shownPanel = state.panel;
    if (caret && !opts.focus) {
      const el = app.querySelector<HTMLInputElement>('#panel [name="' + caret.name + '"]');
      if (el) { el.focus({ preventScroll: true }); if (caret.at !== null) el.setSelectionRange(caret.at, caret.at); }
    }
    if (!state.first) app.querySelectorAll('.fade').forEach(function (el) { el.classList.remove('fade'); });
    state.first = false;
    drawArcs();
    if (opts.keepScroll !== false) window.scrollTo(0, y);
    if (opts.focus) { const el = app.querySelector<HTMLElement>(opts.focus); if (el) { el.focus({ preventScroll: true }); } }
    if (opts.scrollTo) { const t = app.querySelector(opts.scrollTo); if (t) t.scrollIntoView({ block: 'start' }); }
  }

  function drawArcs() {
    app.querySelectorAll<HTMLElement>('.prow[data-arcs]').forEach(function (row) {
      const svg = row.querySelector<SVGSVGElement>('.arcs'); if (!svg) return;
      let pairs: Array<[number, number]> = []; try { pairs = JSON.parse(row.getAttribute('data-arcs') || '[]'); } catch (e) { pairs = []; }
      const seals = row.querySelectorAll('.person:not(.add) .seal');
      // the highest arc and its ✧ need room above the circles: the row grows by what they lack
      let extra = Math.max(0, 18 + 4 * Math.max(0, pairs.length - 1) + 12 - 30), thread = row.querySelector<HTMLElement>('.thread');
      row.style.paddingTop = extra ? (30 + extra) + 'px' : '';
      if (thread) thread.style.transform = extra ? 'translateY(' + extra + 'px)' : '';
      let rb = row.getBoundingClientRect();
      svg.setAttribute('width', String(row.scrollWidth)); svg.setAttribute('height', '70');
      let html = '';
      pairs.forEach(function (pr, k) {
        let a = seals[pr[0]], b = seals[pr[1]]; if (!a || !b) return;
        let ra = a.getBoundingClientRect(), rbb = b.getBoundingClientRect();
        let x1 = ra.left + ra.width / 2 - rb.left + row.scrollLeft, x2 = rbb.left + rbb.width / 2 - rb.left + row.scrollLeft;
        let y = ra.top - rb.top + 1, h = 18 + 4 * k;
        html += '<path d="M' + x1.toFixed(1) + ' ' + y.toFixed(1) + ' Q ' + ((x1 + x2) / 2).toFixed(1) + ' ' + (y - 2 * h).toFixed(1) + ' ' + x2.toFixed(1) + ' ' + y.toFixed(1) + '"/>' +
          '<text x="' + ((x1 + x2) / 2).toFixed(1) + '" y="' + (y - h).toFixed(1) + '">✧</text>';
      });
      svg.innerHTML = html;
    });
  }

  // --- действия ------------------------------------------------------------------
  let toastT: ReturnType<typeof setTimeout> | undefined;
  function toast(msg: string, btn?: { act: string; text: string }) {
    let t = $('toast');
    t.innerHTML = '<span>' + esc(msg) + '</span>' + (btn ? '<button type="button" data-act="' + btn.act + '">' + esc(btn.text) + '</button>' : '');
    t.classList.add('on');
    clearTimeout(toastT);
    if (!btn) toastT = later(function () { t.classList.remove('on'); }, 3200);
  }
  function themeText() {
    let th = E.themeOfDay(TODAY), T = D && D.themes ? D.themes[th] : null;
    return UI.theme.on(dayMonth(TODAY)) + ': ' + nt(th) + (T ? ' — ' + PH.quote(T.title) + '. ' + T.question : '') + ' ' + location.origin + (location.pathname.match(/^\/(ru|en)(?=\/)/) || [''])[0] + '/encyclopedia/day';
  }
  function copyText(text: string) {
    let ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch { /*quiet:  quiet: the copy falls back to the prompt below */ }
    document.body.removeChild(ta);
    return ok;
  }

  on<KeyboardEvent>(SHADOW_ROOT, 'keydown', function (ev) {
    if (ev.key !== 'Enter' && ev.key !== ' ') return;
    const g = hit<SVGElement>(ev, '.pd-svg [data-act]'); if (!g) return;
    ev.preventDefault(); g.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  // an anchor inside the shadow root is not found by the document: scroll to it here
  on(SHADOW_ROOT, 'click', function (ev) {
    const j = hit(ev, '[data-jump]'); if (!j) return;
    const to = $(j.getAttribute('data-jump') ?? ''); if (!to) return;
    ev.preventDefault(); to.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  });
  on(SHADOW_ROOT, 'click', function (ev) {
    const el = hit<HTMLElement | SVGElement>(ev, '[data-act]'); if (!el) return;
    const act = el.getAttribute('data-act'), id = el.getAttribute('data-id') ?? '';
    switch (act) {
      case 'sel':
        state.sel = id; pick(id); state.cell = null; state.wk = 0;
        render(); break;
      case 'add-open':
        state.panel = { type: 'add' }; render({ focus: '#panel input[name="name"]' });
        let pn = $('panel'); if (pn) pn.scrollIntoView({ block: 'center', behavior: 'smooth' });
        break;
      case 'edit':
        state.panel = { type: 'edit', id: id }; window.scrollTo(0, 0); render({ keepScroll: false, focus: '#panel input[name="name"]' }); break;
      case 'panel-close':
        state.panel = null; render(); break;
      case 'remove':
        let who = personById(id);
        if (who && who.saved) {
          saved = saved.filter(function (p) { return p.id !== id; });
          deps.hidePerson(id).then(function (ok) { if (!ok) toast(UI.people.hideFail); });
        } else changePeople({ kind: 'remove', id: id });
        if (state.sel === id) state.sel = 'me';
        state.pair = state.pair.filter(function (x) { return x !== id; });
        state.panel = null; render();
        if (who) toast(who.saved ? UI.people.hidden(who.name) : UI.people.removed(who.name));
        break;
      case 'date-change':
        state.panel = { type: 'date' }; render({ focus: '#panel input[name="d"]' }); break;
      case 'date-forget':
        deps.forget(); birth = null; birthSource = null; state.justEntered = false; state.panel = null;
        window.scrollTo(0, 0); render({ keepScroll: false }); toast(UI.date.removed); break;
      case 'keep-now':
        if (birth) deps.saveBirth(birth); birthSource = 'local'; render(); toast(UI.date.rememberedPhone); break;
      case 'demo-off':
        Q.delete('demo'); location.search = Q.toString(); break;
      case 'wk-prev': state.wk = Math.max(-8, state.wk - 1); state.cell = null; render(); break;
      case 'wk-next': state.wk = Math.min(8, state.wk + 1); state.cell = null; render(); break;
      case 'cell': state.cell = { pid: id, i: Number(el.getAttribute('data-i')) }; render(); break;
      case 'sph': keepDial(function () { state.sph = +id; }); break;
      case 'mine': if (id) enterMe(id); break;
      case 'unit-more': keepDial(function () { state.whole = id; }); break;
      case 'sph-prev': keepDial(function () { state.sph = ((state.sph || 0) + 11) % 12; }); break;
      case 'sph-next': keepDial(function () { state.sph = ((state.sph || 0) + 1) % 12; }); break;
      case 'sph-pt':
        const cur = state.sph || 0, spheres = PD ? PD.spheres : [];
        let found = -1;
        for (let si = 1; si <= 12 && found < 0; si++) { const cand = (cur + si) % 12; if (spheres[cand] && (spheres[cand].cards || []).some(function (c) { return c[0] === id; })) found = cand; }
        if (id === 'E') found = 1;
        if (found >= 0) keepDial(function () { state.sph = found; });
        break;
      case 'share':
        const text = themeText();
        const copied = function () { toast(UI.theme.copied); };
        // the system share sheet first; where the browser has none or refuses, the text goes to the clipboard
        const copy = function () {
          if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(copied, function () { if (copyText(text)) copied(); else toast(UI.theme.copyFail + text); });
          else if (copyText(text)) copied(); else toast(UI.theme.copyFail + text);
        };
        if (navigator.share) navigator.share({ title: UI.theme.kick, text: text }).catch(function (e: unknown) { if (!(e instanceof DOMException) || e.name !== 'AbortError') copy(); });
        else copy();
        break;
      case 'reload': location.reload(); break;
    }
  });

  on(SHADOW_ROOT, 'submit', function (ev) {
    const form = ev.target; if (!(form instanceof HTMLFormElement)) return;
    const kind = form.getAttribute('data-form'); if (!kind) return;
    ev.preventDefault();
    const fd = new FormData(form);
    if (kind === 'me' || kind === 'person') {
      const val: FormValue = { d: String(fd.get('d') ?? ''), m: String(fd.get('m') ?? ''), y: String(fd.get('y') ?? ''), name: String(fd.get('name') ?? '').trim() };
      const checked = check(val.d ?? '', val.m ?? '', val.y ?? '');
      const err: FormError | null = 'iso' in checked ? null : { field: checked.field, msg: checked.message };
      if (err) {
        if (kind === 'me' && !birth) { paramError = err; prefill = { d: val.d, m: val.m, y: val.y }; render({ focus: 'form[data-form="me"] [name="' + err.field + '"]' }); }
        else if (state.panel) { state.panel.err = err; state.panel.value = val; render({ focus: '#panel [name="' + err.field + '"]' }); }
        return;
      }
      if (!('iso' in checked)) return;
      const isoB = checked.iso;
      if (kind === 'me') enterMe(isoB);
      else {
        const pid = form.getAttribute('data-pid');
        if (pid) {
          changePeople({ kind: 'edit', id: pid, name: val.name ?? '', birth: isoB });
          state.sel = pid; pick(pid);
        } else {
          const nid = newPersonId();
          changePeople({ kind: 'add', id: nid, name: val.name ?? '', birth: isoB });
          state.sel = nid; pick(nid);
        }
        state.panel = null; state.cell = null; render();
        toast(pid ? UI.people.saved : UI.people.added);
      }
    }
  });

  on(wideMq, 'change', function () { render(); });
  let rz: ReturnType<typeof setTimeout> | undefined;
  on(window, 'resize', function () { clearTimeout(rz); rz = later(drawArcs, 120); });

  every(function () {
    const k = keyOf(new Date());
    if (k !== renderedIso) toast(UI.newDay, { act: 'reload', text: UI.refresh });
  }, 30000);

  if (!E) { app.innerHTML = '<div class="wrap"><div class="warnline">' + esc(UI.calcFail) + '</div></div>'; return; }
  render({ keepScroll: false });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(drawArcs);
})();



  return stop;
}
