import { NextResponse } from "next/server";
import { z } from "zod";
import { AUTH_PERMISSIONS } from "@/features/auth/model";
import { valuationEditRefusal } from "@/features/edit-lock/edit-lock.service";
import { readComparableFile, SpreadsheetError } from "@/features/valuations/calculation/comparable-workbook";
import { buildMachineryOffersTemplate } from "@/features/valuations/calculation/machinery-export";
import { parseMachineryOfferRows } from "@/features/valuations/calculation/machinery-offer-import";
import { getMachineryCalculation } from "@/features/valuations/calculation/machinery.service";
import { valuationErrorResponse } from "@/features/valuations/services/valuation-error-response";
import { prisma } from "@/infrastructure/database/prisma-client";
import { requireApiUser } from "@/security/guards/api-guard";
import { uploadRateLimitResponse } from "@/security/rate-limit/upload-limit";

const badRequest = (error: string) => NextResponse.json({ error }, { status: 400 });

const formSchema = z.object({
  file: z.instanceof(File, { message: "No se envió ningún archivo." }),
});

/** The valuation of this organization, if it is one of machinery. */
async function machineryValuation(id: string, organizationId: number) {
  const valuation = await prisma.avaluo.findFirst({
    where: { UIdentificadorPublico: id, IdOrganizacion: organizationId, BActivo: true, DFechaEliminacion: null },
    select: { BBloqueado: true },
  });
  return valuation;
}

/** «Descargar plantilla» of «Importar Excel» of the machinery market: the sheet to fill, without contact columns. */
export async function GET(_request: Request, { params }: RouteContext<"/api/avaluos/[id]/maquinaria/importar">) {
  try {
    const auth = await requireApiUser(AUTH_PERMISSIONS.viewValuations);
    if (!auth.ok) return auth.response;
    const { id } = await params;
    if (!(await machineryValuation(id, auth.user.organizationId))) return NextResponse.json({ error: "Avalúo no encontrado" }, { status: 404 });
    const buffer = await buildMachineryOffersTemplate();
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": 'attachment; filename="Plantilla-ofertas-maquinaria.xlsx"',
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return valuationErrorResponse("MACHINERY_IMPORT_TEMPLATE", error, "No se pudo descargar la plantilla de ofertas.");
  }
}

/**
 * «Importar Excel» of the machinery market (16 Dec 2026): reads the offers
 * of an .xlsx (the export or the template) or .csv and returns them with the
 * errors of each row. Nothing is saved here: the panel adds the offers to its
 * capture (or puts them in place of its offers, once confirmed) and saves it
 * as any change of its tables, with «Deshacer».
 */
export async function POST(request: Request, { params }: RouteContext<"/api/avaluos/[id]/maquinaria/importar">) {
  try {
    const auth = await requireApiUser(AUTH_PERMISSIONS.editValuations);
    if (!auth.ok) return auth.response;
    const held = await valuationEditRefusal(request, params, auth.user);
    if (held) return held;
    const limited = uploadRateLimitResponse(auth.user.id);
    if (limited) return limited;
    const { id } = await params;
    // The valuation must be this organization's and still editable before any file is read.
    const valuation = await machineryValuation(id, auth.user.organizationId);
    if (!valuation) return NextResponse.json({ error: "Avalúo no encontrado" }, { status: 404 });
    if (valuation.BBloqueado) return NextResponse.json({ error: "El avalúo está concluido; no se pueden cambiar sus ofertas." }, { status: 409 });
    const calculation = await getMachineryCalculation(id, auth.user.organizationId);
    if (!calculation.applies) return badRequest("Este avalúo no es de maquinaria y equipo.");
    const form = formSchema.safeParse({ file: (await request.formData()).get("file") });
    if (!form.success) return badRequest(form.error.issues[0]?.message ?? "No se envió ningún archivo.");

    const { rows } = await readComparableFile(Buffer.from(await form.data.file.arrayBuffer()), form.data.file.name);
    const preview = parseMachineryOfferRows(rows, calculation.market.fieldLabels ?? {});
    return NextResponse.json({ data: { preview } });
  } catch (error) {
    if (error instanceof SpreadsheetError) return badRequest(error.message);
    return valuationErrorResponse("MACHINERY_IMPORT", error, "No se pudo leer el archivo de ofertas.");
  }
}
