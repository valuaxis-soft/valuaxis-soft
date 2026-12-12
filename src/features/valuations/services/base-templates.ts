/**
 * The Provider's base templates («plantillas base»; Términos y condiciones de
 * uso 1.3 and 1.6, Licencia de uso del software 17.3 and 17.6): two of them,
 * «Terreno urbano con construcción» and «Equipo y maquinaria». Each one is
 * only a structure, the sections, blocks, subbloques and concepts of a
 * valuation and their order, without information, images, values or data
 * (base-template-document.ts builds it and empties it). The appraiser chooses
 * one when creating a valuation, or a template of his own, and adapts it all.
 *
 * Pure and safe for the browser: the creation form lists them from here.
 */
import type { AppraisalClass } from "./appraisal-subject";

export const BASE_TEMPLATE_KEYS = ["TERRENO_URBANO_CONSTRUCCION", "EQUIPO_MAQUINARIA"] as const;

export type BaseTemplateKey = (typeof BASE_TEMPLATE_KEYS)[number];

export type BaseTemplate = {
  key: BaseTemplateKey;
  /** As the legal documents name it. */
  name: string;
  /** What it is for, under its name on the choice screen. */
  description: string;
  /** The «Clase de avalúo» it is built for: choosing it proposes that class. */
  appraisalClass: Extract<AppraisalClass, "INMUEBLE" | "MAQUINARIA">;
};

export const BASE_TEMPLATES: readonly BaseTemplate[] = [
  {
    key: "TERRENO_URBANO_CONSTRUCCION",
    name: "Terreno urbano con construcción",
    description: "Carátula, terreno, construcciones, enfoques de costos, mercado e ingresos, conclusión y anexos.",
    appraisalClass: "INMUEBLE",
  },
  {
    key: "EQUIPO_MAQUINARIA",
    name: "Equipo y maquinaria",
    description: "Carátula de la máquina o el equipo, enfoques de costos y de mercado de maquinaria, conclusión y anexos.",
    appraisalClass: "MAQUINARIA",
  },
];

/** What the choice screen says of every template, word for word as the legal documents ask. */
export const BASE_TEMPLATE_NOTICE = "Esta plantilla es solo una estructura para empezar. Adáptela y capture en ella su propia información.";

export function baseTemplateOf(key: string | null | undefined): BaseTemplate | null {
  return BASE_TEMPLATES.find((template) => template.key === key) ?? null;
}

/** The base template a «Clase de avalúo» starts on: machinery's for machinery, the real estate one for the rest. */
export function baseTemplateForClass(appraisalClass: AppraisalClass): BaseTemplateKey {
  return appraisalClass === "MAQUINARIA" ? "EQUIPO_MAQUINARIA" : "TERRENO_URBANO_CONSTRUCCION";
}
