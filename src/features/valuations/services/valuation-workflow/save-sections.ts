import { Prisma } from "@prisma/client";
import { prisma } from "@/infrastructure/database/prisma-client";
import type { AuthUser } from "@/features/auth/model";
import { isRemovedSectionConfig } from "@/features/valuations/metadata";
import {
  getCanonicalSectionKey,
  isCustomSectionId,
  isRequiredSectionKey,
  sectionKeyToWorkspaceId,
} from "@/features/valuations/sections/section-registry";
import { saveCaratula } from "./caratula";
import { limitDbText } from "./db-values";
import {
  softDeleteMissingChildren,
  softDeleteMissingRootNodes,
  syncConcepts,
  syncImages,
  upsertDocumentNode,
} from "./document-nodes";
import { syncTablesForNode } from "./document-tables";
import { withUniqueNodeKeys } from "./node-keys";
import { ValuationWorkflowError } from "./errors";
import {
  createPersistenceStats,
  getDocumentPersistenceCatalogs,
  logPersistenceStats,
} from "./persistence-context";
import type { CaratulaPayload, SectionPayload, Tx } from "./types";
import { initializeWorkingVersionStructure } from "./working-version";
import { exclusionKey, recomputeConclusion, reportExclusionsOf } from "@/features/valuations/calculation/conclusion.service";
import { excludedReportApproaches } from "@/features/valuations/services/report-approaches";
import { INTANGIBLE_REFUSAL_MESSAGE, documentTitles, intangibleConclusiveName, newIntangibleTitle } from "@/features/valuations/services/intangible-labels";

/**
 * A full valuation writes hundreds of rows (blocks, concepts, tables, cells);
 * Prisma's 5 s default cut long documents short and the save failed whole.
 */
const SAVE_TRANSACTION_OPTIONS = { maxWait: 10_000, timeout: 60_000 };

export async function saveValuationSections(input: {
  publicId: string;
  organizationId: number;
  sections: SectionPayload[];
  user: AuthUser;
  caratula?: CaratulaPayload;
}) {
  // The names of the concluded values may not conclude on intangibles (24 Nov 2026); the editor refuses them first.
  if (intangibleConclusiveName(input.sections)) throw new ValuationWorkflowError(INTANGIBLE_REFUSAL_MESSAGE, 400);
  return prisma.$transaction(async (tx) => {
    const debug = process.env.VALUATION_SAVE_DEBUG === "1";
    const stats = createPersistenceStats(input.sections);
    if (debug) console.log("[VALUATION_SECTIONS] Starting saveValuationSections", {
      publicId: input.publicId,
      organizationId: input.organizationId,
      sections: input.sections.length,
      caratula: Boolean(input.caratula),
    });

    const avaluo = await tx.avaluo.findFirst({
      where: {
        UIdentificadorPublico: input.publicId,
        IdOrganizacion: input.organizationId,
        BActivo: true,
        DFechaEliminacion: null,
      },
      select: { IdAvaluo: true, IdVersionTrabajo: true, BBloqueado: true },
    });
    if (!avaluo) {
      console.error("[VALUATION_SECTIONS] Avaluo no encontrado", { publicId: input.publicId, organizationId: input.organizationId });
      throw new ValuationWorkflowError("Avaluo no encontrado", 404);
    }
    if (avaluo.BBloqueado) {
      console.error("[VALUATION_SECTIONS] Avaluo bloqueado", { publicId: input.publicId });
      throw new ValuationWorkflowError("El avaluo esta bloqueado", 409);
    }

    // Titles of sections, blocks and subbloques and names of the boxes of values (15 Dec 2026): one that values
    // intangibles is refused only when it is new to the document, so what a valuation already had keeps saving.
    // Read before the registry sync below, which writes the configuration of the registry sections again.
    // The saved document is read only when the one sent has such a title.
    if (newIntangibleTitle(input.sections, []) && newIntangibleTitle(input.sections, avaluo.IdVersionTrabajo ? await savedTitles(tx, avaluo.IdVersionTrabajo) : [])) {
      throw new ValuationWorkflowError(INTANGIBLE_REFUSAL_MESSAGE, 400);
    }

    // An approach turned on or off for the dictamen changes what the conclusion may use. Read
    // before the registry sync below, which resets the configuration of the registry sections.
    const exclusionsBefore = avaluo.IdVersionTrabajo ? exclusionKey(await reportExclusionsOf(tx, avaluo.IdVersionTrabajo)) : "";
    // Creates the working version when it is missing and syncs the registry sections.
    const versionId = await initializeWorkingVersionStructure({ avaluoId: avaluo.IdAvaluo, userId: input.user.id, tx });
    if (debug) console.log("[VALUATION_SECTIONS] versionId resolved", { versionId, idVersionTrabajo: avaluo.IdVersionTrabajo });
    await writeVersionSections(tx, versionId, input.sections, stats);
    const exclusionsAfter = exclusionKey(excludedReportApproaches(
      input.sections.map((section) => ({ id: section.id ?? section.label ?? "", excludedFromReport: section.excludedFromReport })),
    ));
    if (exclusionsAfter !== exclusionsBefore) await recomputeConclusion(tx, versionId);

    if (input.caratula) {
      await saveCaratula({ versionId, payload: input.caratula, tx });
    }

    logPersistenceStats(stats);
    return { versionId, sections: input.sections.length, stats };
  }, SAVE_TRANSACTION_OPTIONS);
}

