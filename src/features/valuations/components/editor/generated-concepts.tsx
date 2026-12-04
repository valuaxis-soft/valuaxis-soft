"use client";

import type { Apartado, Block, Concept } from "@/features/valuations/model";
import { withConceptLabel } from "@/features/valuations/calculation/generated-table-layout";
import { GENERATED_CONCEPT_HINT } from "@/features/valuations/services/concept-context-menu";
import { supportsValueFormat } from "@/features/valuations/services/concept-value-format";
import { resolveContentLayout } from "@/features/valuations/services/content-layout";
import { applyConceptCellFormat, type ConceptCellPatch } from "@/features/valuations/services/concept-cell-format";
import { CommitCell } from "../calculation/commit-cell";
import { ConceptContextMenu } from "./concept-context-menu";
import { ConceptOptionsMenu } from "./concept-editor";
import { ConceptSelectionCheckbox, ConceptSelectionScope } from "./concept-selection";

/** Only what the appraiser sets on a concept the calculation writes: its spacing. */
const spacingOf = (patch: Partial<Concept>): Partial<Concept> => ({
  ...("spacingBefore" in patch ? { spacingBefore: patch.spacingBefore } : {}),
  ...("spacingAfter" in patch ? { spacingAfter: patch.spacingAfter } : {}),
});

/** The container with the chosen concepts given a «Formato de celda» or an «Alineación». */
function withCellFormat<T extends Block | Apartado>(container: T, conceptIds: string[], patch: ConceptCellPatch): T {
  return applyConceptCellFormat(container, resolveContentLayout(container), conceptIds, patch);
}

/**
 * Where the calculation writes concepts: the block only. It writes none in a
 * subbloque; the ones a subbloque has are the appraiser's, added with its
 * «Agregar» and edited in its card (video 9.12, 03:00: one of them showed
 * here too, empty, under the subbloque's title and with «—», and could not
 * be deleted).
 */
export function generatedConceptContainers(block: Block): Array<{ container: Block | Apartado; apartado?: Apartado }> {
  return block.concepts.length ? [{ container: block }] : [];
}

/**
 * The concepts a calculation writes as label and value (the income
 * approach's result, the market's dispersion…), with the same controls as
 * the concepts of any block: "Seleccionar conceptos", the ⋮ menu and the
 * right-click menu. The appraiser prints them under names of their own, with
 * the spacing and the row style ("Renglón") he chooses, and all of it stays
 * when the calculation writes the block again; the value, its format, its
 * place and deleting it are the calculation's, shown disabled with the reason.
 */
export function GeneratedConcepts(props: { block: Block; readOnly: boolean; onChange: (patch: Partial<Block>) => void }) {
  const { block, readOnly } = props;
  const containers = generatedConceptContainers(block);
  if (!containers.length) return null;

  const changeConcept = (id: string, change: (concept: Concept) => Concept) => {
    const map = (items: Concept[]) => items.map((concept) => (concept.id === id ? change(concept) : concept));
    props.onChange({
      concepts: map(block.concepts),
      apartados: block.apartados.map((apartado) => ({ ...apartado, concepts: map(apartado.concepts) })),
    });
  };
  const changeConcepts = (ids: string[], patch: Partial<Concept>) => {
    const chosen = new Set(ids);
    const map = (items: Concept[]) => items.map((concept) => (chosen.has(concept.id) ? { ...concept, ...patch } : concept));
    props.onChange({
      concepts: map(block.concepts),
      apartados: block.apartados.map((apartado) => ({ ...apartado, concepts: map(apartado.concepts) })),
    });
  };
  const applyCellFormat = (apartado: Apartado | undefined, ids: string[], patch: ConceptCellPatch) => {
    if (!apartado) {
      const next = withCellFormat(block, ids, patch);
      props.onChange({ concepts: next.concepts, contentLayout: next.contentLayout });
      return;
    }
    props.onChange({ apartados: block.apartados.map((item) => (item.id === apartado.id ? withCellFormat(item, ids, patch) : item)) });
  };

  return (
    <div className="grid gap-3 rounded-md border bg-background p-2 text-xs" data-generated-concepts={block.id}>
      <p className="text-muted-foreground">
        Escribe el nombre con el que se imprime cada dato y su espacio o renglón; la cifra la sigue escribiendo el cálculo. Vacío, vuelve el nombre del cálculo.
      </p>
      {containers.map(({ container, apartado }) => (
        <div key={container.id} className="grid gap-1">
          {apartado ? <span className="font-semibold">{apartado.title}</span> : null}
          <ConceptSelectionScope
            concepts={container.concepts}
            readOnly={readOnly}
            lockedReason={GENERATED_CONCEPT_HINT}
            onApplySpacing={(ids, field, lines) => changeConcepts(ids, { [field]: lines })}
            onApplyCellFormat={(ids, patch) => applyCellFormat(apartado, ids, patch)}
          >
            {container.concepts.map((concept) => {
              const original = concept.generatedLabel ?? concept.label;
              const onPatch = (patch: Partial<Concept>) => changeConcept(concept.id, (current) => ({ ...current, ...spacingOf(patch) }));
              const row = (
                <div className="grid grid-cols-[auto_minmax(0,14rem)_minmax(0,1fr)_auto] items-center gap-2" data-generated-concept={concept.id}>
                  <ConceptSelectionCheckbox conceptId={concept.id} label={concept.label} />
                  <CommitCell
                    ariaLabel={`Etiqueta ${original}`}
                    disabled={readOnly}
                    value={concept.generatedLabel !== undefined ? concept.label : ""}
                    placeholder={original}
                    className="border-input text-xs"
                    onCommit={(text) => changeConcept(concept.id, (current) => withConceptLabel(current, text))}
                  />
                  <span className="truncate tabular-nums text-muted-foreground" title={GENERATED_CONCEPT_HINT}>{concept.value || "—"}</span>
                  <ConceptOptionsMenu
                    concept={concept}
                    concepts={container.concepts}
                    enableSpacingControl
                    enableValueFormatControl={supportsValueFormat(concept)}
                    enableWidthControl={false}
                    readOnly={readOnly}
                    lockedReason={GENERATED_CONCEPT_HINT}
                    onRemove={() => undefined}
                    onUpdate={(_id, patch) => onPatch(patch)}
                  />
                </div>
              );
              return readOnly ? <div key={concept.id}>{row}</div> : (
                <ConceptContextMenu
                  key={concept.id}
                  concept={concept}
                  name={concept.label}
                  target={{
                    generated: true,
                    readOnly,
                    takesTextMarks: false,
                    hasValue: Boolean(concept.value.trim()),
                    valueFormat: supportsValueFormat(concept) ? "enabled" : "unsupported",
                    date: concept.type === "date",
                    hasLineBreaks: false,
                    canDuplicate: false,
                    canDelete: false,
                  }}
                  onPatch={onPatch}
                >
                  {row}
                </ConceptContextMenu>
              );
            })}
          </ConceptSelectionScope>
        </div>
      ))}
    </div>
  );
}
