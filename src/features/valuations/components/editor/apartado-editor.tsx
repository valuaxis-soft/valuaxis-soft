"use client";

import { useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { resolvePageBreak, type PageBreakMode } from "@/features/valuations/services/document-structure";

import { ContextMenu, ContextMenuCheckboxItem, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from "@/components/ui/context-menu";
import { FieldGroup } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

import { cn } from "@/lib/utils";

import type { Apartado, ApartadoPresentationMode } from "@/features/valuations/model";
import type { ConceptPresentation } from "@/features/valuations/services/concept-presentation";

import { StructuralActions, type StructuralActionLocks } from "./structural-actions";
import { deleteConfirmation, useConfirmDelete } from "./delete-confirm";
import { useRefusedDraft } from "./refused-draft";
import { upperCaseTyped } from "./upper-case-field";
import { titleRefusal } from "@/features/valuations/services/intangible-labels";
import { SURFACE_TONE_CLASS, SurfaceToneProvider, siblingTone, useSurfaceTone } from "./surface-tone";
import type { PrintTitleChoice } from "./structure-transfer-actions";

import type { EditorCapabilities } from "./editor-capabilities";

/** The room the title asks for, in letters (its capitals are wider than a «0»): beyond this, it is cut as any field. */
const TITLE_ROOM_MAX = 64;
/**
 * A title the calculation gives (`original`): sent on leaving it or with
 * Enter, and empty the calculation's comes back.
 */
export type CalculatedTitle = { original: string; refusal: (title: string) => string | null | undefined };

const titleRoom = (label: string, title: string) => Math.ceil(label.length * 1.2) + Math.ceil(Math.max(title.length, 12) * 1.3) + 3;

export function ApartadoEditor({
  canMoveDown,
  canMoveUp,
  capabilities,
  children,
  conceptPresentation,
  calculatedTitle,
  deletesAtOnce,
  displayLabel,
  extraActions,
  locks,
  notice,
  onConceptPresentationChange,
  onPresentationModeChange,
  onResetConceptPresentations,
  onMoveDown,
  onMoveUp,
  onRemove,
  onPageBreakChange,
  onTitleChange,
  onVisibleChange,
  printTitle,
  readOnly,
  siblingIndex,
  subBlock,
  subBlockTerm,
}: {
  canMoveDown?: boolean;
  canMoveUp?: boolean;
  capabilities: EditorCapabilities;
  children: ReactNode;
  conceptPresentation?: ConceptPresentation;
  /** The subbloque is a calculation's: how its title is written. */
  calculatedTitle?: CalculatedTitle;
  displayLabel: string;
  /** Its deletion asks on its own (a calculation's says what it takes out). */
  deletesAtOnce?: boolean;
  /** The controls that do not apply here, each with its reason. */
  locks?: StructuralActionLocks;
  /** Under the title: why it does not print yet, that it is hidden. */
  notice?: ReactNode;
  /** Actions of the editor's own shown before the structural ones (copy, move). */
  extraActions?: ReactNode;
  onConceptPresentationChange?: (next: ConceptPresentation | undefined) => void;
  onPresentationModeChange?: (next: ApartadoPresentationMode | undefined) => void;
  onResetConceptPresentations?: () => void;
  onMoveDown?: () => void;
  onMoveUp?: () => void;
  onRemove: () => void;
  onPageBreakChange?: (pageBreak: PageBreakMode) => void;
  onTitleChange: (title: string) => void;
  onVisibleChange?: (visible: boolean) => void;
  /** «Imprimir título» (video 7.1): in its ⋮ and in the right-click menu of its title. */
  printTitle?: PrintTitleChoice;
  readOnly: boolean;
  siblingIndex: number;
  subBlock: Apartado;
  subBlockTerm: string;
}) {
  const itemLabel = subBlockTerm === "apartados" ? "apartado" : "subbloque";
  // The first apart from its block, its siblings alternating (`surface-tone.tsx`).
  const tone = siblingTone(useSurfaceTone(), siblingIndex);
  const confirmDelete = useConfirmDelete();
  const titleRef = useRef<HTMLInputElement | null>(null);
  const askDelete = () => (deletesAtOnce ? onRemove() : confirmDelete({ ...deleteConfirmation("subblock", subBlock.title), onConfirm: onRemove }));
  const draft = useCalculatedTitle(calculatedTitle, subBlock.title, onTitleChange);
  // One of the appraiser's is written on every key: a title that values intangibles stays in the field, never in the document (15 Dec 2026).
  const refused = useRefusedDraft(calculatedTitle ? null : titleRefusal);
  const titleField = (
    <Input
      ref={titleRef}
      aria-label="Título del apartado"
      className={cn(
        "h-8 min-w-0 flex-1 border-transparent bg-transparent px-1 text-sm font-bold uppercase leading-tight tracking-wide text-primary shadow-none hover:bg-background/70 focus-visible:border-ring focus-visible:bg-background",
        printTitle && !printTitle.printed && "line-through decoration-1 opacity-60",
      )}
      disabled={readOnly}
      aria-invalid={refused.reason ? true : undefined}
      placeholder={calculatedTitle?.original || "Sin título"}
      title={refused.reason ? refused.reason : printTitle && !printTitle.printed ? "Este título no se imprime en el dictamen («Imprimir título» está apagado)." : calculatedTitle ? "Escribe el título que se imprime. Vacío, vuelve el del cálculo." : undefined}
      maxLength={calculatedTitle ? 200 : undefined}
      value={draft?.value ?? refused.draft ?? subBlock.title}
      data-generated-apartado-title={calculatedTitle ? "" : undefined}
      onChange={(event) => (draft ? draft.change(upperCaseTyped(event)) : refused.change(upperCaseTyped(event), onTitleChange))}
      onBlur={draft ? draft.commit : () => { refused.leave(); }}
      onKeyDown={draft ? (event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          event.currentTarget.blur();
        } else if (event.key === "Escape") {
          draft.reset();
        }
      } : undefined}
    />
  );

  return (
    <section
      className={cn(
        // A subbloque hangs from its block: a navy rule on its left, and white and blue alternate so neighbours and what is nested read apart.
        "rounded-lg border border-l-[3px] border-l-brand/50 p-4 group-data-[paired]/pair:p-2.5",
        SURFACE_TONE_CLASS[tone],
        tone === "tint" && "border-brand/25",
        !subBlock.enabled && "border-dashed border-muted-foreground/40 opacity-80",
      )}
      data-surface-tone={tone}
      data-apartado-surface={subBlock.id}
    >
      {/* Side by side in a narrow editor, the title keeps its line and its buttons go under it (video 8.16, 10:55: the title disappeared). */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-brand/15 pb-3">
        <div className="flex min-w-0 flex-1 items-center gap-2" style={{ flexBasis: `${Math.min(titleRoom(displayLabel, subBlock.title), TITLE_ROOM_MAX)}ch` }}>
          {displayLabel ? (
            <span className="shrink-0 text-sm font-bold uppercase leading-tight tracking-wide text-primary">
              {displayLabel}
            </span>
          ) : null}
          {readOnly ? titleField : (
            // The right-click menu of the title, as a block's: rename, print the title or not, hide and delete.
            <ContextMenu>
              <ContextMenuTrigger className="flex min-w-0 flex-1 items-center">{titleField}</ContextMenuTrigger>
              <ContextMenuContent className="w-60" data-apartado-title-menu={subBlock.id}>
                <ContextMenuItem
                  onClick={() => window.setTimeout(() => {
                    titleRef.current?.focus();
                    titleRef.current?.select();
                  }, 80)}
                >
                  Renombrar
                </ContextMenuItem>
                {printTitle ? (
                  <ContextMenuCheckboxItem checked={printTitle.printed} onClick={() => printTitle.onChange(!printTitle.printed)}>
                    Imprimir título
                  </ContextMenuCheckboxItem>
                ) : null}
                {capabilities.visibility && onVisibleChange ? (
                  <ContextMenuItem onClick={() => onVisibleChange(!subBlock.enabled)}>
                    {subBlock.enabled ? "Ocultar en el dictamen" : "Mostrar en el dictamen"}
                  </ContextMenuItem>
                ) : null}
                {capabilities.delete ? (
                  <>
                    <ContextMenuSeparator />
                    <ContextMenuItem variant="destructive" onClick={askDelete}>Eliminar {itemLabel}…</ContextMenuItem>
                  </>
                ) : null}
              </ContextMenuContent>
            </ContextMenu>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {extraActions}
          <StructuralActions
            conceptPresentation={conceptPresentation}
            disabled={readOnly}
            itemLabel={itemLabel}
            locks={locks}
            onConceptPresentationChange={onConceptPresentationChange}
            onPresentationModeChange={onPresentationModeChange}
            onResetConceptPresentations={onResetConceptPresentations}
            presentationMode={subBlock.presentationMode}
            move={capabilities.move && onMoveUp && onMoveDown ? {
              canMoveUp: Boolean(canMoveUp),
              canMoveDown: Boolean(canMoveDown),
              onMoveUp,
              onMoveDown,
            } : undefined}
            visibility={capabilities.visibility && onVisibleChange ? {
              visible: subBlock.enabled,
              onChange: onVisibleChange,
            } : undefined}
            pageBreak={capabilities.pageBreak && onPageBreakChange ? {
              value: resolvePageBreak(subBlock),
              onChange: onPageBreakChange,
            } : undefined}
            deleteAction={capabilities.delete ? {
              // Deleting asks first; what was deleted comes back with "Deshacer".
              onDelete: askDelete,
            } : undefined}
          />
        </div>
      </div>

      {notice}

      <SurfaceToneProvider tone={tone}>
        <FieldGroup>
          {children}
        </FieldGroup>
      </SurfaceToneProvider>
    </section>
  );
}

/** The title of a subbloque of a calculation while it is typed; null for one of the appraiser's, written on every key. */
function useCalculatedTitle(calculated: CalculatedTitle | undefined, title: string, onCommit: (title: string) => void) {
  const [draft, setDraft] = useState(title);
  const [source, setSource] = useState(title);
  if (source !== title) {
    setSource(title);
    setDraft(title);
  }
  if (!calculated) return null;
  const commit = () => {
    const refused = calculated.refusal(draft);
    if (refused) {
      toast.warning(refused);
      setDraft(title);
      return;
    }
    if (draft.trim() === title.trim()) {
      setDraft(title);
      return;
    }
    if (!draft.trim()) setDraft(calculated.original);
    onCommit(draft.trim());
  };
  return { value: draft, change: setDraft, commit, reset: () => setDraft(title) };
}