/**
 * The titles the saved document has, and the names written in its boxes of
 * values: from the sections as they were sent last (their configuration) and
 * from the rows themselves, the deleted blocks too, so one brought back with
 * «Deshacer» is not new.
 */
async function savedTitles(tx: Tx, versionId: number): Promise<string[]> {
  const sections = await tx.seccionDocumento.findMany({
    where: { IdVersionAvaluo: versionId },
    select: {
      SNombre: true,
      JConfiguracion: true,
      nodos: {
        where: { tipoNodoDocumento: { SClave: { in: ["BLOQUE", "SUBBLOQUE"] } } },
        select: { STitulo: true, tablasDocumentos: { select: { JConfiguracion: true } } },
      },
    },
  });
  return sections.flatMap((section) => [
    section.SNombre,
    ...documentTitles([(section.JConfiguracion ?? {}) as SectionPayload]),
    ...section.nodos.map((node) => node.STitulo),
    ...documentTitles([{ blocks: [{ tables: section.nodos.flatMap((node) => node.tablasDocumentos.map((table) => ({ schema: (table.JConfiguracion as { schema?: unknown } | null)?.schema }))) }] }]),
  ]);
}

/**
 * Writes the sections into the version's document tree: what is sent is
 * stored, what a section no longer holds is marked deleted. Also starts a new
 * valuation from a template's document.
 */
