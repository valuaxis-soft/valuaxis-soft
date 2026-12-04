import { applyRelationToConcepts, type RelationMode } from "@/features/valuations/services/link-relations";
import type { DragEndEvent } from "@dnd-kit/core";
import { arrayMove } from "@dnd-kit/sortable";

import type { Apartado, AppSection, Block, Concept, ConceptCreationKind } from "@/features/valuations/model";
import { COMPANY_HEADER_BLOCK_ID } from "@/features/valuations/services/caratula-company-header";
import { asCoverLine } from "@/features/valuations/services/cover-lines";
import {
  UNTITLED_CARATULA_CONCEPT,
  withCaratulaBlockAdded,
} from "@/features/valuations/services/caratula-blocks";
import {
  applyConceptEditOnlyHere,
  applyConceptFormulaEverywhere,
  applyConceptUpdateEverywhere,
  changeExistingConceptRelation,
  copyConceptAsIndependent,
  linkConceptToCollection,
  unlinkConcept,
  type ExistingConceptRelationMode,
} from "@/features/valuations/concept-links";
import { isSummaryConcept, withManualConclusionEdit } from "@/features/valuations/calculation/conclusion-document";
import { getCanonicalSectionKey } from "@/features/valuations/sections/section-registry";
import { normalizeBlockFlowV2, isBlockFlowV2 } from "@/features/valuations/services/block-flow";
import { isContentLayout, resolveContentLayout } from "@/features/valuations/services/content-layout";
import { setItemFullRowPreservingOrder, mergeItemToAdjacentRow } from "@/features/valuations/services/content-layout-v2-operations";
import { createApartado, createBlock, createConcept, newId } from "../model/content-factories";
import { textEditGroupKey, type EditorHistoryOptions } from "../model/editor-history";
import {
  ensureBlockContentIntegrity,
  flattenSectionConcepts,
  mapAllConcepts,
  withAddedApartadoContent,
  withAddedBlockContent,
  withDuplicatedConcepts,
} from "../model/section-content";
import type { EditorState } from "./use-editor-state";

