import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { auth, demoMode } from '../firebase';
import { firestoreBackend, localBackend, type Backend, type Coll } from './backend';
import { applyGrade, type Plan } from '../lib/plan';
import { planOf, restOfToday, sessionsOf, type Patch, type World } from '../lib/secretary';
import { today } from '../lib/dates';
import { keepMine } from '../lib/files';
import { join, localDel, localGet, localPut } from '../lib/docs';
import { DEFAULT_SETTINGS, type Attempt, type Card, type Day, type Grade, type InkPage, type InkSheet, type Note, type Pack, type Review, type Session, type Settings, type StudyDoc, type Subject, type Task } from '../types';

interface StoreValue {
  ready: boolean; user: User | null; demo: boolean; error: string | null;
  now: string;
  cards: Card[]; card: Record<string, Card>; subjects: Subject[]; tasks: Task[]; reviews: Record<string, Review>; days: Record<string, Day>; attempts: Attempt[]; settings: Settings;
  /** Plan de hoy (fijo) y de los días siguientes (se recalcula solo). */
  plan: Plan; todaySessions: Session[];
  /** Estudiadas hoy. */
  doneToday: Set<string>;
  saveCard(c: Card): Promise<void>; saveCards(c: Card[]): Promise<void>; deleteCards(ids: string[]): Promise<void>;
  saveSubject(s: Subject): Promise<void>; saveTask(t: Task): Promise<void>; deleteTask(id: string): Promise<void>;
  saveAttempt(a: Attempt): Promise<void>; saveSettings(s: Partial<Settings>): Promise<void>;
  grade(id: string, g: Grade): Promise<void>;
  addSeconds(n: number): void;
  skipSession(id: string): void; replanToday(): void;
  /** Todo lo que necesita la secretaria, y guardar lo que propone. */
  world(): World; applyPatch(p: Patch): void;
  /** Hojas a mano, de la más nueva a la más antigua. */
  sheets: InkSheet[];
  saveSheet(s: InkSheet): void; saveInk(p: InkPage): void; loadInk(s: InkSheet): Promise<string[]>; deleteSheet(s: InkSheet): void;
  /** Post-its, por id. */
  notes: Record<string, Note>; saveNote(n: Note): void;
  /** Tus documentos, del más nuevo al más antiguo. */
  docs: StudyDoc[];
  addDoc(d: StudyDoc, parts: string[], onProgress: (x: number) => void): Promise<void>; saveDoc(d: StudyDoc): void; loadDoc(d: StudyDoc): Promise<Uint8Array<ArrayBuffer>>; deleteDoc(d: StudyDoc): void;
  /** Lo escrito encima de un documento: tinta por página («» = página limpia). */
  loadMarks(d: StudyDoc, pages: string[]): Promise<Record<string, string>>; saveMarks(id: string, pages: Record<string, string>): void;
  importPack(p: Pack): Promise<string>; exportAll(): Promise<Pack>;
  toast: string | null; showToast(t: string): void; logout(): Promise<void>;
}

const Ctx = createContext<StoreValue | null>(null);
export const useStore = () => useContext(Ctx)!;
const COLLS: Coll[] = ['cards', 'reviews', 'subjects', 'tasks', 'days', 'attempts', 'settings', 'sheets', 'docs', 'notes'];
const byId = <T extends { id: string }>(l: T[]) => Object.fromEntries(l.map((x) => [x.id, x])) as Record<string, T>;