export async function writeVersionSections(
  tx: Tx,
  versionId: number,
  sections: SectionPayload[],
  stats = createPersistenceStats(sections),
) {
  const debug = process.env.VALUATION_SAVE_DEBUG === "1";
  const catalogs = await getDocumentPersistenceCatalogs(tx);
  for (const [index, sent] of sections.entries()) {
    // Repeated ids (a croquis image copied with its block) would share one node: each gets its own.
    const { section, renamed } = withUniqueNodeKeys(sent);
    if (renamed.length) console.warn("[VALUATION_SECTIONS] repeated ids renamed", { versionId, section: section.id, renamed });
    // A section the appraiser added keeps its own id as key; the registry's aliases do not apply to it.
    const custom = Boolean(section.id && isCustomSectionId(section.id));
    const canonical = custom ? section.id! : getCanonicalSectionKey(section.id ?? section.label ?? `section-${index + 1}`);
    const key = custom ? canonical : sectionKeyToWorkspaceId(canonical);
    // The editor's save carries every section and none says it is required: taken from it, the flag was cleared and nothing could be concluded.
    const required = !custom && isRequiredSectionKey(canonical);
    const existingSection = custom
      ? await tx.seccionDocumento.findUnique({
          where: { IdVersionAvaluo_SClave: { IdVersionAvaluo: versionId, SClave: key } },
          select: { IdSeccionDocumento: true, SClave: true, IOrden: true },
        })
      : await findSectionByCanonicalKey(tx, versionId, canonical, debug);
    if (debug) console.log("[VALUATION_SECTIONS] resolved section for payload", {
      canonical,
      sectionId: section.id,
      sectionLabel: section.label,
      foundSectionId: existingSection?.IdSeccionDocumento,
      foundSectionKey: existingSection?.SClave,
    });
    const savedSection = existingSection
      ? await tx.seccionDocumento.update({
          where: { IdSeccionDocumento: existingSection.IdSeccionDocumento },
          data: {
            SNombre: limitDbText(section.title ?? key, 220),
            IOrden: section.sortOrder ?? index,
            BVisible: section.enabled ?? true,
            BObligatoria: required,
            BEliminable: custom,
            JConfiguracion: section as Prisma.InputJsonObject,
          },
        })
      : await tx.seccionDocumento.create({
          data: {
            IdVersionAvaluo: versionId,
            SClave: key,
            SNombre: limitDbText(section.title ?? key, 220),
            IOrden: section.sortOrder ?? index,
            BVisible: section.enabled ?? true,
            BObligatoria: required,
            BEliminable: custom,
            JConfiguracion: section as Prisma.InputJsonObject,
          },
        });

    for (const [blockIndex, block] of (section.blocks ?? []).entries()) {
      const blockKey = block.id ?? `${key}-block-${blockIndex + 1}`;
      const node = await upsertDocumentNode({
        tx,
        catalogs,
        sectionId: savedSection.IdSeccionDocumento,
        parentId: null,
        key: blockKey,
        title: block.title ?? blockKey,
        order: block.sortOrder ?? blockIndex,
        visible: block.enabled ?? true,
        required: block.required ?? false,
        kind: "block",
        dataTypeKey: "TEXTO_LARGO",
        config: block,
        stats,
      });
      await syncConcepts({
        tx,
        catalogs,
        sectionId: savedSection.IdSeccionDocumento,
        parentId: node.IdNodoDocumento,
        concepts: block.concepts ?? [],
        stats,
      });
      await syncTablesForNode({
        tx,
        catalogs,
        nodeId: node.IdNodoDocumento,
        tables: block.tables ?? [],
        stats,
      });
      await syncImages({
        tx,
        catalogs,
        sectionId: savedSection.IdSeccionDocumento,
        parentId: node.IdNodoDocumento,
        images: block.images ?? [],
        stats,
      });

      for (const [subBlockIndex, subBlock] of (block.subBlocks ?? []).entries()) {
        const subBlockKey = subBlock.id ?? `${blockKey}-subblock-${subBlockIndex + 1}`;
        const subBlockNode = await upsertDocumentNode({
          tx,
          catalogs,
          sectionId: savedSection.IdSeccionDocumento,
          parentId: node.IdNodoDocumento,
          key: subBlockKey,
          title: subBlock.title ?? subBlockKey,
          order: subBlock.sortOrder ?? subBlockIndex,
          visible: subBlock.enabled ?? true,
          required: false,
          kind: "subBlock",
          dataTypeKey: "TEXTO_LARGO",
          config: subBlock,
          stats,
        });
        await syncConcepts({
          tx,
          catalogs,
          sectionId: savedSection.IdSeccionDocumento,
          parentId: subBlockNode.IdNodoDocumento,
          concepts: subBlock.concepts ?? [],
          stats,
        });
        await syncTablesForNode({
          tx,
          catalogs,
          nodeId: subBlockNode.IdNodoDocumento,
          tables: subBlock.tables ?? [],
          stats,
        });
        await syncImages({
          tx,
          catalogs,
          sectionId: savedSection.IdSeccionDocumento,
          parentId: subBlockNode.IdNodoDocumento,
          images: subBlock.images ?? [],
          stats,
        });
        await softDeleteMissingChildren({
          tx,
          parentId: subBlockNode.IdNodoDocumento,
          keepKeys: [
            ...(subBlock.concepts ?? []).map((concept, conceptIndex) =>
              concept.id ?? `${subBlockKey}-concept-${conceptIndex + 1}`,
            ),
            ...(subBlock.images ?? []).map((image, imageIndex) => image.id ?? `${subBlockKey}-image-${imageIndex + 1}`),
          ],
          stats,
        });
      }

      await softDeleteMissingChildren({
        tx,
        parentId: node.IdNodoDocumento,
        keepKeys: [
          ...(block.concepts ?? []).map((concept, conceptIndex) =>
            concept.id ?? `${blockKey}-concept-${conceptIndex + 1}`,
          ),
          ...(block.subBlocks ?? []).map((subBlock, subBlockIndex) =>
            subBlock.id ?? `${blockKey}-subblock-${subBlockIndex + 1}`,
          ),
          ...(block.images ?? []).map((image, imageIndex) => image.id ?? `${blockKey}-image-${imageIndex + 1}`),
        ],
        stats,
      });
    }

    await softDeleteMissingRootNodes({
      tx,
      sectionId: savedSection.IdSeccionDocumento,
      keepKeys: (section.blocks ?? []).map((block, blockIndex) =>
        block.id ?? `${key}-block-${blockIndex + 1}`,
      ),
      stats,
    });
  }

  await removeMissingCustomSections(tx, versionId, sections);
}

