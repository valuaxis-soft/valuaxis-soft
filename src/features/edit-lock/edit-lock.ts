/**
 * One person editing a valuation (or a template) at a time (video 9.3, 00:00:
 * «alguien que esté trabajando en su avalúo, nadie puede entrar a ese mismo
 * editor»). The page that edits holds the lock while its heartbeats are
 * recent; whoever comes after sees who is inside and since when. The same
 * person in another tab or computer may go on there, and the first one stays
 * paused with what was written.
 *
 * Pure: the names, the times and the words. The rows are in
 * edit-lock.service.ts (migration 069).
 */
import { z } from "zod";

export const EDIT_LOCK_OBJECTS = ["AVALUO", "PLANTILLA"] as const;
export type EditLockObject = (typeof EDIT_LOCK_OBJECTS)[number];

/** Without a heartbeat for this long, whoever was inside no longer is. */
export const EDIT_LOCK_TTL_MS = 2 * 60_000;
/** Between heartbeats; a background tab is slowed down to one a minute by the browser, still inside the TTL. */
export const EDIT_LOCK_BEAT_MS = 20_000;
/** A page going away keeps its place this long: a reload comes back to it. */
export const EDIT_LOCK_LEAVING_MS = 8_000;
/** An hour without touching the editor stops the heartbeats: a forgotten tab leaves nobody out. */
export const EDIT_LOCK_IDLE_MS = 60 * 60_000;

/** The code of a save refused because the page no longer holds the lock. */
export const EDIT_LOCKED_CODE = "EDIT_LOCKED";
/** The opening of the page that sends a request. */
export const EDIT_TAB_HEADER = "x-valuaxis-pestana";

export type EditLockHolder = {
  name: string;
  /** ISO: since when they are inside. */
  since: string;
  /** The same person who asks, in another tab or computer. */
  sameUser: boolean;
  /** «Chrome en Windows»; empty when unknown. */
  device: string;
};

export type EditLockAnswer =
  /** Inside. `changed`: somebody else was inside since this page last was, so what it shows may be old. */
  | { state: "inside"; since: string; changed: boolean }
  /** Somebody else is inside, or the same person elsewhere. */
  | { state: "taken"; holder: EditLockHolder }
  /** An administrator let it go from this page. */
  | { state: "released"; by: string }
  /** Concluded, in the trash or not the firm's: there is nothing to edit. */
  | { state: "closed" };

const tab = z.string().trim().min(4).max(60);

export const editLockRequestSchema = z.discriminatedUnion("action", [
  /** Opening the editor. `previous`: this same tab before its reload. */
  z.object({ action: z.literal("entrar"), tab, previous: tab.nullish() }).strict(),
  /** «Continuar aquí»: the same person, taking it from their other tab or computer. */
  z.object({ action: z.literal("continuar"), tab }).strict(),
  z.object({ action: z.literal("latir"), tab }).strict(),
  /** `leaving`: the page is going away and may be a reload; without it, the editor was left. */
  z.object({ action: z.literal("salir"), tab, leaving: z.boolean().optional() }).strict(),
  /** An administrator lets it go, whoever is inside. */
  z.object({ action: z.literal("liberar"), tab }).strict(),
]);

export type EditLockRequest = z.infer<typeof editLockRequestSchema>;

const OBJECT_NAME: Record<EditLockObject, string> = { AVALUO: "este avalúo", PLANTILLA: "esta plantilla" };

/** «hoy a las 10:52 a.m.», «el 30 de noviembre a las 6:05 p.m.», in Mexico City. */
export function lockMoment(iso: string, now = new Date()): string {
  const at = new Date(iso);
  const zone = { timeZone: "America/Mexico_City" } as const;
  const hour = at.toLocaleTimeString("es-MX", { hour: "numeric", minute: "2-digit", ...zone });
  const day = (date: Date) => date.toLocaleDateString("es-MX", zone);
  return day(at) === day(now) ? `hoy a las ${hour}` : `el ${at.toLocaleDateString("es-MX", { day: "numeric", month: "long", ...zone })} a las ${hour}`;
}

export function deniedTitle(object: EditLockObject, holder: EditLockHolder): string {
  return holder.sameUser
    ? `Ya tienes abierto ${OBJECT_NAME[object]} en otra pestaña o equipo`
    : `Acceso denegado: otro usuario está dentro de ${OBJECT_NAME[object]} en este momento`;
}

/** A sentence ended once: «… 6:05 p.m.», never «p.m..». */
const sentence = (text: string) => (text.endsWith(".") ? text : `${text}.`);

/** What a save refused by the lock says. */
export function refusalText(object: EditLockObject, holder: EditLockHolder, now = new Date()): string {
  return sentence(holder.sameUser
    ? `No se hizo el cambio: continuaste ${OBJECT_NAME[object]} en otra pestaña o equipo ${lockMoment(holder.since, now)}`
    : `No se hizo el cambio: ${holder.name || "otro usuario"} está dentro de ${OBJECT_NAME[object]} desde ${lockMoment(holder.since, now)}`);
}

/** «Chrome en Windows» from the browser's own name for itself; empty when it is none of the usual ones. */
export function deviceName(userAgent: string | null): string {
  const agent = userAgent ?? "";
  const browser = /Edg\//.test(agent) ? "Edge" : /OPR\//.test(agent) ? "Opera" : /Firefox\//.test(agent) ? "Firefox" : /Chrome\//.test(agent) ? "Chrome" : /Safari\//.test(agent) ? "Safari" : "";
  const system = /iPhone|iPad/.test(agent) ? "iOS" : /Android/.test(agent) ? "Android" : /Windows/.test(agent) ? "Windows" : /Mac OS X/.test(agent) ? "Mac" : /Linux/.test(agent) ? "Linux" : "";
  return [browser, system].filter(Boolean).join(" en ");
}
