import { NextResponse } from "next/server";
import { z } from "zod";
import { MAX_GIFT_CREDITS, isValidDiscountPercent } from "@/features/billing/operator-benefit-rules";
import { OperatorBenefitError, giftCredits, removeUserDiscount, setUserDiscount } from "@/features/billing/operator-benefits.service";
import { internalError, readJsonBody } from "@/lib/api-response";
import { requireOperatorApi } from "@/security/guards/operator-guard";

const actionSchema = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("regalo"),
      organizationId: z.string().uuid(),
      credits: z.number().int().min(1, "Regala al menos un avalúo.").max(MAX_GIFT_CREDITS, `Regala hasta ${MAX_GIFT_CREDITS} avalúos.`),
      description: z.string().trim().min(1, "Escribe la descripción que verá el usuario.").max(300),
    })
    .strict(),
  z
    .object({
      action: z.literal("descuento"),
      percent: z.number().refine(isValidDiscountPercent, "El descuento va de 0.5 % a 99.5 %, en medios por ciento."),
      reason: z.string().trim().max(500).optional(),
    })
    .strict(),
  z.object({ action: z.literal("quitar-descuento") }).strict(),
]);

/**
 * The operator's gifts and discounts for one user (docs/COBRO.md): gift
 * Avalúos Disponibles to one of the user's spaces, set the user's discount on
 * the unit price, or remove it. Operator only (OPERATOR_EMAILS); anyone else
 * gets 404. Every action is audited with the operator.
 */
export async function POST(request: Request, { params }: RouteContext<"/api/operador/usuarios/[id]/beneficios">) {
  try {
    const { id } = await params;
    const auth = await requireOperatorApi(`/api/operador/usuarios/${id}/beneficios`);
    if (!auth.ok) return auth.response;
    if (!z.string().uuid().safeParse(id).success) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
    const body = await readJsonBody(request, actionSchema, { maxBytes: 5_000 });
    if (!body.ok) return body.response;
    const operator = { id: auth.user.id, email: auth.user.email, organizationId: auth.user.organizationId };
    const input = body.data;

    const data =
      input.action === "regalo"
        ? await giftCredits(operator, { userPublicId: id, organizationPublicId: input.organizationId, credits: input.credits, description: input.description })
        : input.action === "descuento"
          ? await setUserDiscount(operator, { userPublicId: id, percent: input.percent, reason: input.reason })
          : await removeUserDiscount(operator, { userPublicId: id });
    return NextResponse.json({ data }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof OperatorBenefitError) return NextResponse.json({ error: error.message }, { status: error.status });
    return internalError("OPERATOR_BENEFITS", error, "No se pudo completar la acción.");
  }
}
