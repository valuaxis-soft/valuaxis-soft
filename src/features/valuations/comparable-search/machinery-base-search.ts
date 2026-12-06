/**
 * «En la base del despacho» for the machinery panel (video 9.17, obs. 5): the
 * same search of the firm's base as /comparables, held to the machinery class
 * («Maquinaria y equipo», vehicles included) of the user's organization, with
 * the quick filters of a machine: kind, brand and year (QA of 6 dic 2026:
 * «uniformarlo» with the window of a property market).
 */
import { z } from "zod";

import type { AuthUser } from "@/features/auth/model";
import { prisma } from "@/infrastructure/database/prisma-client";
import { findValuation } from "../calculation/access";
import { listComparableBase, type ComparableBasePage } from "../comparable-base/comparable-base.service";
import { parseComparableListParams } from "../comparable-base/comparable-list-params";

/** Rows of one page of the search. */
export const MACHINERY_BASE_PAGE_SIZE = 20;

const text = (max: number) => z.string().trim().max(max).optional().default("");
const year = z.union([z.literal(""), z.string().regex(/^\d{4}$/, "El año va con cuatro cifras.")]).optional().default("");

/** The query string of GET …/maquinaria/base, as the dialog sends it. */
export const machineryBaseQuerySchema = z.object({
  q: text(200),
  operacion: z.enum(["", "VENTA", "RENTA"]).optional().default(""),
  tipoBien: text(80),
  marca: text(80),
  anioDesde: year,
  anioHasta: year,
  page: z.string().regex(/^\d{1,4}$/).optional().default("1"),
});
export type MachineryBaseQuery = z.input<typeof machineryBaseQuerySchema>;

export async function searchMachineryBase(
  publicId: string,
  user: Pick<AuthUser, "organizationId">,
  query: MachineryBaseQuery,
): Promise<ComparableBasePage & { page: number; pageSize: number }> {
  // Not found for another organization's valuation: the base is searched only from one's own.
  await findValuation(prisma, publicId, user.organizationId);
  const parsed = machineryBaseQuerySchema.parse(query);
  const params = parseComparableListParams({
    q: parsed.q, operacion: parsed.operacion, page: parsed.page, clase: "MAQUINARIA", orden: "reciente",
    tipoBien: parsed.tipoBien, marca: parsed.marca, anioDesde: parsed.anioDesde, anioHasta: parsed.anioHasta,
  });
  const page = await listComparableBase(user.organizationId, { ...params, assetClass: "MAQUINARIA" }, { pageSize: MACHINERY_BASE_PAGE_SIZE });
  return { ...page, page: params.page, pageSize: MACHINERY_BASE_PAGE_SIZE };
}
