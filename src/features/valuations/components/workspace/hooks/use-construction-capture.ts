import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { api, SessionExpiredError } from "@/lib/api-client";
import {
  asCaptureTable,
  asLinkedCaptureTable,
  captureChoices,
  captureOf,
  captureReadable,
  captureScopeOf,
  captureSectionsOf,
  conservationCells,
  conservationCostOf,
  conservationTablesOf,
  findCaptureTable,
  installationsTableToLink,
  isCaptureMarked,
  isCaptureUnlinked,
  linkableTablesAcross,
  normalizeCapture,
  readCapture,
  sameItems,
  serverItems,
  syncedFromTable,
  typesTableToLink,
  withCaptureLinked,
  withCaptureSections,
  withCaptureTables,
  withConservationTexts,
  withConstructionTables,
  withCostConservation,
  withLinkedCaptureTable,
  type CaptureKind,
  type CaptureScope,
  type ConservationCell,
  type InstallationItem,
  type SyncedItem,
  type TypeItem,
} from "@/features/valuations/calculation/construction-capture";
import {
  conservationCriterionOfColumns,
  costColumnsOf,
  costInputOf,
  effectiveConservation,
  emptyConstructionCost,
  emptyInstallation,
  readConservationWord,
  type ConservationPick,
  type ConstructionCostDto,
  type CostCalculationDto,
  type InstallationDto,
} from "@/features/valuations/calculation/cost-types";
import type { AppSection, TableContent } from "@/features/valuations/model";
import type { ConstructionCaptureContextValue } from "../../editor/construction-capture-table";

const refKey = (ref: string) => ref.trim().toLowerCase();
const KINDS: CaptureKind[] = ["types", "installations"];

/** The capture table of a kind wherever it is in the valuation (video 10.2, 09:41: by the table, not by the section). */
function captureTableIn(sections: AppSection[], kind: CaptureKind, scope: CaptureScope = captureScopeOf(sections)): TableContent | null {
  for (const section of captureSectionsOf(sections)) {
    const table = findCaptureTable(section, kind, scope);
    if (table) return table;
  }
  return null;
}

/**
 * The capture tables of the valuation (video 5.3), in whatever section the
 * appraiser keeps them (video 10.2: a land valuation without the
 * construction section has its installations in INFO. TERRENO): the
 * construction types and the special installations are written in their
 * table of the dictamen, and that is what the cost approach takes. What the
 * appraiser writes there is saved a moment later (the types with
 * `/construcciones`, the installations with the cost approach); what the
 * server changed (the cost panel, or on opening) is written back into the
 * table only where it changed (`mergeCapture`). A type taken out of the
 * table and brought back with «Deshacer» comes back with its cost columns.
 */