export function StoreProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(demoMode);
  const [data, setData] = useState<Partial<Record<Coll, { id: string }[]>>>({});
  const [timedOut, setTimedOut] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [now, setNow] = useState(today());

  useEffect(() => {
    if (demoMode || !auth) return;
    return onAuthStateChanged(auth, (u) => { setUser(u); setAuthReady(true); });
  }, []);
  // Si la app se queda abierta de un día para otro, cambia de día sola.
  useEffect(() => {
    const f = () => setNow(today());
    const t = setInterval(f, 60000);
    document.addEventListener('visibilitychange', f);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', f); };
  }, []);

  const b = useMemo<Backend | null>(() => (demoMode ? localBackend() : user ? firestoreBackend(user.uid) : null), [user]);

  useEffect(() => {
    if (!b) { setData({}); return; }
    setTimedOut(false);
    const t = setTimeout(() => setTimedOut(true), 8000);
    const subs = COLLS.map((c) => b.subscribe(c, (d) => { setData((x) => ({ ...x, [c]: d })); }, (e) => {
      const code = (e as Error & { code?: string }).code ?? e.message;
      setError(code === 'permission-denied' ? 'Firebase no deja leer tus datos. Revisa que las reglas de Firestore estén publicadas.' : 'No se pudieron cargar tus datos: ' + code);
    }));
    return () => { clearTimeout(t); subs.forEach((f) => f()); };
  }, [b]);

  const loaded = COLLS.every((c) => data[c]);
  const cards = useMemo(() => ((data.cards ?? []) as Card[]).slice().sort((a, z) => a.order - z.order), [data.cards]);
  const card = useMemo(() => byId(cards), [cards]);
  // Las descartadas no existen para el plan ni para la secretaria.
  const inPlan = useMemo(() => cards.filter((c) => !c.off), [cards]);
  const subjects = useMemo(() => ((data.subjects ?? []) as Subject[]).slice().sort((a, z) => a.order - z.order), [data.subjects]);
  const tasks = useMemo(() => ((data.tasks ?? []) as Task[]).slice().sort((a, z) => (a.date + (a.time ?? '99')).localeCompare(z.date + (z.time ?? '99'))), [data.tasks]);
  const reviews = useMemo(() => byId((data.reviews ?? []) as Review[]), [data.reviews]);
  // El plan de hoy mientras no se sabe si ya hay uno guardado.
  const [temp, setTemp] = useState<{ date: string; plan: Session[] } | null>(null);
  const saved = useMemo(() => byId((data.days ?? []) as Day[]), [data.days]);
  const days = useMemo(() => (temp?.date === now && !saved[now]?.plan ? { ...saved, [now]: { ...(saved[now] ?? { seconds: 0 }), id: now, plan: temp.plan } } : saved), [saved, temp, now]);
  const attempts = useMemo(() => ((data.attempts ?? []) as Attempt[]).slice().sort((a, z) => z.at.localeCompare(a.at)), [data.attempts]);
  const sheets = useMemo(() => ((data.sheets ?? []) as InkSheet[]).slice().sort((a, z) => z.at.localeCompare(a.at)), [data.sheets]);
  const notes = useMemo(() => byId((data.notes ?? []) as Note[]), [data.notes]);
  const docs = useMemo(() => ((data.docs ?? []) as unknown as StudyDoc[]).slice().sort((a, z) => z.at.localeCompare(a.at)), [data.docs]);
  const settings: Settings = useMemo(() => ({ ...DEFAULT_SETTINGS, ...((data.settings ?? []).find((x) => x.id === 'main') as Partial<Settings> | undefined) }), [data.settings]);

  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme: light)');
    const f = () => {
      const t = settings.theme === 'system' ? (mq.matches ? 'light' : 'dark') : settings.theme;
      document.documentElement.dataset.theme = t;
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'dark' ? '#0b0c0f' : '#f4f5f7');
    };
    f();
    mq.addEventListener('change', f);
    return () => mq.removeEventListener('change', f);
  }, [settings.theme]);

  const day = days[now];
  const frozen = day?.plan;
  const skippedKey = (day?.skipped ?? []).join('|');
  const world: World = { now, clock: '00:00', cards: inPlan, reviews, subjects, tasks, days, settings };
  // Los segundos de estudio cambian cada poco y no afectan al plan.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const plan = useMemo(() => planOf(world), [inPlan, reviews, subjects, tasks, settings, now, frozen, skippedKey]);

  // El plan de hoy se fija al abrir la app, para que no cambie mientras estudias.
  // Antes de guardarlo se mira en el servidor: la copia de este dispositivo puede estar atrasada y pisaría el que hiciste en otro.
  const doneToday = useMemo(() => new Set(Object.values(reviews).filter((r) => r.last === now).map((r) => r.id)), [reviews, now]);
  const firstPlan = () => {
    if (frozen) { const have = new Set(frozen.flatMap((s) => s.cards)); if ([...doneToday].every((id) => have.has(id))) return frozen; }
    return doneToday.size ? restOfToday(world, String(Date.now())) : plan.byDay[now] ?? frozen ?? [];
  };
  const latest = useRef({ firstPlan, now, saved }); latest.current = { firstPlan, now, saved };
  const freezing = useRef(''), hasPlan = !!saved[now]?.plan;
  useEffect(() => {
    if (!b || !loaded || hasPlan || !inPlan.some((c) => !c.draft)) return;
    if (temp?.date !== now) { setTemp({ date: now, plan: latest.current.firstPlan() }); return; }
    if (freezing.current === now) return;
    freezing.current = now;
    b.server('days', now).then((d) => {
      const x = latest.current;
      if (!d?.plan && x.now === now && !x.saved[now]?.plan) return b.patch('days', now, { plan: x.firstPlan() });
    }).catch(() => { freezing.current = ''; }); // sin conexión: se vuelve a mirar más tarde
  }, [b, loaded, hasPlan, inPlan, now, temp, reviews]);

  const todaySessions = sessionsOf(world, now, plan);

  // Varios cambios seguidos del mismo día no deben pisarse.
  const dayRef = useRef<Record<string, Day>>({});
  dayRef.current = days;
  /** Guarda solo lo que cambia de un día. */
  const putDay = (x: Partial<Day>, date = now) => {
    dayRef.current = { ...dayRef.current, [date]: { ...(dayRef.current[date] ?? { id: date, seconds: 0 }), ...x } };
    void b!.patch('days', date, x);
  };

  const showToast = (t: string) => { setToast(t); setTimeout(() => setToast((x) => (x === t ? null : x)), 2800); };
  const examOf = (id: string) => { const e = subjects.find((s) => s.id === card[id]?.subject)?.exam; return e && e > now ? e : undefined; };

  const saveSettings = (s: Partial<Settings>) => b!.put('settings', { ...((data.settings ?? []).find((x) => x.id === 'main') ?? {}), ...s, id: 'main' } as never);

  const value: StoreValue = {
    ready: authReady && (!b || loaded || timedOut), user, demo: demoMode, error, now,
    cards, card, subjects, tasks, reviews, days, attempts, settings, plan, todaySessions, doneToday,
    saveCard: (c) => b!.put('cards', c as never),
    saveCards: (c) => b!.putMany('cards', c as never),
    deleteCards: async (ids) => { for (const id of ids) { void b!.remove('cards', id); if (reviews[id]) void b!.remove('reviews', id); } },
    saveSubject: (s) => b!.put('subjects', s as never),
    saveTask: (t) => b!.put('tasks', t as never),
    deleteTask: (id) => b!.remove('tasks', id),
    saveAttempt: (a) => b!.put('attempts', a as never),
    saveSettings,
    grade: (id, g) => b!.put('reviews', applyGrade(id, reviews[id], g, now, examOf(id), settings.minReviews) as never),
    sheets,
    saveSheet: (s) => { b!.put('sheets', s as never).catch(() => showToast('No se pudo guardar la hoja')); },
    saveInk: (p) => { b!.put('ink', p as never).catch(() => showToast('No se pudo guardar la hoja')); },
    loadInk: (s) => Promise.all(s.pages.map(async (rev, i) => {
      const d = await b!.get('ink', `${s.id}_${i}`, rev).catch(() => { throw new Error('Esta hoja no está en este dispositivo todavía. Conéctate a internet para verla.'); });
      if (!d) throw new Error('No se encuentra esta hoja.');
      return d.ink as string;
    })),
    deleteSheet: (s) => { void b!.remove('sheets', s.id); s.pages.forEach((_, i) => void b!.remove('ink', `${s.id}_${i}`)); },
    notes,
    saveNote: (n) => { b!.put('notes', n as never).catch(() => showToast('No se pudo guardar el post-it')); },
    docs,
    addDoc: async (d, parts, onProgress) => {
      if (!demoMode && !navigator.onLine) throw new Error('Necesitas internet para guardar un documento.');
      const undo = () => { void b!.remove('docs', d.id); parts.forEach((_, i) => void b!.remove('parts', `${d.id}_${i}`)); };
      try {
        // Sin conexión, Firestore se queda esperando sin avisar: mejor cortar.
        const wait = (p: Promise<void>) => Promise.race([p, new Promise<void>((_, no) => setTimeout(() => no(new Error('lento')), 60000))]);
        // Primero la ficha del documento: si se corta a medias, se ve y se puede borrar.
        await wait(b!.put('docs', { ...d, uploading: true } as never));
        for (let i = 0; i < parts.length; i++) { await wait(b!.put('parts', { id: `${d.id}_${i}`, data: parts[i] })); onProgress((i + 1) / parts.length); }
        await wait(b!.put('docs', d as never));
      } catch { undo(); throw new Error('No se pudo guardar el documento. Comprueba la conexión y prueba otra vez.'); }
      await localPut(d.id, join(parts));
    },
    saveDoc: (d) => { b!.put('docs', d as never).catch(() => showToast('No se pudo guardar el cambio')); },
    loadDoc: async (d) => {
      const mine = await localGet(d.id);
      if (mine) return mine;
      const ps = await Promise.all(Array.from({ length: d.parts }, (_, i) => b!.get('parts', `${d.id}_${i}`))).catch(() => { throw new Error('Este documento no está en este dispositivo todavía. Conéctate a internet para verlo.'); });
      if (ps.some((p) => !p)) throw new Error('Falta una parte de este documento.');
      const all = join(ps.map((p) => p!.data as string));
      void localPut(d.id, all);
      return all;
    },
    deleteDoc: (d) => { void b!.remove('docs', d.id); for (let i = 0; i < d.parts; i++) void b!.remove('parts', `${d.id}_${i}`); for (const i of Object.keys(d.marks ?? {})) void b!.remove('ink', `${d.id}_${i}`); void localDel(d.id); },
    loadMarks: async (d, pages) => Object.fromEntries(await Promise.all(pages.map(async (i) => {
      const x = await b!.get('ink', `${d.id}_${i}`, d.marks![i]).catch(() => { throw new Error('Lo que has escrito encima no está en este dispositivo todavía. Conéctate a internet para verlo.'); });
      if (!x) throw new Error('No se encuentra lo escrito en una página.');
      return [i, x.ink as string];
    }))),
    saveMarks: (id, pages) => {
      const d = docs.find((x) => x.id === id);
      if (!d) return;
      const rev = Date.now(), marks = { ...d.marks }, bad = () => showToast('No se pudo guardar lo escrito');
      for (const [i, ink] of Object.entries(pages)) {
        if (ink) { marks[i] = rev; b!.put('ink', { id: `${id}_${i}`, rev, ink }).catch(bad); } else { delete marks[i]; void b!.remove('ink', `${id}_${i}`); }
      }
      b!.put('docs', { ...d, marks } as never).catch(bad);
    },
    addSeconds: (n) => { void b!.add('days', now, 'seconds', Math.round(n)); },
    skipSession: (id) => putDay({ skipped: [...(dayRef.current[now]?.skipped ?? []), id] }),
    // Lo ya hecho hoy se queda; el resto se vuelve a repartir.
    replanToday: () => putDay({ plan: restOfToday(world, String(Date.now())), skipped: [] }),
    world: () => { const t = new Date(); return { ...world, clock: `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}` }; },
    applyPatch: (p) => {
      for (const t of p.put) void b!.put('tasks', t as never);
      for (const id of p.del) void b!.remove('tasks', id);
      for (const [d, x] of Object.entries(p.days)) putDay(x, d);
      if (Object.keys(p.special).length || p.startTime) {
        // «undefined» quita ese día y vuelve al horario normal (al guardar se eliminan los vacíos).
        void saveSettings({ ...(Object.keys(p.special).length ? { special: { ...settings.special, ...p.special } as Record<string, number> } : {}), ...(p.startTime ? { startTime: p.startTime } : {}) });
      }
    },
    importPack: async (p) => {
      const mine = new Set(cards.map((c) => c.id));
      const fresh = p.cards.filter((c) => !mine.has(c.id)).length;
      await b!.putMany('subjects', p.subjects.map((s) => {
        const old = subjects.find((x) => x.id === s.id);
        return old ? { ...s, ...old, topics: [...s.topics, ...old.topics.filter((t) => !s.topics.some((x) => x.id === t.id))] } : s;
      }) as never);
      const haveT = new Set(tasks.map((t) => t.id));
      if (p.tasks?.length) await b!.putMany('tasks', p.tasks.filter((t) => !haveT.has(t.id)) as never);
      if (p.reviews?.length) await b!.putMany('reviews', p.reviews as never);
      if (p.attempts?.length) await b!.putMany('attempts', p.attempts as never);
      if (p.ink?.length) await b!.putMany('ink', p.ink as never);
      if (p.sheets?.length) await b!.putMany('sheets', p.sheets as never);
      if (p.notes?.length) await b!.putMany('notes', p.notes.filter((n) => !notes[n.id]) as never);
      if (p.days?.length) await b!.putMany('days', p.days as never);
      const saved = (data.settings ?? []).find((x) => x.id === 'main') ?? {};
      if (p.settings) await b!.put('settings', { ...p.settings, ...saved, id: 'main', ...(p.settings.folders ? { folders: [...settings.folders, ...p.settings.folders.filter((f) => !settings.folders.some((x) => x.id === f.id))] } : {}) } as never);
      // Las fichas, lo último: en cuanto llegan se fija el plan de hoy.
      await b!.putMany('cards', p.cards.map((c) => keepMine(c, card[c.id])) as never);
      return `${fresh} fichas nuevas y ${p.cards.length - fresh} actualizadas.`;
    },
    exportAll: async () => {
      const mine = new Set(sheets.flatMap((s) => s.pages.map((_, i) => `${s.id}_${i}`)));
      const ink = sheets.length ? ((await b!.all('ink')) as unknown as InkPage[]).filter((x) => mine.has(x.id)) : [];
      if (ink.length < mine.size) throw new Error('Faltan hojas por descargar. Conéctate a internet y prueba otra vez.');
      const { geminiKey: _, ...safe } = settings;
      return { app: 'estudio', version: 1, subjects, cards, tasks, settings: safe, reviews: Object.values(reviews), days: Object.values(days), attempts, sheets, ink, notes: Object.values(notes) };
    },
    toast, showToast,
    logout: async () => { if (auth) await signOut(auth); },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