/** Block, concept and apartado edits: add, update, remove, link and reorder. */
export function useBlockMutations({
  updateSectionBlocks,
  updateSections,
}: Pick<EditorState, "updateSectionBlocks" | "updateSections">) {
  /** A new block, or one ready made (an alternative method) when it is given. */
  const addBlock = (sectionId: string, ready?: Block) => {
    updateSectionBlocks(sectionId, (blocks) => {
      if (sectionId !== "caratula") return [...blocks, ready ?? createBlock()];
      return withCaratulaBlockAdded(blocks, createBlock(UNTITLED_CARATULA_CONCEPT));
    });
  };

  const updateBlock = (sectionId: string, blockId: string, patch: Partial<Block>) => {
    updateSectionBlocks(
      sectionId,
      (blocks) => blocks.map((block) => (block.id === blockId ? { ...block, ...patch } : block)),
      { groupKey: textEditGroupKey(`block:${blockId}`, patch) },
    );
  };

  const removeBlock = (sectionId: string, blockId: string) => {
    updateSectionBlocks(sectionId, (blocks) => {
      return blocks.filter((block) => block.id !== blockId);
    });
  };

  const addConcept = (sectionId: string, blockId: string, type?: ConceptCreationKind) => {
    updateSectionBlocks(sectionId, (blocks) =>
      blocks.map((block) => {
        if (block.id !== blockId) return block;
        const newConcept = asCoverLine(blockId, createConcept(sectionId === "caratula" ? UNTITLED_CARATULA_CONCEPT : undefined, type));
        // Persist both ContentLayoutV2 and BlockFlowV2 atomically
        return withAddedBlockContent(
          { ...block, concepts: [...block.concepts, newConcept] },
          { type: "concept", id: newConcept.id },
        );
      }),
    );
  };

  const addConceptFromExisting = (
    sectionId: string,
    blockId: string,
    source: Concept,
    mode: "copy" | "full" | "value",
    apartadoId?: string,
  ) => {
    updateSections((current) => {
      const linkedConcepts = linkConceptToCollection(flattenConcepts(current), source.id, newId(), mode);
      const linkedConcept = linkedConcepts.at(-1);
      if (!linkedConcept || linkedConcepts.length === flattenConcepts(current).length) return current;

      const byId = new Map(linkedConcepts.map((concept) => [concept.id, concept]));
      return current.map((section) => ({
        ...section,
        blocks: section.blocks.map((block) => {
          const nextBlock = {
            ...block,
            concepts: block.concepts.map((concept) => byId.get(concept.id) ?? concept),
      apartados: block.apartados.map((subBlock) => ({
              ...subBlock,
              concepts: subBlock.concepts.map((concept) => byId.get(concept.id) ?? concept),
            })),
          };

          const added = { type: "concept" as const, id: linkedConcept.id };
          if (section.id === sectionId && block.id === blockId && !apartadoId) {
            return withAddedBlockContent({ ...nextBlock, concepts: [...nextBlock.concepts, asCoverLine(blockId, linkedConcept)] }, added);
          }

          if (section.id === sectionId && block.id === blockId && apartadoId) {
            return {
              ...nextBlock,
              apartados: nextBlock.apartados.map((subBlock) =>
                subBlock.id === apartadoId
                  ? withAddedApartadoContent({ ...subBlock, concepts: [...subBlock.concepts, linkedConcept] }, added)
                  : subBlock,
              ),
            };
          }

          return nextBlock;
        }),
      }));
    });
  };

  const flattenConcepts = (sectionsToRead: AppSection[]) =>
    flattenSectionConcepts(sectionsToRead);

  const applyLinkedConcepts = (
    updater: (concepts: Concept[]) => Concept[],
    options?: EditorHistoryOptions,
  ) => {
    updateSections((current) => {
      const updated = updater(flattenConcepts(current));
      const byId = new Map(updated.map((concept) => [concept.id, concept]));
      return mapAllConcepts(current, (concept) => byId.get(concept.id) ?? concept);
    }, { normalize: false, ...options });
  };

  const updateConceptEverywhere = (conceptId: string, patch: Partial<Pick<Concept, "label" | "value">>) => {
    applyLinkedConcepts(
      (concepts) => applyConceptUpdateEverywhere(concepts, conceptId, patch)
        // Written by hand, a concept the calculation fills stops following it, also when it shares its datum with another.
        .map((concept, index) => (concept.id === conceptId && patch.value !== undefined && concepts[index].value !== patch.value
          && (concept.calculationKey || isSummaryConcept(concept)) && !concept.calculationUnlinked ? { ...concept, calculationUnlinked: true } : concept)),
      { groupKey: textEditGroupKey(`linked-concept:${conceptId}`, patch) },
    );
  };

  const editConceptOnlyHere = (conceptId: string, patch: Partial<Pick<Concept, "label" | "value">>) => {
    applyLinkedConcepts(
      (concepts) => applyConceptEditOnlyHere(concepts, conceptId, patch),
      { groupKey: textEditGroupKey(`concept:${conceptId}`, patch) },
    );
  };

  const unlinkConceptEverywhere = (conceptId: string) => {
    applyLinkedConcepts((concepts) =>
      concepts.map((concept) => (concept.id === conceptId ? unlinkConcept(concept, concepts) : concept)),
    );
  };

  const changeConceptRelation = (conceptId: string, mode: ExistingConceptRelationMode, sourceConceptId?: string) => {
    applyLinkedConcepts((concepts) => changeExistingConceptRelation(concepts, conceptId, mode, sourceConceptId));
  };

  /** «Relación» on many concepts at once, whatever each is linked to (video 9.7, 09:21), in one step of «Deshacer». */
  const changeConceptsRelation = (conceptIds: string[], mode: RelationMode, isCalculated: (concept: Concept) => boolean) => {
    applyLinkedConcepts((concepts) => applyRelationToConcepts(concepts, conceptIds, mode, isCalculated));
  };

  /** A formula belongs to the value: it is set on every concept linked to this one's value. */
  const setConceptFormula = (conceptId: string, patch: Partial<Concept>) => {
    applyLinkedConcepts((concepts) => applyConceptFormulaEverywhere(concepts, conceptId, patch.formula, patch.value));
  };

  const updateConcept = (
    sectionId: string,
    blockId: string,
    conceptId: string,
    patch: Partial<Concept>,
  ) => {
    if ("formula" in patch) {
      setConceptFormula(conceptId, patch);
      return;
    }
    updateSectionBlocks(
      sectionId,
      (blocks) =>
        blocks.map((block) => {
          if (block.id !== blockId) return block;

          const updatedConcepts = block.concepts.map((concept) =>
            concept.id === conceptId ? { ...concept, ...withManualConclusionEdit(getCanonicalSectionKey(sectionId), concept, patch) } : concept,
          );

          // When layoutSpan toggles, also update ContentLayoutV2 structure
          // so the visual layout matches the metadata.
          let updatedContentLayout = block.contentLayout;
          if (
            patch.layoutSpan !== undefined &&
            isContentLayout(block.contentLayout)
          ) {
            // Operate on the STORED layout directly — do NOT re-normalize via
            // resolveContentLayout, which can append missing content and
            // reorder items, breaking the flat order invariant.
            const v2Result = patch.layoutSpan === "full"
              ? setItemFullRowPreservingOrder(block.contentLayout, conceptId)
              : mergeItemToAdjacentRow(block.contentLayout, conceptId);
            if (v2Result.changed) {
              updatedContentLayout = v2Result.layout;
            }
          }

          return {
            ...block,
            concepts: updatedConcepts,
            contentLayout: updatedContentLayout,
          };
        }),
      { groupKey: textEditGroupKey(`concept:${conceptId}`, patch), normalize: false },
    );
  };

  const removeConcept = (sectionId: string, blockId: string, conceptId: string) => {
    updateSectionBlocks(sectionId, (blocks) =>
      blocks.map((block) => {
        if (block.id !== blockId) return block;
        const updated = { ...block, concepts: block.concepts.filter((concept) => concept.id !== conceptId) };
        return ensureBlockContentIntegrity(updated);
      }),
    );
  };

  /** The same change to several concepts of a Block or Apartado at once, as one step of the history. */
  const updateConcepts = (
    sectionId: string,
    blockId: string,
    conceptIds: readonly string[],
    patch: Partial<Concept> | ((concept: Concept) => Partial<Concept>),
    apartadoId?: string,
  ) => {
    const chosen = new Set(conceptIds);
    const patchOf = (concept: Concept) => (typeof patch === "function" ? patch(concept) : patch);
    const apply = (concepts: Concept[]) => concepts.map((concept) => (chosen.has(concept.id) ? { ...concept, ...patchOf(concept) } : concept));
    updateSectionBlocks(
      sectionId,
      (blocks) =>
        blocks.map((block) => {
          if (block.id !== blockId) return block;
          if (!apartadoId) return { ...block, concepts: apply(block.concepts) };
          return {
            ...block,
            apartados: block.apartados.map((subBlock) => (subBlock.id === apartadoId ? { ...subBlock, concepts: apply(subBlock.concepts) } : subBlock)),
          };
        }),
      { normalize: false },
    );
  };

  /** Several concepts of a Block or Apartado deleted at once, as one step of the history. */
  const removeConcepts = (sectionId: string, blockId: string, conceptIds: readonly string[], apartadoId?: string) => {
    const chosen = new Set(conceptIds);
    updateSectionBlocks(sectionId, (blocks) =>
      blocks.map((block) => {
        if (block.id !== blockId) return block;
        if (!apartadoId) {
          return ensureBlockContentIntegrity({ ...block, concepts: block.concepts.filter((concept) => !chosen.has(concept.id)) });
        }
        return {
          ...block,
          apartados: block.apartados.map((subBlock) => {
            if (subBlock.id !== apartadoId) return subBlock;
            const updated = { ...subBlock, concepts: subBlock.concepts.filter((concept) => !chosen.has(concept.id)) };
            return { ...updated, contentLayout: resolveContentLayout(updated) };
          }),
        };
      }),
    );
  };

  /** A copy of each concept right after it, independent of the original (no link), as one step of the history. */
  const duplicateConcepts = (sectionId: string, blockId: string, conceptIds: readonly string[], apartadoId?: string) => {
    const chosen = new Set(conceptIds);
    const copiesOf = (concepts: Concept[]) =>
      new Map(concepts.filter((concept) => chosen.has(concept.id)).map((concept) => [concept.id, asCoverLine(apartadoId ? "" : blockId, { ...copyConceptAsIndependent(concept, newId()), options: concept.options })]));
    updateSectionBlocks(sectionId, (blocks) =>
      blocks.map((block) => {
        if (block.id !== blockId) return block;
        if (!apartadoId) return withDuplicatedConcepts(block, copiesOf(block.concepts));
        return {
          ...block,
          apartados: block.apartados.map((subBlock) => (subBlock.id === apartadoId ? withDuplicatedConcepts(subBlock, copiesOf(subBlock.concepts)) : subBlock)),
        };
      }),
    );
  };

  const addApartado = (sectionId: string, blockId: string) => {
    updateSectionBlocks(sectionId, (blocks) =>
      blocks.map((block) =>
        block.id === blockId ? { ...block, apartados: [...block.apartados, createApartado()] } : block,
      ),
    );
  };

  const updateApartado = (
    sectionId: string,
    blockId: string,
    apartadoId: string,
    patch: Partial<Apartado>,
  ) => {
    updateSectionBlocks(
      sectionId,
      (blocks) =>
        blocks.map((block) =>
          block.id === blockId
            ? {
                ...block,
                apartados: block.apartados.map((subBlock) =>
                  subBlock.id === apartadoId ? { ...subBlock, ...patch } : subBlock,
                ),
              }
            : block,
        ),
      { groupKey: textEditGroupKey(`subBlock:${apartadoId}`, patch) },
    );
  };

  const removeApartado = (sectionId: string, blockId: string, apartadoId: string) => {
    updateSectionBlocks(sectionId, (blocks) =>
      blocks.map((block) => {
        if (block.id !== blockId) return block;
        // 1. Remove SubBlock from apartados array
        const nextSubBlocks = block.apartados.filter((subBlock) => subBlock.id !== apartadoId);
        // 2. Clean up BlockFlowV2 refs — normalize removes stale apartado refs
        let nextBlockFlow = block.blockFlow;
        if (nextBlockFlow && isBlockFlowV2(nextBlockFlow)) {
          const cleanedBlock = { ...block, apartados: nextSubBlocks };
          nextBlockFlow = normalizeBlockFlowV2(cleanedBlock, nextBlockFlow);
        }
        return {
          ...block,
          apartados: nextSubBlocks,
          blockFlow: nextBlockFlow,
        };
      }),
    );
  };

  const addSubConcept = (sectionId: string, blockId: string, apartadoId: string, type?: ConceptCreationKind) => {
    updateSectionBlocks(sectionId, (blocks) =>
      blocks.map((block) =>
        block.id === blockId
          ? {
              ...block,
              apartados: block.apartados.map((subBlock) => {
                if (subBlock.id !== apartadoId) return subBlock;
                const newConcept = createConcept(undefined, type);
                return withAddedApartadoContent(
                  { ...subBlock, concepts: [...subBlock.concepts, newConcept] },
                  { type: "concept", id: newConcept.id },
                );
              }),
            }
          : block,
      ),
    );
  };

  const updateSubConcept = (
    sectionId: string,
    blockId: string,
    apartadoId: string,
    conceptId: string,
    patch: Partial<Concept>,
  ) => {
    if ("formula" in patch) {
      setConceptFormula(conceptId, patch);
      return;
    }
    updateSectionBlocks(
      sectionId,
      (blocks) =>
        blocks.map((block) =>
          block.id === blockId
            ? {
                ...block,
                apartados: block.apartados.map((subBlock) =>
                  subBlock.id === apartadoId
                    ? {
                        ...subBlock,
                        concepts: subBlock.concepts.map((concept) =>
                          concept.id === conceptId ? { ...concept, ...withManualConclusionEdit(getCanonicalSectionKey(sectionId), concept, patch) } : concept,
                        ),
                      }
                    : subBlock,
                ),
              }
            : block,
        ),
      { groupKey: textEditGroupKey(`concept:${conceptId}`, patch), normalize: false },
    );
  };

  const removeSubConcept = (
    sectionId: string,
    blockId: string,
    apartadoId: string,
    conceptId: string,
  ) => {
    updateSectionBlocks(sectionId, (blocks) =>
      blocks.map((block) =>
        block.id === blockId
          ? {
              ...block,
              apartados: block.apartados.map((subBlock) => {
                if (subBlock.id !== apartadoId) return subBlock;
                const updated = {
                  ...subBlock,
                  concepts: subBlock.concepts.filter((concept) => concept.id !== conceptId),
                };
                // Reconcile content layout to remove the stale ref
                return { ...updated, contentLayout: resolveContentLayout(updated) };
              }),
            }
          : block,
      ),
    );
  };

  /**
   * "Desvincular" / "Volver a vincular" of a concept the conclusion fills:
   * unlinked, the calculation leaves its value; linked again, the next sync
   * writes the calculation's.
   */
  const setConceptCalculationLink = (sectionId: string, conceptId: string, linked: boolean) => {
    const apply = (concepts: Concept[]) =>
      concepts.map((concept) => {
        if (concept.id !== conceptId) return concept;
        if (!linked) return { ...concept, calculationUnlinked: true };
        const { calculationUnlinked: _unlinked, ...rest } = concept;
        return rest;
      });
    updateSectionBlocks(
      sectionId,
      (blocks) =>
        blocks.map((block) => ({
          ...block,
          concepts: apply(block.concepts),
          apartados: block.apartados.map((subBlock) => ({ ...subBlock, concepts: apply(subBlock.concepts) })),
        })),
      { normalize: false },
    );
  };

  const onBlockDragEnd = (sectionId: string, event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    updateSectionBlocks(sectionId, (blocks) => {
      const oldIndex = blocks.findIndex((block) => block.id === active.id);
      const newIndex = blocks.findIndex((block) => block.id === over.id);
      return arrayMove(blocks, oldIndex, newIndex);
    });
  };

  const moveBlock = (sectionId: string, blockId: string, direction: -1 | 1) => {
    updateSectionBlocks(sectionId, (blocks) => {
      // Every block moves, the carátula's assumptions and conclusion too (video 5.5); the company header stays first.
      const movableBlocks = blocks.filter((block) => block.id !== COMPANY_HEADER_BLOCK_ID);
      const currentPosition = movableBlocks.findIndex((block) => block.id === blockId);
      const targetBlock = movableBlocks[currentPosition + direction];
      if (currentPosition < 0 || !targetBlock) return blocks;
      const currentIndex = blocks.findIndex((block) => block.id === blockId);
      const targetIndex = blocks.findIndex((block) => block.id === targetBlock.id);
      return arrayMove(blocks, currentIndex, targetIndex);
    });
  };

  return {
    addApartado,
    addBlock,
    addConcept,
    addConceptFromExisting,
    addSubConcept,
    changeConceptRelation,
    changeConceptsRelation,
    duplicateConcepts,
    editConceptOnlyHere,
    moveBlock,
    onBlockDragEnd,
    removeApartado,
    removeBlock,
    removeConcept,
    removeConcepts,
    removeSubConcept,
    setConceptCalculationLink,
    unlinkConceptEverywhere,
    updateApartado,
    updateBlock,
    updateConcept,
    updateConceptEverywhere,
    updateConcepts,
    updateSubConcept,
  };
}
