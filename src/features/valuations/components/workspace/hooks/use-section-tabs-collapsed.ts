import { useCallback, useSyncExternalStore } from "react";

import {
  readSectionTabsCollapsed,
  SECTION_TABS_COLLAPSED_EVENT,
  SECTION_TABS_COLLAPSED_KEY,
  writeSectionTabsCollapsed,
} from "../model/section-tabs-preference";

// The choice of this page, so the arrow works even where storage fails; a
// change made in another tab of the editor (the `storage` event) wins over it.
let pageChoice: boolean | null = null;

const browserStorage = () => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

function subscribe(onChange: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key !== null && event.key !== SECTION_TABS_COLLAPSED_KEY) return;
    pageChoice = null;
    onChange();
  };
  window.addEventListener(SECTION_TABS_COLLAPSED_EVENT, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(SECTION_TABS_COLLAPSED_EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
}

const getSnapshot = () => pageChoice ?? readSectionTabsCollapsed(browserStorage());
// The server and the hydration render show the tabs; the stored choice follows at once.
const getServerSnapshot = () => false;

/** Whether the section tabs are folded, remembered in this browser, and the way to fold or unfold them. */
export function useSectionTabsCollapsed(): [boolean, (collapsed: boolean) => void] {
  const collapsed = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const setCollapsed = useCallback((next: boolean) => {
    pageChoice = next;
    writeSectionTabsCollapsed(browserStorage(), next);
    window.dispatchEvent(new Event(SECTION_TABS_COLLAPSED_EVENT));
  }, []);
  return [collapsed, setCollapsed];
}
