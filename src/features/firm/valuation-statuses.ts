/**
 * The firm's statuses (video 9.2, 00:00: «que puedan ellos elegir si van a
 * tener algún estado diferente, su color, o borrar»): the system's stages
 * (nuevo, en edición, en revisión, terminado, cancelado), which the firm
 * renames, recolors, orders or hides, and statuses of its own inside a stage
 * that is not finished. The stages keep deciding what can be done with a
 * valuation; a status of the firm only says more about where it is.
 *
 * Nothing is reopened (lifecycle-rules.ts): a valuation left in REABIERTO by
 * an old version reads as «En edición» everywhere.
 *
 * Pure TypeScript.
 */
import { z } from "zod";

export const BASE_STATUS_KEYS = ["nuevo", "en_edicion", "en_revision", "terminado", "cancelado"] as const;
export type BaseStatusKey = (typeof BASE_STATUS_KEYS)[number];
/** The stages a status of the firm may be inside of: those still worked on. */
export const OPEN_STAGES = ["nuevo", "en_edicion", "en_revision"] as const satisfies readonly BaseStatusKey[];
export type OpenStage = (typeof OPEN_STAGES)[number];

export const STATUS_COLORS = ["gris", "marino", "azul", "cian", "turquesa", "verde", "lima", "ocre", "naranja", "rojo", "rosa", "violeta"] as const;
export type StatusColor = (typeof STATUS_COLORS)[number];
export const STATUS_COLOR_LABELS: Record<StatusColor, string> = {
  gris: "Gris", marino: "Marino", azul: "Azul", cian: "Cian", turquesa: "Turquesa", verde: "Verde", lima: "Lima", ocre: "Ocre", naranja: "Naranja", rojo: "Rojo", rosa: "Rosa", violeta: "Violeta",
};

export const STATUS_NAME_MAX = 40;
export const MAX_OWN_STATUSES = 20;

const BASE: Record<BaseStatusKey, { label: string; pluralLabel: string; hint: string; color: StatusColor }> = {
  nuevo: { label: "Nuevo", pluralLabel: "Nuevos", hint: "Recién creados, sin capturar", color: "gris" },
  en_edicion: { label: "En edición", pluralLabel: "En edición", hint: "Los que estás capturando", color: "ocre" },
  en_revision: { label: "En revisión", pluralLabel: "En revisión", hint: "Listos para revisar y concluir", color: "marino" },
  terminado: { label: "Terminado", pluralLabel: "Terminados", hint: "Concluidos y entregables", color: "verde" },
  cancelado: { label: "Cancelado", pluralLabel: "Cancelados", hint: "Ya no siguen", color: "rojo" },
};

export const baseStatusDefaults = (key: BaseStatusKey) => BASE[key];

/** What a status looks like, for a badge, a counter, a filter or a cell. */
export type StatusView = {
  /** The stage's key, or the id of the firm's own. */
  key: string;
  label: string;
  pluralLabel: string;
  hint: string;
  color: StatusColor;
};

export type StatusItem = StatusView & {
  own: boolean;
  /** The stage it is inside of; a stage is its own. */
  stage: BaseStatusKey;
  hidden: boolean;
};

/** Every status of the firm, in its order, the hidden ones included. */
export type StatusCatalog = StatusItem[];

/* ---- What is stored and what the settings send ---- */

const name = z.string().transform((value) => value.replace(/\s+/g, " ").trim()).pipe(z.string().min(1, "Escribe el nombre del estado.").max(STATUS_NAME_MAX, `Máximo ${STATUS_NAME_MAX} caracteres.`));
const color = z.enum(STATUS_COLORS);
const OWN_KEY = /^p-[a-z0-9]{4,30}$/;

const itemSchema = z.discriminatedUnion("own", [
  z.object({ own: z.literal(false), key: z.enum(BASE_STATUS_KEYS), label: name, color, hidden: z.boolean() }).strict(),
  z.object({ own: z.literal(true), key: z.string().regex(OWN_KEY, "El estado no es válido."), label: name, color, hidden: z.boolean(), stage: z.enum(OPEN_STAGES) }).strict(),
]);

export type StatusItemInput = z.infer<typeof itemSchema>;

