/**
 * The words a market and the income approach use for what is valued. A real
 * estate valuation speaks of buildings, land and square metres; a machinery
 * or vehicle valuation that uses the same rent market and income approach
 * speaks of equipment, vehicles and rentable units (video 9.11, 16:53–18:54:
 * «Mercado renta… va a ser equipo maquinaria en renta», «superficie rentable:
 * no hay superficies… es más bien unidades rentables de la maquinaria»).
 *
 * Pure: no React, no side effects.
 */
import { COMPARABLE_TYPE_LABELS, isRentComparableType, type ComparableType } from "./market-types";

/** What the valuation values: real estate (the default), machinery and equipment, or a vehicle. */
export type ValuedGoods = "inmueble" | "maquinaria" | "vehiculo";

/** From the flags the workspace already has: a machinery valuation, and whether it is of a vehicle. */
export const valuedGoodsOf = (machinery: boolean, vehicle = false): ValuedGoods => (!machinery ? "inmueble" : vehicle ? "vehiculo" : "maquinaria");

/** A machine or a vehicle: no surfaces, no land. */
export const isMovableGoods = (goods: ValuedGoods | undefined): goods is "maquinaria" | "vehiculo" => goods === "maquinaria" || goods === "vehiculo";

/** «equipo o maquinaria» / «vehículos», in lower case. */
const movableName = (goods: "maquinaria" | "vehiculo") => (goods === "vehiculo" ? "vehículos" : "equipo o maquinaria");

/** The name of a market: «Inmuebles en renta» or, valuing a machine, «Equipo o maquinaria en renta». */
export function comparableTypeLabel(type: ComparableType, goods?: ValuedGoods): string {
  if (!isMovableGoods(goods)) return COMPARABLE_TYPE_LABELS[type];
  const name = movableName(goods);
  return `${name.charAt(0).toLocaleUpperCase("es-MX")}${name.slice(1)} ${isRentComparableType(type) ? "en renta" : "en venta"}`;
}

/** «(EQUIPO O MAQUINARIA EN RENTA)», after the titles of a market's pages. */
export const goodsMarketScope = (type: ComparableType, goods: "maquinaria" | "vehiculo") =>
  `(${comparableTypeLabel(type, goods).toLocaleUpperCase("es-MX")})`;

/** The rentable quantity of the subject and its rent unit: surfaces in m² for real estate, units for a machine. */
export function rentableWords(goods?: ValuedGoods) {
  return isMovableGoods(goods)
    ? { rentable: "Unidades rentables", subject: "Unidades rentables del sujeto", perMonth: "/unidad/mes", unitRent: "$/unidad/mes", squareMetres: false as const }
    : { rentable: "Superficie rentable", subject: "Superficie rentable del sujeto", perMonth: "/m²/mes", unitRent: "$/m²/mes", squareMetres: true as const };
}

/**
 * The pages of a market, named for a machine or a vehicle: «MERCADO DE RENTAS
 * (EQUIPO O MAQUINARIA EN RENTA)», «BIENES SIMILARES EN RENTA», units in
 * place of square metres. Only the names change; the calculation is the same.
 */
export function movablePageWords(type: ComparableType, goods: "maquinaria" | "vehiculo") {
  const rent = isRentComparableType(type);
  const name = movableName(goods);
  const operation = rent ? "en renta" : "en venta";
  const scope = goodsMarketScope(type, goods);
  return {
    title: rent ? `MERCADO DE RENTAS ${scope}` : `ENFOQUE COMPARATIVO DE MERCADO ${scope}`,
    offerTitle: `BIENES SIMILARES ${operation.toLocaleUpperCase("es-MX")}`,
    offerIntro: `Nivel de oferta observada durante la investigación de mercado de ${rent ? "rentas de " : ""}${name}.`,
    intro: `Comparables de ${name} ${operation} semejantes en uso al sujeto que se valúa.`,
    area: rent ? "UNIDADES RENTABLES" : "UNIDADES",
    shortArea: rent ? "UNID. RENTABLES" : "UNIDADES",
    unit: rent ? "$/unidad/mes" : "$/unidad",
    baseArea: "Unidades tipo",
    subject: "Unidades del sujeto",
    subjectArea: rent ? "Unidades rentables del sujeto" : "Unidades del sujeto",
    adopted: rent ? "Renta homologada a utilizar" : "Valor homologado a utilizar",
    value: rent ? "RENTA MENSUAL ESTIMADA DEL SUJETO" : `VALOR COMPARATIVO DE MERCADO ${scope}`,
  };
}

/**
 * What a market still lacks, said for what is valued: a machine has no
 * surface, it has units (video 9.11, 16:53; QA of 4 Dec 2026).
 */
export function goodsMarketReason(reason: string, type: ComparableType, goods?: ValuedGoods): string {
  if (!isMovableGoods(goods)) return reason;
  return reason
    .replace("la superficie del sujeto", `las ${movablePageWords(type, goods).subjectArea.toLocaleLowerCase("es-MX")}`)
    .replace("con superficie y precio", "con sus unidades y su precio");
}

/**
 * The rent markets of a machinery or vehicle valuation: one, the comparables
 * of similar equipment for rent; there is no land to rent (video 9.11:
 * «Agregar mercado de terrenos en renta» in a vehicle's valuation).
 */
export const MACHINERY_RENT_TYPES: ComparableType[] = ["INMUEBLE_RENTA"];
