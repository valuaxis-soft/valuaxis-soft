import { NextResponse } from "next/server";
import { z } from "zod";
import { SUSPENSION_CAUSES, type SuspensionCause } from "@/features/account/standing/account-standing-rules";
import {
  AccountStandingError,
  applySuspension,
  endRestriction,
  noticeSuspension,
  recordClosureByEmail,
  recordDelivery,
  recordSuspensionResponse,
  terminateAccount,
} from "@/features/account/standing/account-standing.service";
import { internalError, readJsonBody } from "@/lib/api-response";
import { requireOperatorApi } from "@/security/guards/operator-guard";

const email = z.string().trim().email("Escribe un correo válido.").max(180);
const id = z.string().uuid();
const note = z.string().trim().max(2000);
const causes = Object.keys(SUSPENSION_CAUSES) as [SuspensionCause, ...SuspensionCause[]];

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("baja-por-correo"), email }).strict(),
  z
    .object({
      action: z.literal("aviso"),
      email,
      cause: z.enum(causes),
      detail: z.string().trim().max(2000).optional(),
      urgent: z.boolean(),
    })
    .strict(),
  z.object({ action: z.literal("aplicar"), id }).strict(),
  z.object({ action: z.literal("respuesta"), id, response: z.string().trim().min(1, "Escribe la respuesta.").max(2000) }).strict(),
  // An inactive account: the day the person asked by email (Terms 14.1: within twelve hours).
  z.object({ action: z.literal("reactivar"), id, requestedAt: z.iso.datetime({ offset: true }).optional(), note: note.optional() }).strict(),
  // A suspension clarified, or an identity verified (the note says how).
  z.object({ action: z.literal("levantar"), id, note: note.optional() }).strict(),
  z.object({ action: z.literal("entrega"), id, detail: z.string().trim().min(1, "Escribe qué se entregó.").max(2000) }).strict(),
  z.object({ action: z.literal("terminar"), id, detail: note.optional() }).strict(),
]);

/**
 * The operator's actions on /operador/cuentas (docs/CUENTAS.md): record a
 * closure asked for by email, notice or apply a suspension, write down the
 * person's answer or a delivery of reports, reactivate or lift, and terminate
 * after a suspension. Operator only (OPERATOR_EMAILS); anyone else gets 404.
 * Every action is audited.
 */
export async function POST(request: Request) {
  try {
    const auth = await requireOperatorApi("/api/operador/cuentas");
    if (!auth.ok) return auth.response;
    const body = await readJsonBody(request, actionSchema, { maxBytes: 10_000 });
    if (!body.ok) return body.response;
    const operator = { id: auth.user.id, organizationId: auth.user.organizationId };
    const input = body.data;

    const data =
      input.action === "baja-por-correo"
        ? await recordClosureByEmail(operator, input.email)
        : input.action === "aviso"
          ? await noticeSuspension(operator, input)
          : input.action === "aplicar"
            ? await applySuspension(operator, input.id)
            : input.action === "respuesta"
              ? await recordSuspensionResponse(operator, input.id, input.response)
              : input.action === "entrega"
                ? await recordDelivery(operator, input.id, input.detail)
                : input.action === "terminar"
                  ? await terminateAccount(operator, input.id, input.detail ?? null)
                  : input.action === "reactivar"
                    ? await endRestriction(operator, input.id, "REACTIVACION", new Date(), {
                        requestedAt: input.requestedAt ? new Date(input.requestedAt) : null,
                        note: input.note,
                      })
                    : await endRestriction(operator, input.id, "ACLARADA", new Date(), { note: input.note });
    return NextResponse.json({ data }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof AccountStandingError) return NextResponse.json({ error: error.message }, { status: error.status });
    return internalError("OPERATOR_ACCOUNTS", error, "No se pudo completar la acción.");
  }
}