export function useConstructionCapture({
  canEdit,
  machinery,
  sections,
  valuationId,
  onCostsSaved,
  refreshCosts,
  updateCaptureSections,
}: {
  canEdit: boolean;
  machinery: boolean;
  sections: AppSection[];
  valuationId: string | null;
  /** The cost approach the server saved: its pages and the conclusion follow. */
  onCostsSaved: (calculation: CostCalculationDto) => void;
  /** Reads the cost approach again and writes it in the document (after a type is saved). */
  refreshCosts: () => Promise<void>;
  /** Changes the sections that may hold the capture tables (each with `change`), as one step of the document's history. */
  updateCaptureSections: (change: (section: AppSection) => AppSection) => void;
}) {
  const active = canEdit && !machinery && Boolean(valuationId);
  // What the server held the last time each table and the server agreed; null until the first reading.
  const synced = useRef<Record<CaptureKind, SyncedItem[] | null>>({ types: null, installations: null });
  const costsRef = useRef<CostCalculationDto | null>(null);
  const [costs, setCosts] = useState<CostCalculationDto | null>(null);
  // Linked (or unlinked) while the cost panel is open: it reads the approach again (its key in the workspace).
  const [linkedRevision, setLinkedRevision] = useState(0);
  const sectionsRef = useRef(sections);
  useEffect(() => {
    sectionsRef.current = sections;
  });
  const saving = useRef(0);
  // What the server refused, by kind: it is not sent again until the table changes.
  const refused = useRef<Record<CaptureKind, string | null>>({ types: null, installations: null });
  const refusedBefore = (kind: CaptureKind, items: Array<{ item: unknown }>) => {
    const text = JSON.stringify(items.map(({ item }) => item));
    if (refused.current[kind] === text) return { skip: true, text };
    return { skip: false, text };
  };
  const queue = useRef<Promise<void>>(Promise.resolve());
  // The conservation of each row the last time the table and the cost approach were one, by table and row.
  const conservationSeen = useRef(new Map<string, string>());
  // The cost columns of what was taken out of the table, by reference, to bring them back with it.
  const removedConstructions = useRef(new Map<string, ConstructionCostDto>());
  const removedInstallations = useRef(new Map<string, InstallationDto>());

  useEffect(() => {
    synced.current = { types: null, installations: null };
    costsRef.current = null;
    conservationSeen.current.clear();
    removedConstructions.current.clear();
    removedInstallations.current.clear();
  }, [valuationId]);

  /**
   * The sections following the cost calculation the server holds: called
   * while the document takes it. A table saved before becomes the capture;
   * while a save is on its way only the figures of the system are written.
   */
  const withCostCapture = (sections: AppSection[], calculation: CostCalculationDto): AppSection[] => {
    const previous = costsRef.current;
    costsRef.current = calculation;
    setCosts(calculation);
    if (!active) return sections;
    const scope = captureScopeOf(sections);
    const tables = withCaptureTablesOf(sections, calculation, scope);
    // The conservation, by its name, one with the cost approach in every table that lists the types or the installations.
    const pending = (cell: ConservationCell) => {
      const seen = conservationSeen.current.get(conservationKey(cell));
      return seen !== undefined && seen !== cell.text;
    };
    const next = withCaptureSections(tables, (section) => withCostConservation(section, calculation, previous, pending, scope));
    for (const cell of conservationCellsOf(next)) if (!pending(cell)) conservationSeen.current.set(conservationKey(cell), cell.text);
    return next;
  };

  const withCaptureTablesOf = (sections: AppSection[], calculation: CostCalculationDto, scope: CaptureScope): AppSection[] => {
    if (saving.current > 0) {
      return withCaptureSections(sections, (section) => withCaptureTables(section, (table) => {
        const converted = asCaptureTable(table, calculation);
        return converted !== table ? converted : normalizeCapture(table, calculation);
      }, scope));
    }
    const next = withCaptureSections(sections, (section) => withConstructionTables(section, calculation, synced.current, scope));
    for (const kind of KINDS) {
      const table = captureTableIn(next, kind, scope);
      synced.current[kind] = table && !isCaptureUnlinked(table) ? syncedFromTable(table, serverItems(kind, calculation), synced.current[kind]) : null;
    }
    return next;
  };

  const reportError = (error: unknown, what: string) => {
    toast.error(error instanceof SessionExpiredError
      ? "Tu sesión expiró. Vuelve a iniciar sesión."
      : `${error instanceof Error ? error.message : "Error desconocido."} No se guardaron ${what}: corrige lo escrito en la tabla.`);
  };

  const saveTypes = async (id: string, sections: AppSection[]) => {
    const table = captureTableIn(sections, "types");
    const previous = synced.current.types;
    if (!table || !isCaptureMarked(table) || !previous) return;
    // A table whose reference column can no longer be found is not read as empty: that would delete every type.
    if (!captureReadable(table, "types")) return;
    const items = readCapture(table, "types", previous);
    if (sameItems(items, previous)) return;
    const attempt = refusedBefore("types", items);
    if (attempt.skip) return;
    const kept = new Set(items.map((entry) => refKey(entry.item.ref)));
    // What is taken out keeps its cost columns here, to come back with «Deshacer».
    for (const entry of previous) {
      const cost = costsRef.current?.constructions.find((row) => refKey(row.ref) === refKey(entry.item.ref));
      if (!kept.has(refKey(entry.item.ref)) && cost) removedConstructions.current.set(refKey(cost.ref), cost);
    }
    const restore = items.filter((entry) => entry.id === undefined && removedConstructions.current.has(refKey(entry.item.ref)));
    saving.current += 1;
    try {
      const saved = await api.constructionTypes.save(id, { types: items.map(({ id: typeId, item }) => ({ ...(typeId === undefined ? {} : { id: typeId }), ...(item as TypeItem) })) });
      // What was sent is what both hold; the server's figures (rounded, for one) are written back by the merge.
      synced.current.types = items.map((entry, index) => ({ rowId: entry.rowId, ...(saved.types[index]?.id === undefined ? {} : { id: saved.types[index].id }), item: entry.item }));
      refused.current.types = null;
    } catch (error) {
      refused.current.types = attempt.text;
      reportError(error, "los tipos de construcción");
    } finally {
      saving.current -= 1;
    }
    await refreshCosts();
    if (restore.length) await restoreConstructionCosts(id, restore.map((entry) => entry.item.ref));
  };

  /** The cost columns of the types brought back, as they were when they were taken out. */
  const restoreConstructionCosts = async (id: string, refs: string[]) => {
    const current = costsRef.current;
    if (!current?.configured) return;
    const input = costInputOf(current);
    const back = refs.flatMap((ref) => {
      const cost = removedConstructions.current.get(refKey(ref));
      removedConstructions.current.delete(refKey(ref));
      return cost && !input.constructions.some((row) => refKey(row.ref) === refKey(ref)) ? [{ ...costOnly(cost), ref }] : [];
    });
    if (!back.length) return;
    const columns = costColumnsOf(current.columns);
    const excludedTypes = (columns.excludedTypes ?? []).filter((ref) => !back.some((row) => refKey(row.ref) === refKey(ref)));
    try {
      onCostsSaved(await api.costs.save(id, { ...input, constructions: [...input.constructions, ...back], columns: { ...columns, excludedTypes } }));
    } catch (error) {
      reportError(error, "las columnas de costo de los tipos");
    }
  };

  const saveInstallations = async (id: string, sections: AppSection[]) => {
    const table = captureTableIn(sections, "installations");
    const previous = synced.current.installations;
    const current = costsRef.current;
    if (!table || !isCaptureMarked(table) || isCaptureUnlinked(table) || !previous || !current) return;
    if (!captureReadable(table, "installations")) return;
    const items = readCapture(table, "installations", previous);
    if (sameItems(items, previous)) return;
    const attempt = refusedBefore("installations", items);
    if (attempt.skip) return;
    const byRef = new Map(current.installations.map((row, index) => [refKey(row.ref), { row, index }]));
    const previousRef = new Map(previous.flatMap((entry) => (entry.rowId ? [[entry.rowId, entry.item.ref] as const] : [])));
    const sources: (number | null)[] = [];
    const installations = items.map(({ rowId, item }, index): InstallationDto => {
      const source = byRef.get(refKey(previousRef.get(rowId) ?? item.ref)) ?? byRef.get(refKey(item.ref));
      sources.push(source?.index ?? null);
      const base = source?.row ?? removedInstallations.current.get(refKey(item.ref)) ?? emptyInstallation(index);
      return { ...base, ...(item as InstallationItem) };
    });
    // What is taken out keeps its cost columns here, to come back with «Deshacer».
    for (const [index, row] of current.installations.entries()) {
      if (!sources.includes(index)) removedInstallations.current.set(refKey(row.ref), row);
    }
    const input = costInputOf(current);
    saving.current += 1;
    try {
      const next = await api.costs.save(id, {
        ...input,
        installations,
        formulas: installationFormulas(input.formulas ?? {}, current.installations, installations, sources),
      });
      synced.current.installations = items.map((entry) => ({ rowId: entry.rowId, item: entry.item }));
      refused.current.installations = null;
      saving.current -= 1;
      onCostsSaved(next);
    } catch (error) {
      saving.current -= 1;
      refused.current.installations = attempt.text;
      reportError(error, "las instalaciones especiales");
    }
  };

  /** The conservation of some types or installations, saved in the cost approach. */
  const saveConservation = async (id: string, picks: Array<{ kind: CaptureKind; ref: string; pick: ConservationPick }>) => {
    const current = costsRef.current;
    if (!current || !picks.length) return;
    const input = costInputOf(current);
    const pickOf = (kind: CaptureKind, ref: string) => picks.find((item) => item.kind === kind && refKey(item.ref) === refKey(ref))?.pick;
    const excluded = new Set((costColumnsOf(current.columns).excludedTypes ?? []).map(refKey));
    const constructions = input.constructions.map((row) => ({ ...row, ...pickOf("types", row.ref) }));
    // A type the cost approach has not saved yet enters it with its conservation, as it would on its own.
    for (const { kind, ref, pick } of picks) {
      if (kind !== "types" || excluded.has(refKey(ref)) || constructions.some((row) => refKey(row.ref) === refKey(ref))) continue;
      const type = current.types.find((item) => refKey(item.ref) === refKey(ref));
      if (type) constructions.push({ ...emptyConstructionCost(type.ref), ...pick });
    }
    const installations = input.installations.map((row) => ({ ...row, ...pickOf("installations", row.ref) }));
    saving.current += 1;
    try {
      const next = await api.costs.save(id, { ...input, constructions, installations });
      saving.current -= 1;
      onCostsSaved(next);
    } catch (error) {
      saving.current -= 1;
      reportError(error, "el estado de conservación");
    }
  };

  /** What was written (or undone) in the conservation of the tables since they were one with the cost approach. */
  const saveWrittenConservation = async (id: string, sections: AppSection[]) => {
    const current = costsRef.current;
    if (!current) return;
    const columns = costColumnsOf(current.columns);
    const linked = captureScopeOf(sections);
    const picks = conservationCellsOf(sections).flatMap((cell) => {
      const key = conservationKey(cell);
      const seen = conservationSeen.current.get(key);
      const cost = conservationCostOf(cell.kind, cell.ref, current);
      // Written before its row was a type or an installation of the cost approach: it goes as soon as it is one.
      const waiting = linked.has(cell.tableId) && cell.text.trim() !== "" && cost !== undefined && effectiveConservation(cost) === null;
      if (seen === cell.text && !waiting) return [];
      conservationSeen.current.set(key, cell.text);
      if (seen === undefined && !waiting) return [];
      const pick = readConservationWord(cell.text, conservationCriterionOfColumns(cell.kind === "types" ? columns.constructions : columns.installations), cost ?? null);
      // The same factor written another way (0.9 and 0.90) changes nothing; a word that is no state stays the appraiser's.
      if (!pick || (cost && pick.conservation === effectiveConservation(cost) && (pick.conservationState ?? null) === (cost.conservationState ?? null))) return [];
      return [{ kind: cell.kind, ref: cell.ref, pick }];
    });
    await saveConservation(id, picks);
  };

  /** A state picked in the list of a conservation cell: its word in the cell and its factor in the cost approach, at once. */
  const pickConservation = (cell: ConservationCell, pick: ConservationPick) => {
    if (!active || !valuationId) return;
    const id = valuationId;
    const text = pick.conservationState ?? "";
    conservationSeen.current.set(conservationKey(cell), text);
    updateCaptureSections((section) => withConservationTexts(section, [{ tableId: cell.tableId, rowId: cell.rowId, columnId: cell.columnId, text }]));
    queue.current = queue.current.then(() => saveConservation(id, [{ kind: cell.kind, ref: cell.ref, pick }])).catch(() => undefined);
  };

  const save = useEffectEvent(() => {
    if (!active || !valuationId) return;
    const id = valuationId;
    queue.current = queue.current.then(async () => {
      // What the tables hold when its turn comes: the last thing written.
      await saveTypes(id, sectionsRef.current);
      await saveInstallations(id, sectionsRef.current);
      await saveWrittenConservation(id, sectionsRef.current);
    }).catch(() => undefined);
  });

  // A moment after the appraiser writes in a capture table, it is saved.
  const scope = useMemo(() => captureScopeOf(sections), [sections]);
  const captureKey = useMemo(() => {
    const tables = KINDS.map((kind) => captureTableIn(sections, kind, scope));
    if (!tables.some(Boolean)) return "";
    return [...tables.map((table) => JSON.stringify(table)), JSON.stringify(conservationCellsOf(sections))].join("|");
  }, [sections, scope]);
  useEffect(() => {
    if (!captureKey) return;
    const timer = window.setTimeout(save, 400);
    return () => window.clearTimeout(timer);
  }, [captureKey]);

  /** The types left out of the cost approach («Desvincular») or none, said with «Deshacer» (video 10.5: unlinking is undone as any deletion). */
  const setExcludedTypes = async (excludedTypes: string[]) => {
    const current = costsRef.current;
    if (!current || !valuationId) return;
    const columns = costColumnsOf(current.columns);
    const before = columns.excludedTypes ?? [];
    try {
      onCostsSaved(await api.costs.save(valuationId, { ...costInputOf(current), columns: { ...columns, excludedTypes } }));
      setLinkedRevision((count) => count + 1);
      toast.success(excludedTypes.length ? "Los tipos quedaron desvinculados: ya no entran solos al enfoque de costos." : "Los tipos vuelven a entrar al enfoque de costos.", {
        action: { label: "Deshacer", onClick: () => void setExcludedTypes(before) },
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo cambiar el vínculo con el enfoque de costos.");
    }
  };

  /**
   * A capture table linked again with the cost approach, or unlinked (it
   * stays as the appraiser's and the cost approach keeps what it has), with
   * «Deshacer» (video 10.5). Linked again, the next reading of the cost
   * approach is written in it.
   */
  const setCaptureLinked = (kind: CaptureKind, tableId: string, linked: boolean, undo = true) => {
    if (!active) return;
    updateCaptureSections((section) => withCaptureLinked(section, tableId, kind, linked));
    if (linked) {
      synced.current[kind] = null;
      void refreshCosts();
    }
    if (!undo) return;
    const what = kind === "types" ? "La tabla de tipos de construcción" : "La tabla de instalaciones especiales";
    toast.success(linked ? `${what} vuelve a estar vinculada con Costos.` : `${what} quedó desvinculada de Costos: Costos conserva lo que tiene.`, {
      action: { label: "Deshacer", onClick: () => setCaptureLinked(kind, tableId, !linked, false) },
    });
  };

  /**
   * «Vincular con Costos» on a table of the appraiser's (video 7.4, 21:53):
   * it becomes the capture of the installations, its rows are what the cost
   * approach takes (an installation with the same number keeps its value and
   * factors), and the table that was the capture stays as his, unlinked.
   */
  const linkInstallations = async (tableId: string) => {
    const current = costsRef.current;
    const latest = sectionsRef.current;
    const latestScope = captureScopeOf(latest);
    if (!active || !valuationId || !current) return;
    const linked = withCaptureSections(latest, (section) => withLinkedCaptureTable(section, tableId, "installations", current, latestScope));
    const table = captureTableIn(linked, "installations");
    if (!table || table.id !== tableId) return;
    const items = readCapture(table, "installations", null);
    const byRef = new Map(current.installations.map((row, index) => [refKey(row.ref), { row, index }]));
    const sources = items.map(({ item }) => byRef.get(refKey(item.ref))?.index ?? null);
    const installations = items.map(({ item }, index): InstallationDto => ({ ...(byRef.get(refKey(item.ref))?.row ?? emptyInstallation(index)), ...(item as InstallationItem) }));
    const input = costInputOf(current);
    // What the table holds is what both will hold: the save a moment after the edit finds nothing to send.
    synced.current.installations = items.map((entry) => ({ rowId: entry.rowId, item: entry.item }));
    saving.current += 1;
    updateCaptureSections((section) => withLinkedCaptureTable(section, tableId, "installations", current, latestScope));
    try {
      const next = await api.costs.save(valuationId, {
        ...input,
        installations,
        formulas: installationFormulas(input.formulas ?? {}, current.installations, installations, sources),
      });
      saving.current -= 1;
      onCostsSaved(next);
      toast.success(`Tabla vinculada con Costos: ${installations.length === 1 ? "1 instalación" : `${installations.length} instalaciones`}.`);
    } catch (error) {
      saving.current -= 1;
      synced.current.installations = null;
      reportError(error, "las instalaciones especiales");
    }
  };

  /**
   * The same on a table of his own that lists the construction types (video
   * 8.16, 05:43): it becomes their capture. The types it lists keep what
   * Costos has for them, and what it says is saved at once, so B) has its
   * rows as soon as it reads the cost approach again.
   */
  const linkTypes = async (tableId: string, announce = true) => {
    const current = costsRef.current;
    const latest = sectionsRef.current;
    const latestScope = captureScopeOf(latest);
    if (!active || !valuationId || !current) return;
    const id = valuationId;
    const linked = withCaptureSections(latest, (section) => withLinkedCaptureTable(section, tableId, "types", current, latestScope));
    const table = captureTableIn(linked, "types");
    if (!table || table.id !== tableId) return;
    synced.current.types = syncedFromTable(table, serverItems("types", current));
    updateCaptureSections((section) => withLinkedCaptureTable(section, tableId, "types", current, latestScope));
    queue.current = queue.current.then(() => saveTypes(id, linked)).catch(() => undefined);
    await queue.current;
    if (announce) toast.success("Tabla vinculada con Costos: es la captura de los tipos de construcción.");
  };

  /**
   * «Vincular con la tabla de construcciones / de instalaciones…» of the
   * cost approach (video 10.5, 00:50): the same as «Vincular con Costos» on
   * the table; the capture that was only unlinked is linked again. The cost
   * panel reads the approach again after it (its key in the workspace).
   */
  const linkFromCosts = async (kind: CaptureKind, tableId: string) => {
    const current = captureOf(sectionsRef.current, kind);
    if (current?.table.id === tableId && isCaptureUnlinked(current.table)) setCaptureLinked(kind, tableId, true, false);
    else if (kind === "types") await linkTypes(tableId);
    else await linkInstallations(tableId);
    setLinkedRevision((count) => count + 1);
  };

  /**
   * His own table of installations in any section (video 10.2, 08:36: a
   * «Tabla configurable» under «INSTALACIONES ESPECIALES…» in INFO. TERRENO,
   * with the construction section deleted): with no other capture of the
   * installations, the cost approach takes it as «Vincular con Costos»
   * would, once; what he wrote in it is what the cost approach takes. His
   * own table of construction types too (video 10.5, 00:25), when every type
   * the cost approach has is in it: none leaves the calculation.
   */
  const toLink = active ? installationsTableToLink(sections, scope) : null;
  const typesToLink = active ? typesTableToLink(sections, scope) : null;
  const autoLinked = useRef(new Set<string>());
  const linkFound = useEffectEvent((tableId: string) => void linkInstallations(tableId).then(() => setLinkedRevision((count) => count + 1)));
  useEffect(() => {
    if (!toLink || !costs || autoLinked.current.has(toLink)) return;
    autoLinked.current.add(toLink);
    linkFound(toLink);
  }, [toLink, costs]);
  const typesFound = useEffectEvent((tableId: string) => {
    const table = captureSectionsOf(sectionsRef.current).flatMap(tablesOf).find((item) => item.id === tableId);
    const current = costsRef.current;
    if (!table || !current) return;
    const listed = new Set(readCapture(asLinkedCaptureTable(table, "types", null), "types", null).map(({ item }) => refKey(item.ref)));
    if (!current.types.every((type) => listed.has(refKey(type.ref)))) return;
    void linkTypes(tableId, false).then(() => {
      setLinkedRevision((count) => count + 1);
      toast.success(`B) Construcciones toma los tipos de «${table.title.trim() || "Tabla configurable"}».`, {
        description: "Es la tabla de tipos de construcción del avalúo: lo que escribas en ella entra al enfoque de costos.",
      });
    });
  });
  useEffect(() => {
    if (!typesToLink || !costs || autoLinked.current.has(typesToLink)) return;
    autoLinked.current.add(typesToLink);
    typesFound(typesToLink);
  }, [typesToLink, costs]);

  const choices = useMemo(() => (active
    ? { types: captureChoices(sections, "types"), installations: captureChoices(sections, "installations") }
    : { types: [], installations: [] }), [active, sections]);
  const captureFor = (kind: CaptureKind) => {
    const found = active ? captureOf(sections, kind, scope) : null;
    return found ? { table: found.table, sectionId: found.section.id, sectionName: (found.section.label || found.section.title).trim() } : null;
  };

  const context: ConstructionCaptureContextValue = {
    tables: active ? new Map(scope) : new Map(),
    linkable: active ? linkableTablesAcross(sections, scope) : new Set(),
    linkInstallations: (tableId) => void linkInstallations(tableId),
    linkTypes: (tableId) => void linkTypes(tableId),
    conservation: active ? new Map(captureSectionsOf(sections).flatMap((section) => [...conservationTablesOf(section, scope)])) : new Map(),
    pickConservation,
    costs,
    setExcludedTypes,
    active,
    captures: { types: captureFor("types"), installations: captureFor("installations") },
    choices,
    linkFromCosts,
    setCaptureLinked: (kind, tableId, linked) => setCaptureLinked(kind, tableId, linked),
  };

  return { withCostCapture, context, linkedRevision };
}

const tablesOf = (section: AppSection) => section.blocks.flatMap((block) => [...block.tables, ...block.apartados.flatMap((apartado) => apartado.tables)]);

const conservationKey = (cell: Pick<ConservationCell, "tableId" | "rowId">) => `${cell.tableId}|${cell.rowId}`;

/** The conservation of every row of the valuation one with the cost approach. */
function conservationCellsOf(sections: AppSection[]): ConservationCell[] {
  const scope = captureScopeOf(sections);
  return captureSectionsOf(sections).flatMap((section) => {
    const tables = tablesOf(section);
    return [...conservationTablesOf(section, scope)].flatMap(([tableId, kind]) => {
      const table = tables.find((item) => item.id === tableId);
      return table && !isCaptureUnlinked(table) ? conservationCells(table, kind) : [];
    });
  });
}

const costOnly = (row: ConstructionCostDto): ConstructionCostDto => ({
  ref: row.ref, conservation: row.conservation, conservationRating: row.conservationRating,
  ...(row.conservationState ? { conservationState: row.conservationState } : {}),
  ageFactor: row.ageFactor, otherFactor: row.otherFactor, extraFactors: row.extraFactors, resultantFactor: row.resultantFactor,
  completion: row.completion, undivided: row.undivided, unitReplacementCost: row.unitReplacementCost,
});

/**
 * The formulas of the installations' cost fields, following each
 * installation to its new place in the list; a formula of a datum the table
 * changed (quantity, age, useful life) is dropped, since its value is no
 * longer the formula's.
 */
function installationFormulas(formulas: Record<string, string>, before: InstallationDto[], after: InstallationDto[], sources: (number | null)[]) {
  const next: Record<string, string> = {};
  for (const [path, formula] of Object.entries(formulas)) {
    const match = /^installations\.(\d+)\.(.+)$/.exec(path);
    if (!match) {
      next[path] = formula;
      continue;
    }
    const to = sources.indexOf(Number(match[1]));
    if (to < 0) continue;
    const field = match[2] as keyof InstallationDto;
    if (before[Number(match[1])]?.[field] !== after[to]?.[field]) continue;
    next[`installations.${to}.${match[2]}`] = formula;
  }
  return next;
}
