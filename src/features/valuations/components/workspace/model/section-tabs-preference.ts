/**
 * Whether the section tabs are folded to one thin row (Álvaro, 16 Dec 2026:
 * «una flechita que oculte las pestañas… ocupan mucho espacio de la
 * pantalla»). Kept in this browser, like the view mode and the split, so the
 * editor opens again as he left it; without storage they show, as always.
 */
export const SECTION_TABS_COLLAPSED_KEY = "valuaxis:pestanas-plegadas";
/** Tells the other editors open in this window that the choice changed. */
export const SECTION_TABS_COLLAPSED_EVENT = "valuaxis:pestanas-plegadas";

type PreferenceStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** Only "1" folds them: anything else (nothing stored, an old value) shows them. */
export function readSectionTabsCollapsed(storage: PreferenceStorage | null | undefined): boolean {
  try {
    return storage?.getItem(SECTION_TABS_COLLAPSED_KEY) === "1";
  } catch {
    return false;
  }
}

/** Only the folded choice is stored: showing them is the default and leaves nothing behind. */
export function writeSectionTabsCollapsed(storage: PreferenceStorage | null | undefined, collapsed: boolean) {
  try {
    if (collapsed) storage?.setItem(SECTION_TABS_COLLAPSED_KEY, "1");
    else storage?.removeItem(SECTION_TABS_COLLAPSED_KEY);
  } catch {
    // A private window or storage full: the choice lasts until the page is reloaded.
  }
}
