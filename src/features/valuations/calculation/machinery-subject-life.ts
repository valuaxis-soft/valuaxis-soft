/**
 * The age and the useful life of the good already captured in «I–III. DATOS»
 * («VIDA ÚTIL DEL BIEN»: Edad cronológica, Vida útil total), so the cost
 * capture starts from them and the subject of the market's characteristics
 * shows them (video 9.11, 00:00: «yo ya venía llenando la información del
 * sujeto… no sé de dónde lo toma»). It copies what was captured and
 * recommends nothing. Pure.
 */
import type { AppSection } from "../model";
import type { MachineryItemDto } from "./machinery-types";

export type MachinerySubjectLife = { age: number | null; usefulLife: number | null };

const normalize = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9 ]/gi, " ").replace(/\s+/g, " ").trim().toLowerCase();

const AGE_LABELS = ["edad cronologica", "edad", "edad del bien", "edad cronologica del bien"];
const LIFE_LABELS = ["vida util total", "vida util", "vut", "vida util total del bien"];

/** The first number of a captured value: «4 años» is 4, «30» is 30; none, null. */
const yearsOf = (value: string) => {
  const match = value.replace(/,/g, "").match(/\d+(\.\d+)?/);
  return match ? Number(match[0]) : null;
};

export function findMachinerySubjectLife(sections: ReadonlyArray<AppSection>): MachinerySubjectLife {
  const found: MachinerySubjectLife = { age: null, usefulLife: null };
  for (const section of sections) {
    if (section.enabled === false) continue;
    for (const block of section.blocks) {
      for (const concept of [...block.concepts, ...block.apartados.flatMap((apartado) => apartado.concepts)]) {
        const label = normalize(concept.label ?? "");
        const years = yearsOf(concept.value ?? "");
        if (years === null) continue;
        if (found.age === null && AGE_LABELS.includes(label)) found.age = years;
        if (found.usefulLife === null && LIFE_LABELS.includes(label)) found.usefulLife = years;
      }
    }
  }
  return found;
}

/** The subject of the market's characteristics: the cost capture's, and what it lacks of its lives from «Datos». */
export function subjectWithLife(item: MachineryItemDto, life: MachinerySubjectLife | null | undefined): MachineryItemDto {
  if (!life) return item;
  return { ...item, age: item.age ?? life.age, usefulLife: item.usefulLife ?? life.usefulLife };
}
