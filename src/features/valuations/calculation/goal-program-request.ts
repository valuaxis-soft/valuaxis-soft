/**
 * «Resolver como LINGO» of the goal programming block of «Método» (video
 * 9.15, 06:08: «programación por metas, cómo lo encuentro»): the criteria and
 * prices the appraiser wrote in its table, solved on the server by the same
 * HiGHS model the alternative methods of a property use
 * (engine/goal-programming.ts). Nothing is stored: the coefficients come
 * back to be written in the table of the block, where he sees and changes them.
 */
import { z } from "zod";

import type { AuthUser } from "@/features/auth/model";
import { prisma } from "@/infrastructure/database/prisma-client";
import { goalProgramProblem, readGoalSolution, type GoalProgrammingOutcome } from "../engine/goal-programming";
import { findValuation } from "./access";
import { solveGoalProgram } from "./goal-programming-solver";
import { MAX_STATISTICAL_COMPARABLES, MAX_STATISTICAL_VARIABLES } from "./statistical-types";

const figure = z.number().finite().min(-1e12).max(1e12);

export const goalProgramRequestSchema = z.object({
  variables: z.array(z.string().trim().min(1).max(80)).min(1, "Indica al menos un criterio.").max(MAX_STATISTICAL_VARIABLES),
  subject: z.array(figure),
  observations: z.array(z.object({ id: z.string().trim().min(1).max(40), x: z.array(figure), y: figure }))
    .max(MAX_STATISTICAL_COMPARABLES),
});

export type GoalProgramRequest = z.infer<typeof goalProgramRequestSchema>;

/** The goal program of the data sent, solved, for a valuation of the user's firm. */
export async function solveGoalProgramRequest(publicId: string, user: Pick<AuthUser, "organizationId">, input: GoalProgramRequest): Promise<GoalProgrammingOutcome> {
  // Only for a valuation of his firm: it reads nothing of it, but answers no one else.
  await prisma.$transaction((tx) => findValuation(tx, publicId, user.organizationId));
  const estimation = { dependent: "Precio", variables: input.variables, subject: input.subject, observations: input.observations };
  const stated = goalProgramProblem(estimation);
  if (!stated.ok) return { ok: false, reason: stated.reason };
  return readGoalSolution(estimation, await solveGoalProgram(stated.problem));
}
