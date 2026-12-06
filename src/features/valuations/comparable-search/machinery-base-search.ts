/**
 * «En la base del despacho» for the machinery panel (video 9.17, obs. 5): the
 * same search of the firm's base as /comparables, held to the machinery class
 * («Maquinaria y equipo», vehicles included) of the user's organization.
 */
import type { AuthUser } from "@/features/auth/model";
import { prisma } from "@/infrastructure/database/prisma-client";
import { findValuation } from "../calculation/access";
import { listComparableBase, type ComparableBasePage } from "../comparable-base/comparable-base.service";
import { parseComparableListParams } from "../comparable-base/comparable-list-params";

/** Rows of one page of the search. */
export const MACHINERY_BASE_PAGE_SIZE = 20;

export async function searchMachineryBase(
  publicId: string,
  user: Pick<AuthUser, "organizationId">,
  query: { q: string; operacion: string; page: string },
): Promise<ComparableBasePage & { page: number; pageSize: number }> {
  // Not found for another organization's valuation: the base is searched only from one's own.
  await findValuation(prisma, publicId, user.organizationId);
  const params = parseComparableListParams({ q: query.q, operacion: query.operacion, page: query.page, clase: "MAQUINARIA", orden: "reciente" });
  const page = await listComparableBase(user.organizationId, { ...params, assetClass: "MAQUINARIA" }, { pageSize: MACHINERY_BASE_PAGE_SIZE });
  return { ...page, page: params.page, pageSize: MACHINERY_BASE_PAGE_SIZE };
}
