/** What names a valuation, read with its row: one select and one reading for the lists, the notices and the maps. */
import type { Prisma } from "@prisma/client";

import type { ValuationDisplayDto } from "@/features/firm/valuation-display.service";
import { municipalityOf, valuationIdentity } from "@/features/firm/valuation-identity";

export const namedValuationSelect = {
  UIdentificadorPublico: true,
  SFolio: true,
  STitulo: true,
  SNombreCliente: true,
  SNombrePropio: true,
  propiedadSujeto: { select: { JCaracteristicas: true, direccionesPropiedad: { where: { BEsDireccionActual: true }, select: { SDireccionCompleta: true, SMunicipio: true }, take: 1 } } },
} satisfies Prisma.AvaluoSelect;

type NamedRow = Prisma.AvaluoGetPayload<{ select: typeof namedValuationSelect }>;

/** The data that may name it. */
export function namedData(row: Omit<NamedRow, "UIdentificadorPublico">) {
  const address = row.propiedadSujeto?.direccionesPropiedad[0];
  const location = address?.SDireccionCompleta ?? "";
  return {
    folio: row.SFolio,
    title: row.STitulo,
    client: row.SNombreCliente ?? "",
    location,
    municipality: address?.SMunicipio?.trim() || municipalityOf(location),
    ownName: row.SNombrePropio,
  };
}

export const nameOfValuation = (row: Omit<NamedRow, "UIdentificadorPublico">, display: Pick<ValuationDisplayDto, "parts">) => valuationIdentity(namedData(row), display.parts);
