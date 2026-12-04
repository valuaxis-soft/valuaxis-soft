/**
 * Gives a firm's templates to other firms as their own (video 9.11, 14:38:
 * «mis plantillas que yo les voy a dar no llevan datos… la estructura, los
 * conceptos»): a copy of the version in use of each, without data of a client
 * or a property and without images, under the same name. A firm that already
 * has a template of that name keeps its own. A dry run unless --apply is given.
 *
 *   pnpm templates:share --from <org>                       lists what every other active firm would receive
 *   pnpm templates:share --from <org> --to <org> --apply    gives every template of <from> to <to>
 *   pnpm templates:share --from <org> --template <id> --all --apply
 *                                                           gives one template (its public id) to every other active firm
 *
 * Inside the production container: node --import tsx scripts/ops/compartir-plantillas.ts …
 */
import { copyTemplateToOrganization } from "../../src/features/valuations/services/valuation-template.service";
import { prisma } from "../../src/infrastructure/database/prisma-client";

function parseArgs(argv: string[]) {
  let apply = false;
  let all = false;
  let from: number | null = null;
  const to: number[] = [];
  const templates: string[] = [];
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const next = () => argv[++index] ?? "";
    if (arg === "--apply") apply = true;
    else if (arg === "--dry-run") apply = false;
    else if (arg === "--all") all = true;
    else if (arg === "--from") from = Number.parseInt(next(), 10) || null;
    else if (arg === "--to") to.push(Number.parseInt(next(), 10));
    else if (arg === "--template") templates.push(next());
  }
  return { apply, all, from, to: to.filter((id) => Number.isInteger(id) && id > 0), templates };
}

async function main() {
  const { apply, all, from, to, templates } = parseArgs(process.argv.slice(2));
  if (!from) throw new Error("Falta --from <id de la organización de origen>.");
  const sources = await prisma.plantillaAvaluo.findMany({
    where: {
      IdOrganizacion: from, BEsSistema: false, BActivo: true, DFechaEliminacion: null,
      ...(templates.length ? { UIdentificadorPublico: { in: templates } } : {}),
    },
    orderBy: { SNombre: "asc" },
    select: { UIdentificadorPublico: true, SNombre: true },
  });
  if (!sources.length) throw new Error("La organización de origen no tiene esas plantillas.");
  // Without --to: every other active firm (--all, or the dry run's list).
  const targets = to.length && !all
    ? to.filter((id) => id !== from)
    : (await prisma.organizacion.findMany({
      where: { IdOrganizacion: { not: from }, BActivo: true, DFechaEliminacion: null },
      orderBy: { IdOrganizacion: "asc" },
      select: { IdOrganizacion: true },
    })).map((row) => row.IdOrganizacion);
  if (apply && !to.length && !all) throw new Error("Con --apply, di a quién: --to <org> o --all.");

  let copied = 0;
  for (const target of targets) {
    for (const source of sources) {
      const name = `[org ${target}] "${source.SNombre}"`;
      if (!apply) {
        const taken = await prisma.plantillaAvaluo.findFirst({
          where: { IdOrganizacion: target, BActivo: true, DFechaEliminacion: null, SNombre: { equals: source.SNombre, mode: "insensitive" } },
          select: { IdPlantillaAvaluo: true },
        });
        console.log(`${name}: ${taken ? "ya tiene una con ese nombre, se queda la suya" : "la recibiría"} (dry run).`);
        continue;
      }
      const result = await copyTemplateToOrganization({ templatePublicId: source.UIdentificadorPublico, fromOrganizationId: from, toOrganizationId: target });
      if (result.status === "copied") copied += 1;
      console.log(`${name}: ${{
        copied: "recibida, sin datos ni imágenes",
        "name-taken": "ya tiene una con ese nombre, se queda la suya",
        "no-member": "no tiene miembros activos, se omite",
        "not-found": "la plantilla de origen no tiene documento, se omite",
      }[result.status]}.`);
    }
  }
  console.log(apply ? `Listo: ${copied} plantilla(s) entregada(s).` : `Dry run: ${sources.length} plantilla(s) para ${targets.length} organización(es). Usa --apply con --to o --all.`);
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
