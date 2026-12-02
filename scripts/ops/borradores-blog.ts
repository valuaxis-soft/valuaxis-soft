/**
 * Blog drafts written by AI (docs/BLOG.md, «Borradores con IA»): refreshes the
 * official series (Banxico, INEGI), reads the DOF's summary and the recent
 * publications, writes up to 3 drafts of new topics and emails who publishes.
 * Everything stays a draft. Prints counts and titles only. Meant for the cron (docs/OPERACION.md §23).
 *
 *   pnpm blog:drafts                     indicators and drafts
 *   pnpm blog:drafts --indicators-only   only the series (no AI, no cost): for a daily cron
 *
 * Inside the production container: node --import tsx scripts/ops/borradores-blog.ts [--indicators-only]
 */
import { BlogDraftsError, runBlogDraftBatch } from "../../src/features/blog/ai-drafts/blog-drafts.service";
import { refreshIndicators } from "../../src/features/blog/indicators/indicators.service";
import { prisma } from "../../src/infrastructure/database/prisma-client";

async function main() {
  if (process.argv.slice(2).includes("--indicators-only")) {
    const result = await refreshIndicators();
    for (const series of result.series) console.log(`${series.key}: ${series.points} valores, último ${series.last ?? "—"}${series.title ? ` (${series.title})` : ""}`);
    if (result.skipped.length) console.log(`Sin token: ${result.skipped.join(", ")}`);
    if (result.failed.length) console.log(`No se pudieron leer: ${result.failed.join(", ")}`);
    return;
  }
  const result = await runBlogDraftBatch({ onProgress: (phase) => console.log(`· ${phase}`) });
  console.log(`Borradores nuevos: ${result.created.length}`);
  for (const draft of result.created) console.log(`  - ${draft.title}`);
  for (const note of result.notes) console.log(note);
  console.log(`Tokens: ${result.usage.inputTokens} de entrada, ${result.usage.outputTokens} de salida; búsquedas web: ${result.usage.webSearches}; costo aproximado: USD ${result.usage.usd.toFixed(2)}; ${result.seconds} s.`);
}

main()
  .catch((error) => {
    console.error(error instanceof BlogDraftsError ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
