import { useMemo, useState } from 'react';
import { selectionHaptic } from '../../native/haptics';
import { Alert, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { forLocale as arcanaForLocale } from '@/lib/arcana';
import { MatrixError } from '@/lib/matrix';
import { computePair, personalPoints } from '@/lib/pair/engine';
import { FREE, SPHERES, type SphereId } from '@/lib/pair/spheres';
import { useApp } from '../../state/AppState';
import { useBilling } from '../../state/Billing';
import { useProductAccess } from '../../state/useProductAccess';
import { DailyTheme } from '../DailyTheme';
import { useRemote } from '../../state/useRemote';
import { people as peopleStore } from '../../native/people';
import { dayNumber } from '@/lib/today/model';
import { coupleOpen, demoPeople, pairIds, pickInto, sameDayGroups } from '@/lib/today/close';
import { todayPhrases } from '@/lib/today/phrases';
import titles from '../../daily/pair-titles.json';
import { isUnits } from '../PairReading';
import { ArcanumImage } from '../ArcanumImage';
import { DateFields, birthCheck } from '../DateFields';
import { Field, RemoteStatus, RichText, fonts } from '../ui';
import { LuxButton } from '../lux/LuxButton';
import { LuxCard } from '../lux/Surfaces';
import { lux } from '../lux/palette';
import { BlankPairDial, PairDial } from './PairDial';
import { Kick, LockNote, PagerButton, TextLink } from './parts';
import { PairWeek } from './PairWeek';
import { useCards } from './corpus';
import { Birthdays } from './Birthdays';
import { CloseDay } from './CloseDay';
import { PairOffer } from './PairOffer';
import { PeopleRow } from './PeopleRow';
import { openCouple, useClose, type Close, type Member } from './close';
import { record } from '../../native/http';
import { c, themed } from '../../theme/scheme';
import { CARD } from '../cardSize';
import { todayUi } from '@/lib/today/ui';

const isHidden = (v: unknown): v is { today_hidden: boolean } => record(v) && typeof v.today_hidden === 'boolean';

const lockedTitles = titles as Record<'ru' | 'en', Record<string, string>>;

export function PairToday({ me, dateKey }: { me: string; dateKey: string }) {
  const { locale, api } = useApp();
  const { ready, list: own, reload } = useClose(me);
  const [demo, setDemo] = useState(false);
  const ui = todayUi(locale);
  const close = useMemo(() => (demo ? [...demoPeople(ui.demo.names), ...own] : own), [demo, own, ui.demo.names]);
  const hide = (item: Close) => {
    if (!item.readingId) return;
    void api(`/readings/${item.readingId}/today`, isHidden, { method: 'POST', body: { shown: false } })
      .then(() => { reload(); return peopleStore.forget(item.birth, locale); }).catch(() => { /* quiet: the request reports itself; a refused hide leaves the card */ });
  };
  // picked: the couple dial's two in the order they were tapped; focus: the one tapped last, for the day and the week
  const [picked, setPicked] = useState<string[]>([]);
  const [focus, setFocus] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Close | null>(null);
  const mine = useMemo(() => personalPoints(me, locale) as Record<string, number>, [me, locale]);
  const { pair: texts } = useCards();
  const labels = SPHERES.map(sphere => texts.sphereShort(sphere.id));
  const everyone = useMemo<Member[]>(() => [{ id: 'me', name: texts.me, birth: me, me: true }, ...close], [close, me, texts]);
  const ids = everyone.map(person => person.id), two = pairIds(ids, picked);
  const [a, b] = everyone.filter(person => two.includes(person.id));
  const choose = (id: string, all = ids) => { setPicked(prev => pickInto(all, prev, id)); setFocus(id); };
  if (!ready) return null;
  const sheet = <AddCloseSheet open={adding || !!editing} me={me} editing={editing} onClose={() => { setAdding(false); setEditing(null); }}
    onSaved={id => { setAdding(false); setEditing(null); choose(id, ids.includes(id) ? ids : [...ids, id]); }} />;
  if (!b) return <View testID="pair-today-empty" style={s.stack}>
    <LuxCard>
      <View style={{ gap: 6 }}>
        <Kick>{texts.emptyDial.kick}</Kick>
        <Text accessibilityRole="header" style={s.title}>{texts.emptyDial.title}</Text>
        <Text style={s.body}>{texts.emptyDial.text}</Text>
      </View>
      <PeopleRow me={me} close={[]} couple={[]} dateKey={dateKey} adding={adding} onChoose={() => {}} onAdd={() => setAdding(true)} onRemove={() => {}} />
      <View style={s.blank}><BlankPairDial mine={mine} labels={labels} /></View>
      <TextLink testID="pair-sample" title={texts.emptyDial.sample} onPress={() => setDemo(true)} />
    </LuxCard>
    <DailyTheme compact />
    {sheet}
  </View>;
  const focused = everyone.find(person => person.id === focus);
  // the day of someone on the dial is always there: the one tapped last, or the other one when that was me
  const day = focused && !focused.me ? focused : a.me ? b : a;
  return <View style={s.stack}>
    {demo && <View testID="pair-demo" style={s.demo}>
      <Text style={s.body}><Text style={s.demoTag}>{`${ui.demo.sample}  `}</Text>{ui.demo.starred}<Text style={{ fontFamily: fonts.bold }}>{ui.demo.madeUp}</Text>{ui.demo.invented}</Text>
      <TextLink testID="pair-demo-off" title={ui.demo.removeSample} onPress={() => { setDemo(false); setPicked([]); setFocus(null); }} />
    </View>}
    <PairDialCard key={`${a.id}+${b.id}`} me={me} dateKey={dateKey} a={a} b={b} close={close} labels={labels}
      onChoose={id => { selectionHaptic(); choose(id); }} onHide={hide}
      onAdd={() => setAdding(true)} onEdit={setEditing} adding={adding} />
    <CloseDay key={`day-${day.id}`} person={day} dateKey={dateKey} />
    <PairOffer a={a} b={b} people={close.length} dateKey={dateKey} />
    {/* as on the site: the week starts on «Я» until someone is picked in the row */}
    <PairWeek dateKey={dateKey} people={everyone} chosen={focused?.id ?? 'me'} />
    <DailyTheme compact />
    <Birthdays dateKey={dateKey} people={close} />
    {sheet}
  </View>;
}

function PairDialCard({ me, dateKey, a, b, close, labels, onChoose, onAdd, onEdit, onHide, adding }: {
  me: string; dateKey: string; a: Member; b: Member; close: Close[]; labels: string[];
  onChoose: (id: string) => void; onAdd: () => void; onEdit: (item: Close) => void; onHide: (item: Close) => void; adding: boolean;
}) {
  const { locale, session } = useApp();
  const rights = useProductAccess('pair');
  const billing = useBilling();
  const paid = coupleOpen(rights.unlimited, a.me ? b : {});
  const [index, setIndex] = useState(0);
  const [whole, setWhole] = useState(false);
  const pair = useMemo(() => computePair(a.birth, b.birth, locale), [a.birth, b.birth, locale]);
  const values = pair.p as Record<string, number>;
  const query = new URLSearchParams(Object.fromEntries(['A', 'B', 'E', 'M', 'N', 'D', 'spiritual'].map(key => [key, String(values[key])])));
  const preview = useRemote(`/pair/preview?${query}`, isUnits);
  const catalog = arcanaForLocale(locale);
  const [y, m, d] = dateKey.split('-').map(Number), today = new Date(y, m - 1, d, 12);
  const myDay = dayNumber(me, today), firstDay = dayNumber(a.birth, today), secondDay = dayNumber(b.birth, today);
  const { pair: texts } = useCards();
  const phrases = todayPhrases(locale);
  const row = [{ name: phrases.you, n: myDay }, ...close.map(item => ({ name: item.name, n: dayNumber(item.birth, today) }))];
  const groups = sameDayGroups(row.map(person => person.n));
  const shared = groups.length ? [phrases.sameEnergy(groups.map(group => ({
    names: group.map(i => row[i].name), label: `${row[group[0]].n} · ${catalog.arcanumTitle(row[group[0]].n)}` })))] : [];
  const sphere = SPHERES[index];
  const free = (FREE as SphereId[]).includes(sphere.id);
  const unitKey = sphere.kind === 'cards' && sphere.key ? sphere.key(pair.p) : null;
  const unit = free && unitKey ? preview.data?.units[unitKey] : null;
  const lockedTitle = !free && unitKey ? lockedTitles[locale][unitKey] : null;
  const go = (next: number) => { selectionHaptic(); setIndex((next + 12) % 12); setWhole(false); };
  const openReading = () => openCouple(a, b);
  const dial = texts.dial({ first: a.me ? null : a.name, name: b.name, myN: firstDay, theirN: secondDay, index, total: 12, sphere: { id: sphere.id, free },
    cards: (sphere.cards ?? []).map(([key, role]) => ({ key, role, n: pair.p[key], a: pair.a[key], b: pair.b[key] })),
    unit: free ? { t: unit?.title ?? null, m: unit?.meaning ?? null, x: null } : lockedTitle ? { t: lockedTitle } : null,
    paid, saved: !!(a.me && b.readingId) });
  const paragraphs = unit ? (typeof unit.text === 'string' ? [unit.text] : unit.text ?? []) : [];
  return <View testID="pair-today" style={s.stack}>
    <LuxCard>
      <View style={{ gap: 6 }}>
        <Kick>{todayUi(locale).couple.dial}</Kick>
        <Text testID="pair-today-title" accessibilityRole="header" style={s.title}>{dial.title}</Text>
        <Text style={s.body}>{dial.today}</Text>
      </View>
      <PeopleRow me={me} close={close} couple={[a.id, b.id]} dateKey={dateKey} adding={adding} onChoose={onChoose} onAdd={onAdd}
        onRemove={person => !person.saved
          ? Alert.alert(person.name, undefined, [
            { text: todayUi(locale).form.cancel, style: 'cancel' },
            { text: todayUi(locale).people.edit, onPress: () => onEdit(person) },
            { text: todayUi(locale).people.remove, style: 'destructive', onPress: () => { void peopleStore.remove(person.id, locale).catch(() => { /* quiet: the list kept on the phone */ }); } },
          ])
          : Alert.alert(todayUi(locale).people.hideAsk(person.name), todayUi(locale).people.hideKeep, [
            { text: todayUi(locale).form.cancel, style: 'cancel' },
            { text: todayUi(locale).people.hide, onPress: () => onHide(person) },
          ])} />
      {shared.map(line => <Text key={line} testID="pair-shared-today" style={s.shared}>{`✧ ${line}`}</Text>)}
    </LuxCard>
    <View style={s.dialWrap}>
      <PairDial values={values} labels={labels} centre={todayUi(locale).couple.atmosphere} valuesLabel={todayUi(locale).couple.values} index={index}
        onSphere={go} accessibilityLabel={todayUi(locale).couple.aria}
        onPoint={key => {
          for (let step = 1; step <= 12; step++) {
            const next = (index + step) % 12;
            if ((SPHERES[next].cards ?? []).some(([point]) => point === key)) { go(next); return; }
          }
        }} />
    </View>
    <Text style={s.hint}>{dial.hint}</Text>
    <LuxCard>
      <View style={s.pager}>
        <PagerButton testID="pair-sphere-prev" title={dial.back} onPress={() => go(index - 1)} />
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={s.pagerText}>{dial.nav}</Text>
        <PagerButton testID="pair-sphere-next" title={dial.next} onPress={() => go(index + 1)} />
      </View>
      <View style={{ gap: 4 }}>
        <Text testID="pair-sphere-title" accessibilityRole="header" style={s.sphereTitle}>{dial.sphere.title}</Text>
        <Text style={s.body}>{dial.sphere.lead}</Text>
      </View>
      {dial.cards.map((card, i) => <View key={i} style={s.card}>
        <ArcanumImage n={card.n} width={CARD.s} decorative />
        <View style={{ flex: 1, gap: 2 }}>
          <Kick>{card.role}</Kick>
          <Text style={s.cardTitle}>{`${card.n} · ${card.name}`}</Text>
          <Text style={s.cardSum}>{card.sum}</Text>
        </View>
      </View>)}
      {free ? <View testID="pair-sphere-free" style={{ gap: 10 }}>
        {dial.unit.free && !!dial.unit.badge && <Text style={s.freeBadge}>{dial.unit.badge}</Text>}
        <RemoteStatus {...preview} loading={preview.loading && !unit} />
        {!!dial.unit.title && <Text style={s.unitTitle}>{dial.unit.title}</Text>}
        {unit?.meaning && <Text style={s.meaning}>{unit.meaning}</Text>}
        {paragraphs.slice(0, whole ? undefined : 1).map((paragraph, i) => <RichText key={i} text={paragraph} />)}
        <View>
          {!whole && paragraphs.length > 1 && dial.unit.free && <TextLink testID="pair-sphere-more" title={dial.unit.more} onPress={() => setWhole(true)} />}
          {dial.unit.free && <TextLink testID="pair-open-reading" title={dial.unit.link.label} onPress={openReading} />}
        </View>
      </View> : <View testID="pair-sphere-locked" style={{ gap: 8 }}>
        {!dial.unit.free && <>
          {!!dial.unit.title && <Text style={s.unitTitle}>{dial.unit.title}</Text>}
          <LockNote open={paid}>{dial.unit.lock}</LockNote>
          <Text style={s.body}>{dial.unit.text}</Text>
          {dial.unit.links.map(link => link.to.kind === 'page' && link.to.path === '/pay/month'
            ? (billing.canBuy ? <TextLink key={link.label} testID="pair-sphere-subscribe" title={link.label} onPress={() => router.push('/purchase?product=month' as Href)} /> : null)
            : <TextLink key={link.label} testID="pair-open-reading" title={link.label} onPress={openReading} />)}
        </>}
      </View>}
      <Text style={s.note}>{dial.how}</Text>
    </LuxCard>
  </View>;
}

// Adding someone opens over the page: inline it pushed the whole screen down and hid how to close it.
function AddCloseSheet({ open, me, editing, onClose, onSaved }: {
  open: boolean; me: string; editing: Close | null; onClose: () => void; onSaved: (id: string) => void;
}) {
  const { locale } = useApp();
  return <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={s.overlay}>
      <Pressable testID="pair-add-backdrop" style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel={todayUi(locale).form.close} onPress={onClose} />
      <View testID="pair-add-sheet" style={s.sheet} accessibilityViewIsModal>
        <View style={s.sheetHead}>
          <Text accessibilityRole="header" style={[s.sphereTitle, { flex: 1 }]}>{editing ? todayUi(locale).form.editTitle(editing.name) : todayUi(locale).form.addTitle}</Text>
          <Pressable testID="pair-add-close" accessibilityRole="button" accessibilityLabel={todayUi(locale).form.close} hitSlop={8} onPress={onClose} style={s.sheetClose}>
            <Text style={s.sheetCloseText}>×</Text>
          </Pressable>
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 8 }}>
          <AddClose key={editing?.id ?? 'new'} me={me} editing={editing} onCancel={onClose} onSaved={onSaved} />
        </ScrollView>
      </View>
    </KeyboardAvoidingView>
  </Modal>;
}

