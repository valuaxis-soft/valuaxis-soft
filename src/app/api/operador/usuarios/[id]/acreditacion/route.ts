import { NextResponse } from "next/server";
import { z } from "zod";
import { ACADEMIC_LEVELS } from "@/features/accreditation/accreditation-rules";
import { AccreditationError, resolveAccreditationAsOperator } from "@/features/accreditation/accreditation.service";
import { internalError, readJsonBody, tooManyRequests } from "@/lib/api-response";
import { requireOperatorApi } from "@/security/guards/operator-guard";
import { clientIp, createRateLimiter } from "@/security/rate-limit/rate-limiter";

/** A review is a person reading the SEP: 30 decisions a minute per operator is plenty. */
const reviewLimiter = createRateLimiter({ limit: 30, windowMs: 60 * 1000 });

const reason = z.string().trim().min(1, "Escribe el motivo.").max(500, "El motivo es de hasta 500 caracteres.");

const actionSchema = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("aprobar"),
      level: z.enum(ACADEMIC_LEVELS, "Elige el nivel de la cédula."),
      program: z.string().trim().min(1, "Escribe el programa como lo dice la constancia.").max(300),
      /** Whether the program is in valuation: the operator confirms it (the page suggests it from the program's name). */
      valuationProgram: z.boolean(),
    })
    .strict(),
  z.object({ action: z.literal("rechazar"), reason }).strict(),
  z.object({ action: z.literal("revocar"), reason }).strict(),
]);

const DECISION = { aprobar: "approve", rechazar: "reject", revocar: "revoke" } as const;

/**
 * The operator's review of one person's accreditation (docs/ACREDITACION.md):
 * approve a request in review with the grade of the constancia, reject it
 * with a reason, or revoke an accreditation. The same rules as the script;
 * the person is notified. Operator only (OPERATOR_EMAILS); anyone else gets
 * 404. Every decision is audited with the operator.
 */
export async function POST(request: Request, { params }: RouteContext<"/api/operador/usuarios/[id]/acreditacion">) {
  try {
    const { id } = await params;
    const auth = await requireOperatorApi(`/api/operador/usuarios/${id}/acreditacion`);
    if (!auth.ok) return auth.response;
    if (!z.uuid().safeParse(id).success) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
    const limit = reviewLimiter.consume(`operator-accreditation:${auth.user.id}`);
    if (!limit.allowed) return tooManyRequests(limit.retryAfterSeconds);
    const body = await readJsonBody(request, actionSchema, { maxBytes: 5_000 });
    if (!body.ok) return body.response;
    const input = body.data;

    const data = await resolveAccreditationAsOperator(
      { id: auth.user.id, name: auth.user.name, email: auth.user.email, organizationId: auth.user.organizationId },
      {
        userPublicId: id,
        decision: DECISION[input.action],
        reason: input.action === "aprobar" ? null : input.reason,
        grade: input.action === "aprobar" ? { level: input.level, program: input.program, valuationProgram: input.valuationProgram } : null,
        ip: clientIp(request.headers),
        userAgent: request.headers.get("user-agent"),
      },
    );
    return NextResponse.json({ data }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof AccreditationError) return NextResponse.json({ error: error.message }, { status: error.status });
    return internalError("OPERATOR_ACCREDITATION", error, "No se pudo registrar la decisión.");
  }
}
