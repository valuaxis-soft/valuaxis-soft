/**
 * «Exportar Excel» of the machinery market (V8.13, 05:31: «en rentas falta
 * exportar Excel… no me tienen las mismas funciones»): the offers of the
 * valuation, one row each, as the real estate markets export theirs, in the
 * layout «Importar Excel» reads back (machinery-offer-import.ts; 16 Dec
 * 2026). Contact, phone and e-mail are the advertiser's personal data: they
 * go only to users who can edit comparables (canExportContact), and the
 * import never reads them. The template is the same sheet without offers.
 */
import ExcelJS from "exceljs";

import { MACHINERY_MAX_OFFERS } from "./machinery-schemas";
import { machineryOfferCell, machineryOfferExportColumns, MACHINERY_OFFER_COLUMNS, type MachineryOfferColumn } from "./machinery-offer-import";
import type { MachineryOfferDto } from "./machinery-types";

const SHEET_NAME = "Ofertas de maquinaria";

/** The header row and one row per offer, as the workbook writes them; without contact for who may not take it out. */
export function machineryOfferRows(offers: readonly MachineryOfferDto[], includeContact: boolean) {
  const columns = machineryOfferExportColumns(includeContact);
  return {
    headers: columns.map((column) => column.header),
    widths: columns.map((column) => column.width),
    rows: offers.map((offer) => columns.map((column) => machineryOfferCell(offer, column))),
  };
}

const FORMATS: Partial<Record<MachineryOfferColumn["kind"], string>> = { rate: "0.00%", factor: "0.00" };

function offersSheet(workbook: ExcelJS.Workbook, title: string, columns: readonly MachineryOfferColumn[], rows: Array<Array<string | number | null>>) {
  const sheet = workbook.addWorksheet(SHEET_NAME);
  sheet.addRow([title]).font = { bold: true };
  const header = sheet.addRow(columns.map((column) => column.header));
  header.font = { bold: true };
  for (const row of rows) sheet.addRow(row);
  columns.forEach((column, index) => {
    const sheetColumn = sheet.getColumn(index + 1);
    sheetColumn.width = column.width;
    if (column.key === "price") sheetColumn.numFmt = "$#,##0.00";
    const format = FORMATS[column.kind];
    if (format) sheetColumn.numFmt = format;
  });
  sheet.views = [{ state: "frozen", ySplit: 2 }];
  return sheet;
}

/** The workbook «Ofertas de maquinaria» of a valuation. */
export async function buildMachineryOffersWorkbook(offers: readonly MachineryOfferDto[], options: { includeContact: boolean; folio: string }) {
  const { rows } = machineryOfferRows(offers, options.includeContact);
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Valuaxis";
  offersSheet(workbook, `Ofertas de maquinaria del avalúo ${options.folio}`, machineryOfferExportColumns(options.includeContact), rows);
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

/** «Descargar plantilla» of «Importar Excel»: the sheet to fill, without contact columns, and its instructions. */
export async function buildMachineryOffersTemplate() {
  const columns = MACHINERY_OFFER_COLUMNS.filter((column) => !column.contact && !column.exportOnly);
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Valuaxis";
  offersSheet(workbook, "Ofertas de maquinaria", columns, []);
  const help = workbook.addWorksheet("Instrucciones");
  help.columns = [{ width: 32 }, { width: 80 }];
  help.addRow(["Ofertas del mercado de maquinaria"]).font = { bold: true, size: 13 };
  help.addRow([]);
  help.addRow(["Cómo llenarlo", "Una oferta por renglón en la hoja «Ofertas de maquinaria», debajo de los encabezados. No cambies los encabezados."]);
  help.addRow(["Exportar y volver a importar", "El archivo de «Exportar Excel» se puede editar y subir aquí mismo: se lee igual."]);
  help.addRow(["Máximo", `${MACHINERY_MAX_OFFERS} ofertas por mercado.`]);
  help.addRow(["Datos de contacto", "No se importan: contacto, teléfono y correo del anunciante se capturan en el avalúo."]);
  help.addRow(["Factores propios", "Los factores que agregaste a la homologación se capturan en su tabla después de importar."]);
  help.addRow([]);
  help.addRow(["Columna", "Qué va"]).font = { bold: true };
  for (const column of columns) help.addRow([column.header, column.hint]);
  return Buffer.from(await workbook.xlsx.writeBuffer());
}
