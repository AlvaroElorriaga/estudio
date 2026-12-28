/** Tipos de ficha. «quick» no existe como tipo: una ficha es corta si dura 2 minutos o menos. */
export type Kind = 'def' | 'thm' | 'proof' | 'example' | 'error' | 'exercise';

export const KIND_LABEL: Record<Kind, string> = {
  def: 'Definición', thm: 'Enunciado', proof: 'Demostración', example: 'Ejemplo', error: 'Caza el error', exercise: 'Ejercicio',
};
export const KIND_PLURAL: Record<Kind, string> = {
  def: 'Definiciones', thm: 'Enunciados', proof: 'Demostraciones', example: 'Ejemplos', error: 'Caza el error', exercise: 'Ejercicios',
};

export interface Topic { id: string; name: string }

export interface Subject {
  id: string;
  name: string;
  topics: Topic[];
  /** Examen: AAAA-MM-DD, hora y aula (opcionales). */
  exam?: string;
  examTime?: string;
  examPlace?: string;
  order: number;
}

export interface Card {
  id: string;
  subject: string;
  topic: string;
  kind: Kind;
  ref?: string; // «Theorem 5.16», «Hilbert.ex 3»
  title: string;
  front: string; // lo que se pregunta. Admite $fórmulas$ y **negrita**
  back: string; // respuesta, demostración o solución
  es?: string; // explicación en español
  keys: string[]; // puntos que no se pueden olvidar (lista para marcar)
  hints: string[];
  minutes: number;
  weight: 1 | 2 | 3; // 3 = muy importante
  order: number;
  /** De dónde sale la respuesta. */
  source: 'notes' | 'claude' | 'ai' | 'me';
  /** Borrador: propuesto por la IA y sin aprobar. No entra en el plan. */
  draft?: boolean;
  /** «Esto no me cuadra»: para revisar. */
  flagged?: string;
  /** Carpetas en las que está. */
  folders?: string[];
  /** Descartada: no sale en el plan ni al estudiar, pero no se borra. */
  off?: boolean;
  /** Tu post-it: la idea general del problema. */
  idea?: string;
}

/** 0 = mal, 1 = regular, 2 = bien */
export type Grade = 0 | 1 | 2;
export const GRADES = ['Mal', 'Regular', 'Bien'] as const;

export interface Review {
  id: string; // el mismo id que la ficha
  n: number; // repasos hechos
  interval: number; // días
  due: string; // AAAA-MM-DD
  last: string;
  lastGrade: Grade;
  log: { d: string; g: Grade }[];
}

export interface Task {
  id: string;
  date: string;
  time?: string;
  title: string;
  /** «busy» es un compromiso: ocupa su hora, pero no resta minutos de estudio. */
  kind: 'study' | 'task' | 'exam' | 'deadline' | 'mock' | 'busy';
  minutes: number;
  done?: boolean;
  note?: string;
  subject?: string;
  /** Fichas que se estudian al abrirla (también en simulacros). */
  cards?: string[];
  /** Solo en simulacros: lo que salió la última vez. */
  result?: MockResult;
}

export interface MockItem { card: string; seconds: number; grade?: Grade; score?: number }
export interface MockResult {
  at: string; // ISO, al entregar
  seconds: number;
  items: MockItem[];
  /** Notas de las veces anteriores. */
  before?: { at: string; score: number }[];
}

export interface Session {
  id: string;
  title: string;
  sub: string;
  icon: string;
  minutes: number;
  cards: string[];
}

export interface Day {
  id: string; // AAAA-MM-DD
  seconds: number;
  /** Plan del día, fijado la primera vez que se abre. */
  plan?: Session[];
  /** Sesiones que has quitado. */
  skipped?: string[];
  /** Hora a la que sigues (o empiezas) ese día, si no es la de siempre. */
  resume?: string;
}

export interface Attempt {
  id: string;
  card: string;
  at: string; // ISO
  mode: 'write' | 'photo' | 'sheet';
  open?: boolean; // corregido, pero aún sin poner la nota final
  text?: string;
  sheet?: string;
  score: number; // 0 a 10
  proposed: number;
  good: string[];
  missing: string[];
  english: string[];
  comment: string;
  by?: 'claude'; // sin nada: Gemini
  solution?: string; // la que escribió Claude
  /** Fallos de «missing» que ya no te pasan. */
  fixed?: string[];
}

/** Una hoja escrita a mano. La tinta va aparte (InkPage), para que la app abra rápido. */
export interface InkSheet {
  id: string;
  card: string;
  title: string; // por si se borra la ficha
  at: string; // ISO
  day: string; // AAAA-MM-DD
  /** Versión de cada página: dice si la copia de este dispositivo está al día. */
  pages: number[];
  paper: number;
  thumb?: string;
  /** Terminada: ya has puesto la nota. */
  done?: boolean;
  grade?: Grade;
  score?: number;
}
export interface InkPage { id: string; rev: number; ink: string }

export type DocKind = 'sum' | 'map' | 'sch';
export const DOC_LABEL: Record<DocKind, string> = { sum: 'Resumen', map: 'Mapa mental', sch: 'Esquema' };
/** Un PDF o una foto tuya. El contenido va aparte, en trozos (DocPart). */
export interface StudyDoc {
  id: string;
  name: string;
  kind: DocKind;
  topic?: string; // «asignatura/tema»
  at: string; // ISO
  mime: string;
  size: number;
  parts: number;
  /** Páginas escritas a mano y la versión de cada una. La tinta va en InkPage, «documento_página». */
  marks?: Record<string, number>;
  uploading?: boolean; // todavía faltan trozos
}
export interface DocPart { id: string; data: string }

/** Un post-it. El de cada día lleva la fecha como id; el de «para no olvidar» es PIN. */
export interface Note { id: string; items?: Todo[]; text?: string }
export interface Todo { id: string; t: string; done?: boolean }
export const PIN = 'fijo';

export interface Folder { id: string; name: string }

export interface Settings {
  id: 'main';
  theme: 'dark' | 'light' | 'system';
  /** Minutos disponibles, de lunes a domingo. */
  week: number[];
  /** Días distintos: AAAA-MM-DD → minutos. */
  special: Record<string, number>;
  startTime: string; // hora a la que empiezas
  minReviews: number;
  /** Temas por los que empezar; el resto va detrás en su orden. */
  topicOrder: string[];
  folders: Folder[];
  geminiKey?: string;
  geminiModel?: string;
  lastBackup?: string;
}

export const DEFAULT_SETTINGS: Settings = {
  id: 'main', theme: 'dark', week: [90, 90, 90, 90, 90, 180, 180], special: {}, startTime: '16:30', minReviews: 3, topicOrder: [], folders: [{ id: 'imp', name: 'Importantes' }],
};

/** Archivo que se importa o se comparte. */
export interface Pack {
  app: 'estudio';
  version: 1;
  subjects: Subject[];
  cards: Card[];
  tasks?: Task[];
  settings?: Partial<Settings>;
  reviews?: Review[];
  days?: Day[];
  attempts?: Attempt[];
  sheets?: InkSheet[];
  ink?: InkPage[];
  notes?: Note[];
}
