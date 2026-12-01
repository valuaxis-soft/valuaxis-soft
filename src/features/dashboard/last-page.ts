/**
 * Where the appraiser was before opening the editor, so its back arrow
 * returns there (FAL-44: it always went to the dashboard, also from the list
 * of valuations with its filters). Kept per tab; a page of the app that shows
 * the top bar is one to return to.
 */
const KEY = "valuaxis:ultima-pagina";

/** The pages the arrow goes back to; a dictamen and the editor itself are not. */
const RETURN_PAGES = /^\/(dashboard|avaluos|comparables(\/[^/?#]+)?|organizacion(\/[a-z]+)?|notificaciones|cuenta|soporte)(\?[^#]*)?$/;

/** The page, if it is one to return to: never another site nor a page the app does not have. */
export function returnPageOf(href: string | null | undefined): string | null {
  if (!href || href.length > 2000 || /[\s\\]/.test(href)) return null;
  return RETURN_PAGES.test(href) ? href : null;
}

const NAMES: Array<[RegExp, string]> = [
  [/^\/avaluos/, "Volver a Avalúos"],
  [/^\/comparables/, "Volver a Comparables"],
  [/^\/organizacion\/plantillas/, "Volver a Plantillas"],
  [/^\/organizacion/, "Volver al despacho"],
  [/^\/notificaciones/, "Volver a Notificaciones"],
  [/^\/cuenta/, "Volver a Mi cuenta"],
  [/^\/soporte/, "Volver a Soporte"],
];

/** What the arrow says it does. */
export const returnPageLabel = (href: string) => NAMES.find(([path]) => path.test(href))?.[1] ?? "Volver al dashboard";

export function rememberPage(href: string) {
  const page = returnPageOf(href);
  if (!page) return;
  try {
    window.sessionStorage.setItem(KEY, page);
  } catch {
    // A full or blocked storage: the arrow goes to the dashboard, as before.
  }
}

export function lastPage(): string | null {
  try {
    return returnPageOf(window.sessionStorage.getItem(KEY));
  } catch {
    return null;
  }
}
