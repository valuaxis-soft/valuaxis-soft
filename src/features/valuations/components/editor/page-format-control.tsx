"use client";

import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import type { AppSection } from "@/features/valuations/model";
import {
  documentPagePresentation,
  isBindingMargin,
  isTitleBandStyle,
  isDocumentTableFrame,
  isTitleBarStyle,
} from "@/features/valuations/services/page-presentation";
import { countScopeTables } from "@/features/valuations/services/table-format-scope";
import { ConfigHint } from "./editor-config-panel";
import { useTableFormatScope } from "./table-format-scope-context";

/**
 * The document's page choices, kept on its carátula section: the left margin
 * for binding, on every page, blue or outlined title bars for its blocks, and
 * the title band of the page header filled or white with a line.
 */
export function DocumentPageFormatControl({
  section,
  readOnly,
  onUpdateSection,
}: {
  section: AppSection;
  readOnly: boolean;
  onUpdateSection: (sectionId: string, patch: Partial<AppSection>) => void;
}) {
  const { bindingMargin, titleBars, titleBand, tableFrame } = documentPagePresentation([section]);
  const scope = useTableFormatScope();
  // Every table back to the document's format (video 9.10, 01:20: «volver a restablecer todas al mismo formato»); one step to undo.
  const resetTables = () => {
    if (!scope) return;
    const count = countScopeTables(scope.sections, "", "document");
    scope.apply("", "document", {});
    toast.success(`${count} ${count === 1 ? "tabla vuelve" : "tablas vuelven"} al formato del documento.`, { description: "Alto, marco y líneas como aquí. Se deshace con Ctrl+Z." });
  };
  return (
    <div className="grid gap-3 @md:grid-cols-2 @3xl:grid-cols-3">
      <Field className="gap-1">
        <div className="flex items-center gap-1.5">
          <FieldLabel htmlFor="document-binding-margin">Margen izquierdo para encuadernar</FieldLabel>
          <ConfigHint label="Qué cambia el margen para encuadernar">Se aplica a todas las páginas del documento.</ConfigHint>
        </div>
        <NativeSelect
          id="document-binding-margin"
          className="w-full"
          value={bindingMargin}
          disabled={readOnly}
          onChange={(event) => {
            if (isBindingMargin(event.target.value)) onUpdateSection(section.id, { bindingMargin: event.target.value });
          }}
        >
          <NativeSelectOption value="normal">Normal</NativeSelectOption>
          <NativeSelectOption value="wide">Amplio (+1.5 cm)</NativeSelectOption>
        </NativeSelect>
      </Field>
      <Field className="gap-1">
        <div className="flex items-center gap-1.5">
          <FieldLabel htmlFor="document-title-bars">Títulos de las secciones</FieldLabel>
          <ConfigHint label="Qué cambia el estilo de los títulos">
            Cómo se imprimen los títulos de los bloques: en una barra del color fuerte, sin marco, o en el color fuerte sobre blanco con un marco fino, como el recuadro del folio. Un bloque puede llevar otro con «Estilo del título», en su menú ⋯.
          </ConfigHint>
        </div>
        <NativeSelect
          id="document-title-bars"
          className="w-full"
          value={titleBars}
          disabled={readOnly}
          onChange={(event) => {
            if (isTitleBarStyle(event.target.value)) onUpdateSection(section.id, { titleBars: event.target.value });
          }}
        >
          <NativeSelectOption value="filled">Barra de color</NativeSelectOption>
          <NativeSelectOption value="outline">Fondo blanco (título con marco)</NativeSelectOption>
        </NativeSelect>
      </Field>
      <Field className="gap-1">
        <div className="flex items-center gap-1.5">
          <FieldLabel htmlFor="document-title-band">Banda del título del documento</FieldLabel>
          <ConfigHint label="Qué cambia la banda del título">
            El título del documento («Dictamen valuatorio» o el que escribas en el primer bloque de la carátula), bajo el encabezado de cada página: en una barra del color fuerte o en blanco con letras de color y un marco como el del folio.
          </ConfigHint>
        </div>
        <NativeSelect
          id="document-title-band"
          className="w-full"
          value={titleBand}
          disabled={readOnly}
          onChange={(event) => {
            if (isTitleBandStyle(event.target.value)) onUpdateSection(section.id, { titleBand: event.target.value });
          }}
        >
          <NativeSelectOption value="filled">Barra de color</NativeSelectOption>
          <NativeSelectOption value="outline">Sin relleno (letras de color con marco)</NativeSelectOption>
        </NativeSelect>
      </Field>
      <Field className="gap-1">
        <div className="flex items-center gap-1.5">
          <FieldLabel htmlFor="document-table-frame">Marco de las tablas</FieldLabel>
          <ConfigHint label="Qué cambia el marco de las tablas">
            El marco de todas las tablas del documento. Una tabla puede llevar otro en su «Formato de la tabla»; con «Restablecer todas las tablas» vuelven todas a este, con su alto y sus líneas de siempre.
          </ConfigHint>
        </div>
        <span className="flex flex-wrap items-center gap-2">
          <NativeSelect
            id="document-table-frame"
            className="w-full"
            value={tableFrame ?? "none"}
            disabled={readOnly}
            onChange={(event) => {
              if (isDocumentTableFrame(event.target.value)) onUpdateSection(section.id, { tableFrame: event.target.value });
            }}
          >
            <NativeSelectOption value="none">Sin marco</NativeSelectOption>
            <NativeSelectOption value="thin">Delgado</NativeSelectOption>
            <NativeSelectOption value="medium">Medio</NativeSelectOption>
            <NativeSelectOption value="thick">Grueso</NativeSelectOption>
          </NativeSelect>
          {scope && !readOnly ? (
            <Button type="button" size="sm" variant="outline" className="h-auto py-1 whitespace-normal" onClick={resetTables} data-reset-table-format="">
              Restablecer todas las tablas
            </Button>
          ) : null}
        </span>
      </Field>
    </div>
  );
}
