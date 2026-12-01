"use client";

import type React from "react";
import type { LucideIcon } from "lucide-react";
import {
  ArrowLeft,
  Calculator,
  Check,
  CircleCheck,
  Columns2,
  EllipsisVertical,
  Eye,
  FileDown,
  FileText,
  LayoutTemplate,
  MonitorUp,
  PencilLine,
  Redo2,
  RotateCcw,
  Rows2,
  Save,
  TextInitial,
  Undo2,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { AppSection } from "@/features/valuations/model";
import type { SectionDocumentRole } from "@/features/valuations/services/document-structure";
import type { ValuationSectionKey } from "@/features/valuations/sections/section-registry";
import { ValuationNavigation } from "@/features/valuations/components/workspace/valuation-navigation";
import type { ValuationMeta } from "@/features/valuations/services/valuation-constants";
import type { SaveStatus } from "@/features/valuations/components/feedback/save-status-indicator";
import { savedLabel, saveStateOf, type SaveState } from "@/features/valuations/components/workspace/model/save-status";
import {
  toCompactPane,
  type CompactPane,
  type SplitLayout,
  type WorkspaceMode,
} from "@/features/valuations/components/workspace/valuation-workspace-layout";
import {
  SegmentedControl,
  type SegmentedControlOption,
} from "@/features/valuations/components/workspace/segmented-control";
import { cn } from "@/lib/utils";

const workspaceModes: Array<SegmentedControlOption<WorkspaceMode>> = [
  {
    value: "form",
    label: "Solo formulario",
    icon: TextInitial,
  },
  {
    value: "split",
    label: "Formulario y vista",
    icon: Rows2,
  },
  {
    value: "preview",
    label: "Solo vista",
    icon: FileText,
  },
];

const splitLayouts: Array<SegmentedControlOption<SplitLayout>> = [
  {
    value: "horizontal",
    label: "Vista horizontal",
    icon: Rows2,
  },
  {
    value: "vertical",
    label: "Vista vertical",
    icon: Columns2,
  },
  {
    value: "external",
    label: "Vista en 2 pantallas",
    icon: MonitorUp,
  },
];

/** Below lg the editor and the preview are shown one at a time. */
const compactPanes: Array<SegmentedControlOption<CompactPane>> = [
  {
    value: "form",
    label: "Editar",
    icon: PencilLine,
  },
  {
    value: "preview",
    label: "Vista previa",
    icon: Eye,
  },
];

/** Conclude an open valuation, or reopen a concluded one. */
export type ValuationLifecycleAction = {
  kind: "conclude" | "reopen";
  onClick: () => void;
  disabled?: boolean;
};

export function ValuationTopBar({
  activeSectionId,
  canEdit,
  canExport,
  enabledSections,
  iconMap,
  lifecycleAction = null,
  meta,
  onAddPrebuiltSection,
  onAddSection,
  onCalculationMemory,
  onExport,
  onExit,
  onRemoveSection,
  onRenameSection,
  onReorderSections,
  onRestoreSection,
  onSelectSection,
  onRedo,
  onSave,
  onSaveAsTemplate,
  onSplitLayoutChange = () => undefined,
  onUndo,
  onWorkspaceModeChange,
  previewOnly = false,
  readOnly,
  redoAvailable,
  removedSections,
  saving,
  exitLabel = "Volver al dashboard",
  savedAt = null,
  saveState,
  saveStatus,
  splitLayout = "horizontal",
  undoAvailable,
  valuationId,
  workspaceMode,
  autosaveNote,
  template,
  identity,
}: {
  /** Editing a template of the firm: its name instead of the folio, «Datos de la plantilla», and no dictamen, memory or template of its own. */
  template?: { name: string; appliesTo: string; onEditDetails: () => void };
  /** How the editor saves on its own, said on the save button: «Guardado automático: 15 s después…». */
  autosaveNote?: string;
  activeSectionId: string;
  canEdit: boolean;
  canExport: boolean;
  enabledSections: AppSection[];
  iconMap: Record<string, LucideIcon>;
  lifecycleAction?: ValuationLifecycleAction | null;
  meta: ValuationMeta;
  onAddPrebuiltSection?: (key: ValuationSectionKey) => void;
  onAddSection?: (role: SectionDocumentRole) => void;
  /** Opens the calculation memory (memoria de cálculo), beside the dictamen. */
  onCalculationMemory: () => void;
  onExport: () => void;
  /** Where the arrow goes, in words. */
  exitLabel?: string;
  onExit: () => void;
  onRemoveSection?: (sectionId: string) => void;
  onRenameSection?: (sectionId: string, title: string) => void;
  onReorderSections: (nextSections: AppSection[]) => void;
  onRestoreSection?: (sectionId: string) => void;
  onSelectSection?: (sectionId: string) => void;
  onRedo: () => void;
  onSave: () => void;
  /** "Guardar como plantilla"; absent for those who do not edit. */
  onSaveAsTemplate?: () => void;
  onSplitLayoutChange?: (layout: SplitLayout) => void;
  onUndo: () => void;
  onWorkspaceModeChange: (mode: WorkspaceMode) => void;
  /** Not concluded yet: the dictamen and the memory are a preview on screen; their PDF comes with the conclusion. */
  previewOnly?: boolean;
  readOnly: boolean;
  redoAvailable: boolean;
  /** Registry sections the appraiser deleted, offered to restore in the list of sections. */
  removedSections?: AppSection[];
  saving: boolean;
  /** When the last save was accepted, of the document or of a calculation (ms). */
  savedAt?: number | null;
  /** What the save button says, the calculations' own saves included (save-status.ts); from `saveStatus` when missing. */
  saveState?: SaveState;
  saveStatus: SaveStatus;
  splitLayout?: SplitLayout;
  undoAvailable: boolean;
  valuationId: string | null;
  workspaceMode: WorkspaceMode;
  /** What the valuation goes by for the firm; the folio without it. */
  identity?: { name: string; detail: string; onRename?: () => void };
}) {
  const state = saveState ?? saveStateOf({ saveStatus, unsentField: false, calculationSaving: false, savedAt });
  const hasPendingChanges = state === "pending";

  // Prevent browsers such as Firefox from restoring stale dynamic disabled
  // state across reloads before React hydration.
  type BrowserRestorationButtonProps =
    React.ButtonHTMLAttributes<HTMLButtonElement> & {
      autoComplete?: string;
    };
  const browserStateRestorationProps: BrowserRestorationButtonProps = {
    autoComplete: "off",
  };

  const saveLabel = state === "saving"
    ? "Guardando..."
    : hasPendingChanges
      ? "Guardar cambios pendientes"
      : "Guardar cambios";
  const saveIcon = state === "saved" ? <Check data-icon="inline-start" /> : <Save data-icon="inline-start" />;
  // Orange while there is something to save, its frame while it is being saved, and the hour once it is.
  const saveClassName = state === "pending"
    ? "border-highlight bg-highlight text-highlight-foreground hover:bg-highlight/85"
    : state === "saving" ? "border-highlight text-highlight-strong" : undefined;

  return (
    // The section tabs go on a row of their own under the actions, wide enough to read every name whole
    // (video 6.3, 01:08: «los nombrecitos aquí abajo para que se vean todos»).
    <div className="flex min-w-0 flex-col gap-2 lg:gap-3">
      <div className="flex min-w-0 items-center gap-2 lg:gap-3">
      <div className="flex min-w-0 shrink-0 items-center gap-2 lg:gap-3 max-lg:flex-1">
        <Button
          type="button"
          size="icon-lg"
          aria-label={template ? "Volver a Plantillas" : exitLabel}
          title={template ? "Volver a Plantillas" : exitLabel}
          onClick={onExit}
          className="max-lg:size-10"
        >
          <ArrowLeft />
        </Button>

        {template ? (
          <button
            type="button"
            onClick={template.onEditDetails}
            title={`Plantilla «${template.name}» · ${template.appliesTo}. Clic para cambiar su nombre, notas y tipo.`}
            className="flex h-9 min-w-0 shrink items-center gap-2 rounded-full bg-secondary px-4 text-sm font-semibold text-secondary-foreground hover:bg-secondary/80 max-lg:h-10 max-lg:px-3"
            data-template-name={template.name}
          >
            <LayoutTemplate className="size-4 shrink-0" aria-hidden="true" />
            <span className="truncate">Plantilla: {template.name}</span>
            <span className="hidden truncate font-normal text-muted-foreground xl:inline">· {template.appliesTo}</span>
          </button>
        ) : (
          // What it goes by for the firm, the folio beside it (video 9.3, 22:13).
          <button
            type="button"
            disabled={!identity?.onRename}
            onClick={identity?.onRename}
            title={[identity?.name ?? meta.folio, identity?.detail, identity?.onRename ? "Clic para ponerle un nombre con que ubicarlo" : ""].filter(Boolean).join("\n")}
            className="flex h-9 min-w-0 shrink items-center gap-2 rounded-full bg-secondary px-4 text-sm text-secondary-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50 enabled:hover:bg-secondary/80 max-lg:h-10 max-lg:px-3 lg:max-w-96"
            data-valuation-name=""
          >
            <span className="truncate font-semibold">{identity?.name ?? meta.folio}</span>
            {identity && !identity.name.includes(meta.folio) ? <span className="hidden shrink-0 text-xs text-muted-foreground xl:inline">{meta.folio}</span> : null}
          </button>
        )}

        {/* Desktop: view mode and split layout, always visible. */}
        <div className="hidden flex-none items-center gap-2 pl-1 lg:flex">
          <SegmentedControl
            aria-label="Modo de vista del espacio de trabajo"
            className="h-9 gap-1 p-1"
            labelClassName="sr-only"
            onValueChange={onWorkspaceModeChange}
            options={workspaceModes}
            segmentClassName="size-7 px-0"
            value={workspaceMode}
          />

          {workspaceMode === "split" ? (
            <SegmentedControl
              aria-label="Diseño de formulario y vista"
              className="h-9 gap-1 p-1"
              labelClassName="sr-only"
              onValueChange={onSplitLayoutChange}
              options={splitLayouts}
              segmentClassName="size-7 px-0"
              value={splitLayout}
            />
          ) : null}
        </div>

        <div className="hidden flex-none items-center gap-2 lg:flex">
          <button
            {...browserStateRestorationProps}
            type="button"
            className={buttonVariants({ variant: "outline", size: "icon-sm" })}
            aria-label="Deshacer en el avalúo"
            title="Deshacer en el avalúo (Ctrl+Z). Los cálculos tienen su propio «Deshacer en este cálculo»."
            disabled={!canEdit || !undoAvailable}
            onClick={onUndo}
          >
            <Undo2 />
          </button>

          <button
            {...browserStateRestorationProps}
            type="button"
            className={buttonVariants({ variant: "outline", size: "icon-sm" })}
            aria-label="Rehacer en el avalúo"
            title="Rehacer en el avalúo (Ctrl+Y)"
            disabled={!canEdit || !redoAvailable}
            onClick={onRedo}
          >
            <Redo2 />
          </button>
        </div>

        {/* Below lg: one pane at a time, Guardar and an overflow menu. */}
        <div className="ml-auto flex flex-none items-center gap-2 lg:hidden">
          <SegmentedControl
            aria-label="Vista del avalúo"
            labelClassName="sr-only sm:not-sr-only"
            onValueChange={onWorkspaceModeChange}
            options={compactPanes}
            segmentClassName="h-10 min-w-10 px-0 sm:px-3"
            value={toCompactPane(workspaceMode)}
          />

          <Button
            type="button"
            variant={hasPendingChanges ? "default" : "outline"}
            disabled={!canEdit || saving}
            onClick={onSave}
            aria-label={saveLabel}
            title={saveLabel}
            className={cn(
              "h-10 min-w-10 flex-none px-0 sm:px-3",
              saveClassName,
            )}
            data-save-state={state}
          >
            {state === "saved" ? <Check /> : <Save />}
            <span className="hidden sm:inline">
              {state === "saving" ? "Guardando..." : state === "saved" ? "Guardado" : "Guardar"}
            </span>
          </Button>

          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label="Más acciones"
                  title="Más acciones"
                  className="size-10"
                >
                  <EllipsisVertical />
                </Button>
              }
            />
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuItem
                className="min-h-10"
                closeOnClick={false}
                disabled={!canEdit || !undoAvailable}
                onClick={onUndo}
              >
                <Undo2 />
                Deshacer
              </DropdownMenuItem>
              <DropdownMenuItem
                className="min-h-10"
                closeOnClick={false}
                disabled={!canEdit || !redoAvailable}
                onClick={onRedo}
              >
                <Redo2 />
                Rehacer
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              {template ? (
                <DropdownMenuItem className="min-h-10" onClick={template.onEditDetails}>
                  <PencilLine />
                  Datos de la plantilla
                </DropdownMenuItem>
              ) : (
                <>
                  <DropdownMenuItem
                    className="min-h-10"
                    disabled={!canExport || !valuationId}
                    onClick={onExport}
                  >
                    <FileDown />
                    {previewOnly ? "Vista previa" : "Generar avalúo"}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    className="min-h-10"
                    disabled={!canExport || !valuationId}
                    onClick={onCalculationMemory}
                  >
                    <Calculator />
                    Memoria de cálculo
                  </DropdownMenuItem>
                </>
              )}
              {onSaveAsTemplate ? (
                <DropdownMenuItem className="min-h-10" onClick={onSaveAsTemplate}>
                  <LayoutTemplate />
                  Guardar como plantilla
                </DropdownMenuItem>
              ) : null}
              {lifecycleAction ? <DropdownMenuSeparator /> : null}
              {lifecycleAction ? (
                <DropdownMenuItem
                  className="min-h-10"
                  disabled={lifecycleAction.disabled}
                  onClick={lifecycleAction.onClick}
                >
                  {lifecycleAction.kind === "conclude" ? (
                    <>
                      <CircleCheck />
                      Concluir
                    </>
                  ) : (
                    <>
                      <RotateCcw />
                      Reabrir
                    </>
                  )}
                </DropdownMenuItem>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <div className="hidden flex-none flex-nowrap items-center justify-end gap-2 lg:ml-auto lg:flex">
        <Button
          type="button"
          variant={hasPendingChanges ? "default" : "outline"}
          disabled={!canEdit || saving}
          onClick={onSave}
          title={autosaveNote}
          className={cn(
            "group/save min-w-40 flex-none whitespace-nowrap",
            saveClassName,
          )}
          data-save-state={state}
        >
          {saveIcon}

          {state === "saving" ? (
            "Guardando..."
          ) : hasPendingChanges ? (
            <>
              <span className="group-hover/save:hidden">
                Cambios pendientes
              </span>
              <span className="hidden group-hover/save:inline">
                Guardar cambios
              </span>
            </>
          ) : state === "saved" && savedAt !== null ? (
            <>
              <span className="tabular-nums group-hover/save:hidden">{savedLabel(savedAt)}</span>
              <span className="hidden group-hover/save:inline">Guardar cambios</span>
            </>
          ) : (
            "Guardar cambios"
          )}
        </Button>

        {onSaveAsTemplate ? (
          <Button
            type="button"
            variant="outline"
            aria-label="Guardar como plantilla"
            title="Guardar este avalúo como plantilla del despacho"
            onClick={onSaveAsTemplate}
            className="flex-none whitespace-nowrap"
          >
            <LayoutTemplate data-icon="inline-start" />
            {/* Between lg and xl the bar is too narrow for every label and «Concluir» was cut off: the icon alone, named. */}
            <span className="max-xl:sr-only">Plantilla</span>
          </Button>
        ) : null}

        {template ? (
          <Button type="button" variant="outline" onClick={template.onEditDetails} className="flex-none whitespace-nowrap">
            <PencilLine data-icon="inline-start" />
            Datos de la plantilla
          </Button>
        ) : (
          <>
            <Button
              type="button"
              variant="outline"
              disabled={!canExport || !valuationId}
              onClick={onCalculationMemory}
              aria-label="Memoria de cálculo"
              title="Memoria de cálculo"
              className="flex-none whitespace-nowrap"
            >
              <Calculator data-icon="inline-start" />
              <span className="max-xl:sr-only">Memoria de cálculo</span>
            </Button>

            <Button
              type="button"
              disabled={!canExport || !valuationId}
              onClick={onExport}
              className="flex-none whitespace-nowrap"
            >
              <FileDown data-icon="inline-start" />
              {previewOnly ? "Vista previa" : "Generar avalúo"}
            </Button>
          </>
        )}

        {/* Concluir closes the valuation: at the far end, set apart from the strip's arrow and the
            other actions, so it is not pressed by mistake. It still asks before concluding. */}
        {lifecycleAction ? (
          <div className="ml-2 flex flex-none items-center border-l pl-2 xl:ml-4 xl:pl-4" data-lifecycle-action="">
            <Button
              type="button"
              variant="outline"
              disabled={lifecycleAction.disabled}
              onClick={lifecycleAction.onClick}
              className="flex-none whitespace-nowrap"
            >
              {lifecycleAction.kind === "conclude" ? (
                <>
                  <CircleCheck data-icon="inline-start" />
                  Concluir
                </>
              ) : (
                <>
                  <RotateCcw data-icon="inline-start" />
                  Reabrir
                </>
              )}
            </Button>
          </div>
        ) : null}
      </div>
      </div>

      <ValuationNavigation
        activeSectionId={activeSectionId}
        enabledSections={enabledSections}
        iconMap={iconMap}
        onAddPrebuiltSection={onAddPrebuiltSection}
        onAddSection={onAddSection}
        onRemoveSection={onRemoveSection}
        onRenameSection={onRenameSection}
        onReorder={onReorderSections}
        onRestoreSection={onRestoreSection}
        onSelectSection={onSelectSection}
        readOnly={readOnly}
        removedSections={removedSections}
      />
    </div>
  );
}
