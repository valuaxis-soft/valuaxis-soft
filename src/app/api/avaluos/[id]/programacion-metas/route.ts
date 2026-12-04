import { NextResponse } from "next/server";
import { AUTH_PERMISSIONS } from "@/features/auth/model";
import { goalProgramRequestSchema, solveGoalProgramRequest } from "@/features/valuations/calculation/goal-program-request";
import { valuationErrorResponse } from "@/features/valuations/services/valuation-error-response";
import { readJsonBody } from "@/lib/api-response";
import { requireApiUser } from "@/security/guards/api-guard";
import { rateLimits } from "@/security/rate-limit/rate-limiter";

/**
 * «Resolver como LINGO» of the goal programming of «Método» (machinery,
 * video 9.15): solves the criteria and prices sent and gives back the
 * coefficients, deviations and value. Nothing is saved.
 */
export async function POST(request: Request, { params }: RouteContext<"/api/avaluos/[id]/programacion-metas">) {
  try {
    const auth = await requireApiUser(AUTH_PERMISSIONS.editValuations);
    if (!auth.ok) return auth.response;
    const limit = rateLimits.goalProgram.consume(`metas:${auth.user.id}`);
    if (!limit.allowed) {
      return NextResponse.json({ error: "Demasiadas solicitudes. Espera un momento y vuelve a intentarlo." }, { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } });
    }
    const body = await readJsonBody(request, goalProgramRequestSchema, { maxBytes: 200_000 });
    if (!body.ok) return body.response;
    const { id } = await params;
    return NextResponse.json({ data: await solveGoalProgramRequest(id, auth.user, body.data) });
  } catch (error) {
    return valuationErrorResponse("GOAL_PROGRAM_SOLVE", error, "No se pudo resolver la programación por metas.");
  }
}