function AddClose({ me, editing, onCancel, onSaved }: { me: string; editing: Close | null; onCancel: () => void; onSaved: (id: string) => void }) {
  const { locale } = useApp();
  const stored = editing ? peopleStore.getSnapshot().people.find(person => person.id === editing.id) : undefined;
  const [name, setName] = useState(stored?.name ?? '');
  const [birth, setBirth] = useState(stored?.birth ?? '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const check = birthCheck(birth, locale);
    if (!('iso' in check)) { setError(check.message); return; }
    const date = check.iso;
    try {
      computePair(me, date, locale);
    } catch (problem) {
      setError(problem instanceof MatrixError ? problem.messageFor(locale) : problem instanceof Error ? problem.message : String(problem));
      return;
    }
    setBusy(true);
    try {
      const id = editing ? (await peopleStore.update(editing.id, name, date, locale), editing.id) : (await peopleStore.add(name, date, locale)).id;
      Keyboard.dismiss();
      onSaved(id);
    } catch {
      setError(todayUi(locale).form.saveFail);
    } finally { setBusy(false); }
  };
  return <View testID="pair-add-form" style={{ gap: 12 }}>
    <Field testID="pair-add-name" label={todayUi(locale).form.nameOptional} placeholder={todayUi(locale).form.namePlaceholder} value={name} onChangeText={setName} maxLength={40} />
    <DateFields prefix="pair-add" value={birth} onChange={value => { setBirth(value); setError(''); }} />
    {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
    <LuxButton testID="pair-add-save" title={editing ? todayUi(locale).form.save : todayUi(locale).form.add} disabled={busy} onPress={() => { void save(); }} />
    <TextLink testID="pair-add-cancel" color={lux.muted} title={todayUi(locale).form.cancel} onPress={onCancel} />
  </View>;
}

const s = themed(() => StyleSheet.create({
  stack: { gap: 16 },
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(27,37,54,0.42)' },
  sheet: { maxHeight: '92%', paddingHorizontal: 20, paddingTop: 14, paddingBottom: 24, borderTopLeftRadius: 22, borderTopRightRadius: 22,
    backgroundColor: c('#fbf7ee'), borderWidth: 1, borderBottomWidth: 0, borderColor: c('#c8ac7090'), boxShadow: c('0 -18px 36px -14px #05272f66') },
  sheetHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  sheetClose: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  sheetCloseText: { fontFamily: fonts.body, fontSize: 28, lineHeight: 32, color: lux.muted },
  dialWrap: { marginHorizontal: -10 },
  blank: { width: '84%', alignSelf: 'center' },
  title: { fontFamily: fonts.display, fontSize: 29, lineHeight: 34, color: lux.ink, fontVariant: ['lining-nums'] },
  demo: { gap: 4, borderRadius: 14, borderWidth: 1, borderColor: c('#d6bb7e66'), backgroundColor: c('#f8ecc9'), paddingHorizontal: 14, paddingVertical: 10 },
  demoTag: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 1.2, textTransform: 'uppercase', color: lux.goldDark },
  body: { fontFamily: fonts.body, fontSize: 14.5, lineHeight: 22, color: c('#4b4f55') },
  note: { fontFamily: fonts.body, fontSize: 12, lineHeight: 18, color: lux.muted },
  hint: { fontFamily: fonts.body, fontSize: 12.5, lineHeight: 19, color: c('#8c8270'), textAlign: 'center', marginTop: -6 },
  shared: { fontFamily: fonts.body, fontSize: 13, lineHeight: 19, color: lux.teal, marginTop: -4 },
  pager: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  pagerText: { flex: 1, textAlign: 'center', fontFamily: fonts.bold, fontSize: 11, lineHeight: 16, letterSpacing: 1, textTransform: 'uppercase', color: lux.muted },
  sphereTitle: { fontFamily: fonts.display, fontSize: 27, lineHeight: 32, color: lux.ink, fontVariant: ['lining-nums'] },
  card: { flexDirection: 'row', gap: 12, alignItems: 'center', padding: 10, borderRadius: 14, borderWidth: 1, borderColor: c('#d6bb7e80'), backgroundColor: c('#fffdf7') },
  cardTitle: { fontFamily: fonts.display, fontSize: 20, lineHeight: 24, color: lux.ink, fontVariant: ['lining-nums'] },
  cardSum: { fontFamily: fonts.body, fontSize: 12.5, lineHeight: 18, color: lux.muted },
  freeBadge: { alignSelf: 'flex-start', overflow: 'hidden', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: c('#d9efe9'),
    fontFamily: fonts.bold, fontSize: 10, lineHeight: 15, letterSpacing: 1.4, textTransform: 'uppercase', color: c('#0b5f5a') },
  unitTitle: { fontFamily: fonts.display, fontSize: 25, lineHeight: 30, color: lux.teal, fontVariant: ['lining-nums'] },
  meaning: { fontFamily: fonts.bold, fontSize: 15, lineHeight: 23, color: lux.ink },
  error: { fontFamily: fonts.body, fontSize: 13, lineHeight: 19, color: c('#9e3434') },
}));
