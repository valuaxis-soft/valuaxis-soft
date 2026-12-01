/**
 * The firm's own settings kept as custom fields (devpware_campos_personalizados,
 * JSON): one row per organization and key. The first save of one creates it,
 * and two people saving it at once both succeed: the second one updates what
 * the first created (ON CONFLICT DO NOTHING, never a P2002, which would abort
 * the transaction it is in).
 */
import type { Prisma, PrismaClient } from "@prisma/client";

type Client = Prisma.TransactionClient | PrismaClient;

type FirmFieldDefinition = { key: string; name: string; description: string; section: string };

export async function writeFirmField(client: Client, organizationId: number, field: FirmFieldDefinition, configuration: Prisma.InputJsonObject) {
  const update = () => client.campoPersonalizado.updateMany({
    where: { IdOrganizacion: organizationId, SClave: field.key, DFechaEliminacion: null },
    data: { JConfiguracion: configuration },
  });
  if ((await update()).count) return;
  const dataType = await client.tipoDato.findUniqueOrThrow({ where: { SClave: "JSON" }, select: { IdTipoDato: true } });
  const created = await client.campoPersonalizado.createMany({
    data: [{
      IdOrganizacion: organizationId,
      IdTipoDato: dataType.IdTipoDato,
      SClave: field.key,
      SNombre: field.name,
      SDescripcion: field.description,
      SSeccionSugerida: field.section,
      JConfiguracion: configuration,
    }],
    skipDuplicates: true,
  });
  if (!created.count) await update();
}
