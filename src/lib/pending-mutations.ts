/**
 * The requests that change something on the server (POST, PUT, PATCH,
 * DELETE) still on their way. The calculation panels save on their own (a
 * comparable, a factor, the settings): leaving the editor while one of them
 * travels loses it, so the editor asks first (video 8.12, 10:32: «salí y no
 * me preguntó si quería guardar cambios»).
 */

let pending = 0;
/** Of those, the ones that save the valuation's calculations (isValuationSave), and when the last one was accepted. */
let saving = 0;
let savedAt: number | null = null;
const listeners = new Set<() => void>();

const notify = () => {
  for (const listener of listeners) listener();
};

const isMutation = (method: string | undefined) => Boolean(method) && method?.toUpperCase() !== "GET" && method?.toUpperCase() !== "HEAD";

const VALUATION_SAVE = /^\/avaluos\/[^/]+\/(mercado|costos|ingresos|conclusion|estadistico|maquinaria|construcciones|calculo|ubicacion|caratula|datos|info-terreno)(\/|\?|$)/;
/** A search or a question travels as a POST too, and saves nothing. */
const ASKS = /\/(duplicados|buscar-ia)(\/|\?|$)/;

/**
 * Whether the request saves part of the valuation on its own (a factor, a
 * comparable, the settings of a calculation): the editor says «Guardando…»
 * and «Guardado» for it as for the document (video 8.16, 27:44: «ya no se
 * pinta… no sabía que ya hice una modificación»).
 */
export const isValuationSave = (url: string | undefined) => Boolean(url) && VALUATION_SAVE.test(url!) && !ASKS.test(url!);

/** Counts the request while it travels, when it changes something. */
export function trackMutation<T>(method: string | undefined, run: () => Promise<T>, url?: string): Promise<T> {
  if (!isMutation(method)) return run();
  const saves = isValuationSave(url);
  pending += 1;
  if (saves) saving += 1;
  notify();
  return run().then((result) => {
    if (saves && (result as { ok?: boolean } | undefined)?.ok !== false) savedAt = Date.now();
    return result;
  }).finally(() => {
    pending -= 1;
    if (saves) saving -= 1;
    notify();
  });
}

/** How many saves of the valuation's calculations are on their way. */
export const pendingSaves = () => saving;

/** When the last save of a calculation was accepted (ms); null before any. */
export const lastMutationSavedAt = () => savedAt;

export const pendingMutations = () => pending;

export function subscribePendingMutations(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Resolves once nothing is on its way any more (at once when nothing is). */
export function pendingMutationsSettled(): Promise<void> {
  if (pending === 0) return Promise.resolve();
  return new Promise((resolve) => {
    const unsubscribe = subscribePendingMutations(() => {
      if (pending > 0) return;
      unsubscribe();
      resolve();
    });
  });
}