const foldName = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export const statusesSchema = z.object({
  statuses: z.array(itemSchema).min(BASE_STATUS_KEYS.length).max(BASE_STATUS_KEYS.length + MAX_OWN_STATUSES, `Hasta ${MAX_OWN_STATUSES} estados propios.`)
    .superRefine((items, context) => {
      const keys = new Set(items.map((item) => item.key));
      if (keys.size !== items.length || BASE_STATUS_KEYS.some((key) => !keys.has(key))) context.addIssue({ code: "custom", message: "Faltan estados del sistema o hay alguno repetido." });
      const names = new Set<string>();
      for (const item of items) {
        const folded = foldName(item.label);
        if (names.has(folded)) context.addIssue({ code: "custom", message: `Hay dos estados que se llaman «${item.label}».` });
        names.add(folded);
      }
      if (items.every((item) => item.hidden)) context.addIssue({ code: "custom", message: "Deja visible al menos un estado." });
    }),
}).strict();

export const newStatusKey = () => `p-${Math.random().toString(36).slice(2, 10).padEnd(6, "0")}`;

const baseItem = (key: BaseStatusKey): StatusItem => ({ key, ...BASE[key], own: false, stage: key, hidden: false });

export const defaultStatusCatalog = (): StatusCatalog => BASE_STATUS_KEYS.map(baseItem);

/** The firm's statuses from its configuration; the system's when it has none or it cannot be read. */
export function resolveStatusCatalog(stored: unknown): StatusCatalog {
  const parsed = statusesSchema.safeParse(stored);
  if (!parsed.success) return defaultStatusCatalog();
  return parsed.data.statuses.map((item): StatusItem => {
    if (item.own) return { key: item.key, label: item.label, pluralLabel: item.label, hint: `Dentro de «${stageLabel(parsed.data.statuses, item.stage)}»`, color: item.color, own: true, stage: item.stage, hidden: item.hidden };
    const base = baseItem(item.key);
    return { ...base, label: item.label, pluralLabel: item.label === base.label ? base.pluralLabel : item.label, color: item.color, hidden: item.hidden };
  });
}

const stageLabel = (items: StatusItemInput[], stage: BaseStatusKey) => items.find((item) => item.key === stage)?.label ?? BASE[stage].label;

export const toStatusInputs = (catalog: StatusCatalog): StatusItemInput[] => catalog.map((item) => (item.own
  ? { own: true, key: item.key, label: item.label, color: item.color, hidden: item.hidden, stage: item.stage as OpenStage }
  : { own: false, key: item.stage, label: item.label, color: item.color, hidden: item.hidden }));

/* ---- Reading a valuation's status ---- */

/** The stage of a catalog key of the database; a reopened one is in edición. */
export function stageOf(statusKey: string): string {
  const key = statusKey.toLowerCase();
  return key === "reabierto" ? "en_edicion" : key;
}

/** The keys of the database inside a stage, as they are stored. */
export const stageKeys = (stage: string): string[] => (stage === "en_edicion" ? ["EN_EDICION", "REABIERTO"] : [stage.toUpperCase()]);

function humanize(key: string) {
  const text = key.toLowerCase().replace(/_/g, " ").trim();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : "Sin estado";
}

/** The status of a valuation: the firm's own when it is of the stage it is in, or the stage. */
export function statusView(catalog: StatusCatalog, statusKey: string, ownKey?: string | null, fallbackName?: string): StatusView {
  const stage = stageOf(statusKey);
  const own = ownKey ? catalog.find((item) => item.own && item.key === ownKey && item.stage === stage) : undefined;
  const found = own ?? catalog.find((item) => !item.own && item.key === stage);
  if (found) return { key: found.key, label: found.label, pluralLabel: found.pluralLabel, hint: found.hint, color: found.color };
  const label = fallbackName?.trim() || humanize(statusKey);
  return { key: stage, label, pluralLabel: label, hint: "", color: "gris" };
}

/** The statuses a valuation of this stage may be given: the stage itself and the firm's own inside it, the hidden ones left out. */
export function assignableStatuses(catalog: StatusCatalog, statusKey: string): StatusItem[] {
  const stage = stageOf(statusKey);
  if (!(OPEN_STAGES as readonly string[]).includes(stage)) return [];
  return catalog.filter((item) => item.stage === stage && (!item.own || !item.hidden));
}

/** The counters and filters: what is not hidden, and what is hidden but has valuations (nothing disappears). */
export function shownStatuses(catalog: StatusCatalog, counts: Record<string, number>): StatusItem[] {
  return catalog.filter((item) => !item.hidden || (counts[item.key] ?? 0) > 0);
}
