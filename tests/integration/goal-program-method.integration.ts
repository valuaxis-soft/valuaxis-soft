/**
 * «Resolver como LINGO» of the goal programming of «Método» (video 9.15):
 * solved for a valuation of the user's firm only, with the client's workbook
 * giving LINGO's value. Invented valuation; the workbook's figures.
 */
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { goalProgramRequestSchema, solveGoalProgramRequest } from "../../src/features/valuations/calculation/goal-program-request";
import { createValuationFixture, prisma } from "./support";

after(() => prisma.$disconnect());

const REQUEST = {
  variables: ["M2T", "M2C", "NoPlantas", "VUR", "NoRec", "EdoCon", "Colonia"],
  subject: [137.24, 146.52, 2, 40, 3, 3, 1],
  observations: [
    [3450000, 106, 136, 2, 42, 3, 3, 4], [3850000, 204, 229, 2, 30, 5, 2, 1], [5150000, 176, 260, 2, 35, 3, 3, 3],
    [2490000, 77, 114, 2, 55, 3, 4, 1], [4850000, 180, 216, 2, 55, 4, 4, 4], [5500000, 140, 194, 3, 50, 3, 3, 4],
  ].map(([y, ...x], index) => ({ id: `C${index + 1}`, y, x })),
};

test("the goal programming of «Método» is solved as LINGO for a valuation of the firm, and for no other", async () => {
  const fixture = await createValuationFixture();
  const other = await createValuationFixture();
  const body = goalProgramRequestSchema.parse(REQUEST);
  const outcome = await solveGoalProgramRequest(fixture.publicId, fixture.user, body);
  assert.ok(outcome.ok);
  assert.ok(Math.abs(outcome.fit.estimate - 2874584.35) < 0.05, String(outcome.fit.estimate));
  assert.ok(Math.abs(outcome.fit.objective - 1149695.65) < 0.05, String(outcome.fit.objective));
  // Another firm's valuation is not found.
  await assert.rejects(solveGoalProgramRequest(other.publicId, fixture.user, body));
  // Missing data come back as a reason.
  const few = await solveGoalProgramRequest(fixture.publicId, fixture.user, { ...body, observations: body.observations.slice(0, 1) });
  assert.ok(!few.ok);
  assert.match(few.reason, /al menos 2 comparables/);
  assert.ok(!goalProgramRequestSchema.safeParse({ ...REQUEST, variables: [] }).success);
});