/**
 * A section the appraiser added and then deleted is not in the payload any
 * more: it is kept, hidden and marked removed, so the read skips it. Registry
 * sections are never removed.
 */
async function removeMissingCustomSections(tx: Tx, versionId: number, sections: SectionPayload[]) {
  const sent = new Set(sections.map((section) => section.id).filter((id): id is string => Boolean(id)));
  const persisted = await tx.seccionDocumento.findMany({
    where: { IdVersionAvaluo: versionId },
    select: { IdSeccionDocumento: true, SClave: true, JConfiguracion: true },
  });
  for (const section of persisted) {
    if (!isCustomSectionId(section.SClave) || sent.has(section.SClave) || isRemovedSectionConfig(section.JConfiguracion)) continue;
    const config = section.JConfiguracion && typeof section.JConfiguracion === "object" && !Array.isArray(section.JConfiguracion)
      ? section.JConfiguracion
      : {};
    await tx.seccionDocumento.update({
      where: { IdSeccionDocumento: section.IdSeccionDocumento },
      data: { BVisible: false, JConfiguracion: { ...config, removed: true } as Prisma.InputJsonObject },
    });
  }
}

async function findSectionByCanonicalKey(client: Tx, versionId: number, canonical: string, debug = false) {
  const sections = await client.seccionDocumento.findMany({
    where: { IdVersionAvaluo: versionId },
    select: { IdSeccionDocumento: true, SClave: true, IOrden: true },
  });

  const candidates = sections.filter((section) => getCanonicalSectionKey(section.SClave) === canonical);
  if (debug && candidates.length > 1) {
    console.log("[VALUATION_SECTIONS] duplicate persisted section keys for canonical", {
      canonical,
      candidates,
    });
  }

  const selected = [...candidates].sort((a, b) => {
    if (a.IOrden !== b.IOrden) return a.IOrden - b.IOrden;
    return a.IdSeccionDocumento - b.IdSeccionDocumento;
  })[0] ?? null;

  if (debug && selected) {
    console.log("[VALUATION_SECTIONS] selected persisted section", {
      canonical,
      selectedSectionId: selected.IdSeccionDocumento,
      selectedSectionKey: selected.SClave,
    });
  }

  return selected;
}
