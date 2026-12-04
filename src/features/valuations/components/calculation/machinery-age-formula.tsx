"use client";

import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { AGE_FORMULA_UNREADABLE, ageFormulaReadable } from "@/features/valuations/calculation/machinery-types";
import {
  DEFAULT_MACHINERY_AGE_FORMULA,
  MACHINERY_AGE_METHOD_INFO,
  type MachineryAgeFormula,
  type MachineryAgeMethod,
} from "@/features/valuations/engine/machinery";
import { ConfigHint } from "../editor/editor-config-panel";
import { CommitCell } from "./commit-cell";

const BUILT_IN = Object.entries(MACHINERY_AGE_METHOD_INFO) as Array<[Exclude<MachineryAgeMethod, "none" | "custom">, { name: string; formula: string }]>;

/**
 * «Factor de edad (FEd)» of a machinery calculation (videos 9.9, 26:14, and
 * 9.11, 05:21): which formula gives it, each shown with its name and its
 * formula to recognize it at a glance, or the appraiser's own with E, VUT,
 * VUR and Fcal. «Sin factor de edad» is the FEd column taken out of the
 * homologation; choosing a formula puts it back. Nothing is recommended:
 * Ross-Heidecke is the book's and the one every capture had.
 */
export function MachineryAgeFormulaConfig(props: {
  id: string;
  value: MachineryAgeFormula | null | undefined;
  readOnly: boolean;
  /** Whether «Sin factor de edad» is offered (the market's FEd is a column that may go). */
  allowNone?: boolean;
  onChange: (formula: MachineryAgeFormula) => void;
}) {
  const chosen = props.value ?? DEFAULT_MACHINERY_AGE_FORMULA;
  const info = chosen.method === "custom" || chosen.method === "none" ? null : MACHINERY_AGE_METHOD_INFO[chosen.method];
  const readable = ageFormulaReadable(chosen);
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs" data-machinery-age-formula="">
      <label htmlFor={props.id} className="font-medium">Factor de edad (FEd)</label>
      <NativeSelect
        id={props.id}
        size="sm"
        disabled={props.readOnly}
        value={chosen.method}
        onChange={(event) => {
          const method = event.target.value as MachineryAgeMethod;
          props.onChange(method === "custom" ? { method, expression: chosen.expression ?? "" } : { method });
        }}
      >
        {BUILT_IN.map(([method, item]) => <NativeSelectOption key={method} value={method}>{item.name}</NativeSelectOption>)}
        <NativeSelectOption value="custom">Fórmula propia</NativeSelectOption>
        {props.allowNone ? <NativeSelectOption value="none">Sin factor de edad (columna quitada)</NativeSelectOption> : null}
      </NativeSelect>
      {info ? (
        <span className="rounded-sm border bg-background px-2 py-0.5 font-serif text-sm tabular-nums" data-age-formula-shown="">{info.formula}</span>
      ) : null}
      {chosen.method === "custom" ? (
        <span className="inline-flex items-center gap-1">
          <span className="font-serif text-sm">FEd =</span>
          <CommitCell
            ariaLabel="Fórmula propia del factor de edad"
            className="h-7 w-56 border-input bg-background font-mono text-xs"
            disabled={props.readOnly}
            noFill
            value={chosen.expression ?? ""}
            placeholder="=1-(E/(E+VUT))"
            onCommit={(expression) => props.onChange({ method: "custom", expression: expression.trim().slice(0, 300) })}
          />
        </span>
      ) : null}
      {!readable ? <span role="alert" className="text-destructive">{AGE_FORMULA_UNREADABLE}</span> : null}
      <ConfigHint label="Cómo se calcula el factor de edad">
        E es la edad, VUT la vida útil total, VUR la remanente y Fcal el factor de la calificación de conservación (solo Ross-Heidecke lo usa, o tu fórmula
        si lo escribes). Si la edad alcanza la vida útil, se calcula con edad + 1. El dictamen imprime bajo la tabla el nombre y la fórmula elegidos.
      </ConfigHint>
    </div>
  );
}
