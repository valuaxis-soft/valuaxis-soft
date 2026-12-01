/**
 * Lists the duplicates and versions made before the fix of 30 Nov 2026 that
 * may calculate or print something their source does not (a typed FRe or Edad,
 * the conservation, the precision, the cover image…), so the appraiser can be
 * told. Prints folios and counts, never the client's data. Read only: its
 * transaction cannot write, and there is no --apply.
 *
 *   pnpm valuations:review-copies              every organization
 *   pnpm valuations:review-copies --org <id>   only that organization
 *
 * Inside the production container: node --import tsx scripts/ops/revisar-copias.ts
 */
import { changesFactors, reviewCopies, type CopyReviewRow } from "../../src/features/valuations/services/copy-review.service";
import { prisma } from "../../src/infrastructure/database/prisma-client";

function parseArgs(argv: string[]) {
  let organizationId: number | null = null;
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === "--org") {
      organizationId = Number.parseInt(argv[++index] ?? "", 10) || null;
      if (!organizationId) {
        console.error("--org lleva el id de la organización.");
        process.exit(2);
      }
    } else if (argv[index] === "--apply") {
      console.error("No hay --apply: este script solo lee. Ver docs/OPERACION.md.");
      process.exit(2);
    }
  }
  return { organizationId };
}

const LOST: Array<[keyof CopyReviewRow["lost"], string]> = [
  ["resultantFactor", "FRe escrito"], ["ageFactor", "factor de edad escrito"], ["conservationState", "estado de conservación"],
  ["conservationRating", "calificación Ross-Heidecke"], ["extraFactors", "factores agregados"],
];

function describe(row: CopyReviewRow): string {
  const parts = LOST.filter(([key]) => row.lost[key]).map(([key, name]) => `${name}: ${row.lost[key]} construcción(es)`);
  if (changesFactors(row)) parts.push(row.costsSavedAgain ? "ya se volvió a guardar en costos" : "sin volver a guardar en costos");
  if (row.precisionDiffers) parts.push("otra precisión de cálculo");
  if (row.missingRuns) parts.push(`sin mediana homologada ni pasos guardados: ${row.missingRuns} mercado(s)`);
  if (row.missingCover) parts.push("sin imagen de portada");
  if (row.missingImages) parts.push(`faltan ${row.missingImages} imagen(es) de encabezado, datos o croquis`);
  if (row.tablesOfSource) parts.push(`${row.tablesOfSource} tabla(s) con renglones del original`);
  if (row.comparablesElsewhere) parts.push(`${row.comparablesElsewhere} comparable(s) registrados en el original`);
  const name = row.kind === "duplicado" ? `${row.sourceFolio} → ${row.copyFolio}` : `${row.copyFolio} (versión reabierta)`;
  return `[org ${row.organizationId}] ${name}${row.concluded ? " CONCLUIDO" : ""}: ${parts.join("; ")}.`;
}

async function main() {
  const { duplicates, versions, rows } = await reviewCopies(parseArgs(process.argv.slice(2)));
  const valued = rows.filter((row) => changesFactors(row) || row.precisionDiffers);
  const rest = rows.filter((row) => !valued.includes(row));
  console.log(`Copias revisadas: ${duplicates} duplicado(s) y ${versions} versión(es) reabierta(s). No se escribe nada.\n`);
  console.log(`Pueden dar OTRO VALOR que su original (avisar al valuador): ${valued.length}, de las cuales concluidas: ${valued.filter((row) => row.concluded).length}`);
  for (const row of valued) console.log(`  ${describe(row)}`);
  console.log(`\nMismo valor, pero les falta algo del original: ${rest.length}`);
  for (const row of rest) console.log(`  ${describe(row)}`);
  console.log("\nSe compara cada copia con su original como están hoy: un cambio hecho a propósito después de copiar también puede salir aquí.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
