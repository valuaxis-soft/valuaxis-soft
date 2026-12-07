/**
 * Sends to the end of the dictamen, after the chapters, the annexes of ONE
 * valuation, named by its public id or its folio; a concluded one too (its
 * final version). Only the order of its sections changes (`IOrden`); nothing
 * else of it nor of any other valuation. Made for the valuation concluded
 * with an annex before the conclusion (audio of 4 Dec 2026, 21:11).
 * A dry run unless --apply is given: it prints the order now and after.
 *
 *   pnpm valuations:annexes-last --folio PTTCH10-0026                 what would change
 *   pnpm valuations:annexes-last --folio PTTCH10-0026 --org 12 --apply
 *   pnpm valuations:annexes-last --id <identificador público> --apply
 *   pnpm valuations:annexes-last --folio PTTCH10-0026 --org 10 --anexo "FOTOGRAFÍAS SUJETO"
 *
 * A section is an annex by where it is: one with no role marked that was left
 * before the conclusion prints as a chapter, so the script sees nothing to
 * move. --anexo "<título>" (repeatable; title as the script lists it, or the
 * section's id) takes it to just after the conclusion, where it is an annex.
 *
 * Inside the production container: node --import tsx scripts/ops/anexos-al-final.ts --folio … [--apply]
 */
import { applyAnnexOrder, findAnnexOrderValuations, planAnnexOrder } from "../../src/features/valuations/services/annex-order.service";
import { prisma } from "../../src/infrastructure/database/prisma-client";

function parseArgs(argv: string[]) {
  let apply = false;
  let publicId: string | undefined;
  let folio: string | undefined;
  let organizationId: number | null = null;
  const markAsAnnex: string[] = [];
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--apply") apply = true;
    else if (arg === "--dry-run") apply = false;
    else if (arg === "--id") publicId = argv[++index];
    else if (arg === "--folio") folio = argv[++index];
    else if (arg === "--org") organizationId = Number.parseInt(argv[++index] ?? "", 10) || null;
    else if (arg === "--anexo") markAsAnnex.push(argv[++index] ?? "");
  }
  return { apply, publicId, folio, organizationId, markAsAnnex };
}

const line = (section: { title: string; role: string; removed: boolean }, index: number) =>
  `  ${String(index + 1).padStart(2)}. ${section.role === "annex" ? "[anexo]    " : "[capítulo] "}${section.title}${section.removed ? " (eliminada, no se imprime)" : ""}`;

async function main() {
  const { apply, publicId, folio, organizationId, markAsAnnex } = parseArgs(process.argv.slice(2));
  const found = await findAnnexOrderValuations({ publicId, folio, organizationId });
  if (!found.length) {
    console.log("No se encontró el avalúo. Nada que cambiar.");
    process.exitCode = 1;
    return;
  }
  if (found.length > 1) {
    console.log(`El folio ${folio} está en ${found.length} avalúos; di cuál con --org <id> o usa --id:`);
    for (const valuation of found) console.log(`  --org ${valuation.IdOrganizacion}  --id ${valuation.UIdentificadorPublico}`);
    process.exitCode = 1;
    return;
  }
  const plan = await planAnnexOrder(found[0], { markAsAnnex });
  const { valuation } = plan;
  console.log(`Avalúo ${valuation.folio} (org ${valuation.organizationId}, ${valuation.concluded ? "concluido" : "abierto"}), versión ${valuation.versionId}.`);
  console.log("\nOrden ahora:");
  plan.before.forEach((section, index) => console.log(line(section, index)));
  if (!plan.changes.length) {
    console.log("\nLos anexos ya están al final. Nada que cambiar.");
    if (!markAsAnnex.length) console.log('Una sección sin papel marcado que quedó antes de la conclusión cuenta como capítulo. Si alguna de arriba es un anexo, nómbrala con --anexo "<título>".');
    return;
  }
  console.log(markAsAnnex.length ? `\nOrden con ${markAsAnnex.map((name) => `«${name}»`).join(", ")} como anexo y los anexos al final:` : "\nOrden con los anexos al final:");
  plan.after.forEach((section, index) => console.log(line(section, index)));
  console.log(`\nCambia el orden (IOrden) de ${plan.changes.length} secciones: ${plan.changes.map((change) => `${change.key} ${change.from}→${change.to}`).join(", ")}.`);
  if (!apply) {
    console.log("Simulación: no se escribió nada. Corre con --apply para cambiarlo.");
    console.log(afterNotes(plan).join("\n"));
    return;
  }
  const changed = await applyAnnexOrder(plan);
  console.log(`Listo: ${changed} secciones cambiaron de lugar. El dictamen y su PDF se imprimen ya con los anexos al final.`);
  console.log(afterNotes(plan).join("\n"));
}

/** What stays as it was, for the operator to tell the appraiser (QA of 6 dic 2026). */
function afterNotes(plan: Awaited<ReturnType<typeof planAnnexOrder>>) {
  const day = (date: Date) => date.toLocaleString("es-MX", { timeZone: "America/Mexico_City", dateStyle: "medium", timeStyle: "short" });
  const notes = [""];
  if (plan.storedPdfs.length) {
    notes.push(`Los ${plan.storedPdfs.length} PDF que ya están en el «Historial» de esta versión (${plan.storedPdfs.map((pdf) => day(pdf.at)).join(", ")}) conservan el orden anterior: no se cambian ni se borran, son el registro de lo que se entregó. El PDF que se descargue de nuevo sale con los anexos al final; pídele al valuador que lo descargue otra vez si va a reenviarlo.`);
  } else {
    notes.push("Esta versión no tiene PDF guardados en su «Historial»: el primero que se descargue ya sale con los anexos al final.");
  }
  if (plan.valuation.concluded && plan.contentHash) {
    notes.push("El hash de contenido que se guardó al concluir (SHashContenido de la versión) deja de coincidir con el contenido: es esperado y hoy nada lo verifica.");
  }
  return notes;
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
