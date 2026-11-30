"use client";

import { leaveIntercepted } from "@/features/valuations/components/workspace/model/navigation-guard";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import type { LucideIcon } from "lucide-react";
import { CornerDownLeft, FileText, Keyboard, Plus, Search } from "lucide-react";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { useCallback, useContext, useEffect, useEffectEvent, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";

import { POPUP_OVERLAY_CLASS, POPUP_SURFACE_CLASS, POPUP_TITLE_CLASS } from "@/components/ui/dialog";
import { NAV_ICONS } from "@/features/dashboard/components/nav-icons";
import { NEW_VALUATION_HREF, type AppNavigation, type NavItem } from "@/features/dashboard/navigation";
import { SHORTCUT_QUIET_MS, createShortcutReader, isEditorPath, isTypingTarget, type ShortcutMatch } from "@/features/dashboard/shortcut-reader";
import type { ValuationSearchHit } from "@/features/valuations/repositories/valuation-list.repository";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/utils";

/** Any component can open the palette: window.dispatchEvent(new CustomEvent(OPEN_COMMAND_PALETTE_EVENT, { detail: { mode } })). */
export const OPEN_COMMAND_PALETTE_EVENT = "valuaxis:open-command-palette";

type PaletteMode = "commands" | "shortcuts";

type Command = {
  id: string;
  group: string;
  label: string;
  hint?: string;
  icon: LucideIcon;
  keys?: string[];
  run: () => void;
};

/** Lowercase without accents, so "avaluos" finds "Avalúos". */
const fold = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

const subscribeNothing = () => () => {};
/** "⌘" on Apple devices, "Ctrl" elsewhere; the server and the first render say "Ctrl". */
function useModifierLabel() {
  return useSyncExternalStore(
    subscribeNothing,
    () => (/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl"),
    () => "Ctrl",
  );
}

export function openCommandPalette(mode: PaletteMode = "commands") {
  window.dispatchEvent(new CustomEvent(OPEN_COMMAND_PALETTE_EVENT, { detail: { mode } }));
}

/** The "Buscar o ir a…" button of the top bar. */
export function CommandPaletteTrigger({ className }: { className?: string }) {
  const modifier = useModifierLabel();
  return (
    <button
      type="button"
      onClick={() => openCommandPalette()}
      aria-label="Buscar o ir a… (atajo: Ctrl o ⌘ más K)"
      aria-keyshortcuts="Control+K Meta+K"
      className={cn(
        "group inline-flex h-11 items-center gap-2 rounded-lg border border-border bg-background px-3 text-sm text-muted-foreground transition-colors duration-150 outline-none hover:border-ring/40 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 lg:h-9",
        className,
      )}
    >
      <Search className="size-4 shrink-0" aria-hidden="true" />
      <span className="hidden xl:inline">Buscar o ir a…</span>
      <kbd className="ml-auto hidden rounded border border-border bg-muted px-1.5 font-sans text-[11px] font-medium text-muted-foreground xl:inline">
        {modifier} K
      </kbd>
    </button>
  );
}

const SHORTCUTS: Array<{ keys: string[]; label: string }> = [
  { keys: ["Ctrl/⌘", "K"], label: "Abrir buscar o ir a…" },
  { keys: ["/"], label: "Buscar en la página (o abrir este cuadro)" },
  { keys: ["N"], label: "Nuevo avalúo" },
  { keys: ["G", "I"], label: "Ir a Inicio" },
  { keys: ["G", "A"], label: "Ir a Avalúos" },
  { keys: ["G", "C"], label: "Ir a Comparables" },
  { keys: ["G", "P"], label: "Ir a Plantillas" },
  { keys: ["G", "E"], label: "Ir a Equipo" },
  { keys: ["G", "D"], label: "Ir a Datos del despacho" },
  { keys: ["G", "F"], label: "Ir a Plan y facturación" },
  { keys: ["G", "M"], label: "Ir a Mi cuenta" },
  { keys: ["?"], label: "Ver estos atajos" },
];

/** How long the typing rests before the valuations are looked for. */
const SEARCH_DELAY_MS = 180;

/** The valuations that match what is typed (FAL-26); the ones of an earlier text never show for another. */
function useValuationSearch(text: string): { hits: ValuationSearchHit[]; searching: boolean } {
  const wanted = text.length >= 2 ? text : "";
  const [found, setFound] = useState<{ text: string; hits: ValuationSearchHit[] }>({ text: "", hits: [] });
  useEffect(() => {
    if (!wanted) return;
    let current = true;
    const timer = window.setTimeout(() => {
      api.valuations.search(wanted)
        .then((hits) => { if (current) setFound({ text: wanted, hits }); })
        // Without an answer the palette offers the search in the list, as always.
        .catch(() => { if (current) setFound({ text: wanted, hits: [] }); });
    }, SEARCH_DELAY_MS);
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [wanted]);
  const answered = found.text === wanted;
  return { hits: wanted && answered ? found.hits : [], searching: Boolean(wanted) && !answered };
}

/** The valuations found, as the palette lists them. */
export function valuationCommands(hits: readonly ValuationSearchHit[], go: (href: string) => void): Command[] {
  return hits.map((hit) => ({
    id: `valuation-${hit.id}`,
    group: "Avalúos",
    label: [hit.folio, hit.title].filter(Boolean).join(" · "),
    hint: [hit.client, hit.location].filter(Boolean).join(" · ") || undefined,
    icon: FileText,
    run: () => go(`/workspace?id=${hit.id}`),
  }));
}

/**
 * "Buscar o ir a…": a command palette (Ctrl/⌘ K) with the destinations the
 * person can open, "Nuevo avalúo", the theme and a search in avalúos or
 * comparables; plus the keyboard shortcuts of the private area. Shortcuts never
 * fire while typing (in a field or out of it: shortcut-reader.ts), in the
 * editor or with another dialog open.
 */
export function CommandPalette({ navigation }: { navigation: AppNavigation }) {
  // Rendered inside the app the router navigates; in a static render, the page does.
  const router = useContext(AppRouterContext);
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<PaletteMode>("commands");
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const openRef = useRef(open);
  useEffect(() => {
    openRef.current = open;
  }, [open]);

  const destinations = useMemo<NavItem[]>(
    () => [...navigation.primary, ...navigation.organization, navigation.account],
    [navigation],
  );

  const show = useCallback((nextMode: PaletteMode) => {
    setMode(nextMode);
    setQuery("");
    setActive(0);
    setOpen(true);
  }, []);

  const go = useCallback(
    (href: string) => {
      setOpen(false);
      // An open editor with work to save asks first («¿Deseas guardar antes de salir?»).
      if (leaveIntercepted(href)) return;
      if (router) router.push(href);
      else window.location.assign(href);
    },
    [router],
  );

  useEffect(() => {
    const reader = createShortcutReader({
      goKeys: new Set(destinations.flatMap((item) => item.shortcut ?? [])),
      canCreate: navigation.canCreateValuation,
    });
    let waiting: number | undefined;
    const runShortcut = (match: ShortcutMatch) => {
      if (match.kind === "help") show("shortcuts");
      else if (match.kind === "new") go(NEW_VALUATION_HREF);
      else if (match.kind === "go") {
        const target = destinations.find((item) => item.shortcut === match.key);
        if (target) go(target.href);
      } else {
        const search = document.querySelector<HTMLInputElement>("[data-page-search]");
        if (search) {
          search.focus();
          search.select();
        } else show("commands");
      }
    };
    /** A letter only means something out of the fields, the dialogs and the editor. */
    const takesLetters = (target: EventTarget | null) => !isTypingTarget(target) && !isEditorPath(window.location.pathname)
      && !document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]');
    const onKeyDown = (event: KeyboardEvent) => {
      window.clearTimeout(waiting);
      if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (openRef.current) setOpen(false);
        else show("commands");
        return;
      }
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || event.repeat || !takesLetters(event.target)) {
        reader.reset();
        return;
      }
      const now = Date.now();
      const read = reader.read(event.key, now);
      if (!read) return;
      event.preventDefault();
      if (read.at <= now) {
        runShortcut(read.match);
        return;
      }
      // Alone for a moment, it is a shortcut; followed by another key, it was text.
      waiting = window.setTimeout(() => {
        if (takesLetters(document.activeElement)) runShortcut(read.match);
      }, SHORTCUT_QUIET_MS);
    };
    const onOpen = (event: Event) => show((event as CustomEvent<{ mode?: PaletteMode }>).detail?.mode ?? "commands");
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener(OPEN_COMMAND_PALETTE_EVENT, onOpen);
    return () => {
      window.clearTimeout(waiting);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener(OPEN_COMMAND_PALETTE_EVENT, onOpen);
    };
  }, [destinations, go, navigation.canCreateValuation, show]);

  const searchesValuations = destinations.some((item) => item.key === "avaluos");
  const text = query.trim();
  const { hits, searching } = useValuationSearch(open && mode === "commands" && searchesValuations ? text : "");
  const foundValuations = useMemo(() => valuationCommands(hits, go), [go, hits]);
  // The folio typed goes first, so Enter opens it; a word that a title happens to contain, after the places it names.
  const folioFound = hits.some((hit) => fold(hit.folio).includes(fold(text)));

  const commands = useMemo<Command[]>(() => {
    const list: Command[] = [];
    if (navigation.canCreateValuation) {
      list.push({ id: "new", group: "Acciones", label: "Nuevo avalúo", hint: "Empieza un avalúo desde una plantilla", icon: Plus, keys: ["N"], run: () => go(NEW_VALUATION_HREF) });
    }
    list.push({ id: "shortcuts", group: "Acciones", label: "Ver atajos de teclado", icon: Keyboard, keys: ["?"], run: () => show("shortcuts") });
    for (const item of destinations) {
      list.push({
        id: item.key,
        group: "Ir a",
        label: item.label,
        hint: item.description,
        icon: NAV_ICONS[item.key],
        keys: item.shortcut ? ["G", item.shortcut.toUpperCase()] : undefined,
        run: () => go(item.href),
      });
    }

    const needle = fold(text);
    const matches = needle ? list.filter((command) => fold(`${command.label} ${command.hint ?? ""}`).includes(needle)) : list;
    if (folioFound) matches.unshift(...foundValuations);
    else matches.push(...foundValuations);
    if (text && searchesValuations) {
      matches.push({
        id: "search-valuations",
        group: "Buscar",
        label: `Buscar «${text}» en avalúos`,
        hint: "Por folio, título o cliente",
        icon: Search,
        run: () => go(`/avaluos?q=${encodeURIComponent(text)}`),
      });
      matches.push({
        id: "search-comparables",
        group: "Buscar",
        label: `Buscar «${text}» en comparables`,
        hint: "Por ubicación, uso, fuente, número, liga o ID del anuncio",
        icon: Search,
        run: () => go(`/comparables?q=${encodeURIComponent(text)}`),
      });
    }
    return matches;
  }, [destinations, folioFound, foundValuations, go, navigation.canCreateValuation, searchesValuations, show, text]);

  const [runWhenFound, setRunWhenFound] = useState<string | null>(null);
  const runFirst = useEffectEvent(() => {
    setRunWhenFound(null);
    if (open) commands[0]?.run();
  });
  useEffect(() => {
    if (runWhenFound === null || runWhenFound !== text || searching) return;
    const timer = window.setTimeout(runFirst, 0);
    return () => window.clearTimeout(timer);
  }, [runWhenFound, searching, text]);

  const activeIndex = Math.min(active, Math.max(commands.length - 1, 0));
  const optionId = (index: number) => `${listId}-option-${index}`;

  const onInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((activeIndex + 1) % Math.max(commands.length, 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((activeIndex - 1 + commands.length) % Math.max(commands.length, 1));
    } else if (event.key === "Enter") {
      event.preventDefault();
      // A folio typed and Enter at once: its valuation opens as soon as it is found.
      if (searching && active === 0 && (/\d/.test(text) || commands[0]?.group === "Buscar")) setRunWhenFound(text);
      else commands[activeIndex]?.run();
    }
  };

  return (
    <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop className={cn("fixed inset-0 z-50 transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0 motion-reduce:transition-none", POPUP_OVERLAY_CLASS)} />
        <DialogPrimitive.Popup
          initialFocus={mode === "commands" ? inputRef : true}
          className={cn("fixed top-[10dvh] left-1/2 z-50 flex max-h-[80dvh] w-[calc(100vw-2rem)] max-w-xl -translate-x-1/2 flex-col overflow-hidden pt-1 outline-none transition-[opacity,scale] duration-200 ease-out data-ending-style:scale-[0.98] data-ending-style:opacity-0 data-starting-style:scale-[0.98] data-starting-style:opacity-0 motion-reduce:transition-none", POPUP_SURFACE_CLASS)}
        >
          {mode === "shortcuts" ? (
            <div className="grid gap-4 p-5">
              <div>
                <DialogPrimitive.Title className={POPUP_TITLE_CLASS}>Atajos de teclado</DialogPrimitive.Title>
                <DialogPrimitive.Description className="mt-1 text-sm text-muted-foreground">
                  Funcionan fuera de los campos de texto y del editor de avalúos, con la letra sola. «G» y luego la letra, una tras otra.
                </DialogPrimitive.Description>
              </div>
              <dl className="grid gap-1">
                {SHORTCUTS.map((shortcut) => (
                  <div key={shortcut.label} className="flex items-center justify-between gap-4 rounded-md px-2 py-1.5 text-sm odd:bg-muted/50">
                    <dt>{shortcut.label}</dt>
                    <dd className="flex shrink-0 gap-1">
                      {shortcut.keys.map((key) => (
                        <kbd key={key} className="min-w-6 rounded border border-border bg-background px-1.5 text-center font-sans text-xs font-medium">
                          {key}
                        </kbd>
                      ))}
                    </dd>
                  </div>
                ))}
              </dl>
              <div className="flex justify-end">
                <DialogPrimitive.Close className="inline-flex h-11 items-center rounded-lg border border-border px-4 text-sm font-medium transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none sm:h-9">
                  Listo
                </DialogPrimitive.Close>
              </div>
            </div>
          ) : (
            <>
              <DialogPrimitive.Title className="sr-only">Buscar o ir a</DialogPrimitive.Title>
              <div className="flex items-center gap-2 border-b border-border px-4">
                <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <input
                  ref={inputRef}
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    setActive(0);
                  }}
                  onKeyDown={onInputKeyDown}
                  role="combobox"
                  aria-expanded="true"
                  aria-controls={listId}
                  aria-activedescendant={commands.length ? optionId(activeIndex) : undefined}
                  aria-autocomplete="list"
                  aria-label="Escribe a dónde quieres ir o qué buscar"
                  placeholder="Escribe a dónde ir o un folio, cliente, colonia…"
                  className="h-14 w-full bg-transparent text-base outline-none placeholder:text-muted-foreground sm:text-sm"
                  maxLength={500}
                />
              </div>
              <div id={listId} role="listbox" aria-label="Resultados" className="min-h-0 flex-1 overflow-y-auto p-2">
                {commands.length === 0 ? (
                  <p className="px-3 py-8 text-center text-sm text-muted-foreground">No encontramos nada con eso. Prueba con otra palabra.</p>
                ) : (
                  commands.map((command, index) => {
                    const heading = index === 0 || commands[index - 1].group !== command.group ? command.group : null;
                    const Icon = command.icon;
                    const selected = index === activeIndex;
                    return (
                      <div key={command.id} role="presentation">
                        {heading ? (
                          <p role="presentation" className="px-3 pt-3 pb-1 text-xs font-medium text-muted-foreground first:pt-1">
                            {heading}
                          </p>
                        ) : null}
                        <div
                          id={optionId(index)}
                          role="option"
                          aria-selected={selected}
                          onMouseMove={() => setActive(index)}
                          onClick={() => command.run()}
                          className={cn(
                            "flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors duration-100",
                            selected ? "bg-accent text-accent-foreground" : "text-foreground/90",
                          )}
                        >
                          <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-md border border-border bg-background", selected && "border-brand/30 bg-card text-brand")}>
                            <Icon className="size-4" aria-hidden="true" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-medium">{command.label}</span>
                            {command.hint ? <span className="block truncate text-xs text-muted-foreground">{command.hint}</span> : null}
                          </span>
                          {command.keys ? (
                            <span className="hidden shrink-0 gap-1 sm:flex" aria-hidden="true">
                              {command.keys.map((key) => (
                                <kbd key={key} className="min-w-5 rounded border border-border bg-background px-1 text-center font-sans text-[11px] text-muted-foreground">
                                  {key}
                                </kbd>
                              ))}
                            </span>
                          ) : selected ? (
                            <CornerDownLeft className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                          ) : null}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
              <div className="hidden items-center gap-4 border-t border-border px-4 py-2 text-xs text-muted-foreground sm:flex">
                <span>↑ ↓ para moverte</span>
                <span>Enter para abrir</span>
                <span>Esc para cerrar</span>
              </div>
            </>
          )}
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
