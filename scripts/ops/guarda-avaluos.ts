/**
 * Retention of concluded valuations (matrix 1.12; Terms 14.5; privacy notice
 * 8.3; docs/CUENTAS.md): the email thirty days before the retention expires
 * and, once expired (and thirty days after that email), the suppression of
 * the valuation with its images, captures, files and third-party and
 * advertiser data; its folio stays in the account's history. Prints counts
 * only, never folios or names. Meant for a daily cron (docs/OPERACION.md §21).
 *
 *   pnpm valuations:retention --dry-run            counts what it would do (the default)
 *   pnpm valuations:retention --apply              sends and suppresses, only with VALUATION_RETENTION_ENABLED=true
 *   pnpm valuations:retention --apply --lote=20    at most 20 actions this run (50 by default)
 *
 * Inside the production container: node --import tsx scripts/ops/guarda-avaluos.ts [--apply] [--lote=N]
 */
import { isValuationRetentionEnabled, runRetention } from "../../src/features/valuations/retention/retention.service";
import { prisma } from "../../src/infrastructure/database/prisma-client";

async function main() {
  const args = process.argv.slice(2);
  const wantsApply = args.includes("--apply") && !args.includes("--dry-run");
  const batch = Number(args.find((arg) => arg.startsWith("--lote="))?.slice("--lote=".length));
  const enabled = isValuationRetentionEnabled();
  if (wantsApply && !enabled) {
    console.log("VALUATION_RETENTION_ENABLED no está en «true»: no se envía ni se borra nada. Esto es lo que haría:");
  }
  const result = await runRetention({ apply: wantsApply, ...(Number.isInteger(batch) && batch > 0 ? { batchSize: batch } : {}) });
  const verb = result.applied ? "" : " (simulación)";
  console.log(`Avalúos concluidos en guarda revisados: ${result.reviewed}`);
  console.log(`Correos «descarga o respalda tu avalúo»${verb}: ${result.warnings}`);
  console.log(`Avalúos suprimidos al vencer su guarda${verb}: ${result.suppressed}`);
  if (result.deferred) console.log(`Pendientes para la siguiente corrida (lote lleno): ${result.deferred}`);
  if (result.applied) {
    console.log(`No se pudieron suprimir (quedan como estaban): ${result.blocked}`);
    console.log(`Archivos borrados del almacenamiento: ${result.filesDeleted}; con error: ${result.fileErrors}`);
    console.log(`Correos que fallaron (se reintentan mañana): ${result.failedEmails}`);
  } else if (!wantsApply) {
    console.log("Corre con --apply (y VALUATION_RETENTION_ENABLED=true) para enviar y suprimir.");
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
