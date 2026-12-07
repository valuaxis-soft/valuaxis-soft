import type { CSSProperties, ReactNode } from "react";

import type { CaratulaFormData, ImageContent, Letterhead } from "../../model";
import type { ComparableCardDto } from "../../calculation/comparable-card.service";
import { memoryChapters, roundingText, type CalculationMemory, type MemoryApproach, type MemoryChapter, type MemoryConcept, type MemoryDataTable, type MemoryTable } from "../../memory/calculation-memory";
import { formatDateValue } from "../../services/concept-value-format";
import { headerLineChars } from "../../services/table";
import { MIN_ROWS_FOR_HALVES, halvesLineCount, halvesRows, memoryHalvesFont, memoryPages, memoryStepGroups } from "../../services/table-halves";
import { textWidthEm } from "../../services/table-print-fit";
import { cn } from "@/lib/utils";
import { documentPaletteVars, type DocumentPalette } from "../../services/document-palette";
import { textScaleOf, typefaceOf, type DocumentTypography } from "../../services/document-typography";
import { ComparableCardView } from "../calculation/comparable-card-view";
import { DocumentPreviewHeader } from "../document-preview-header";
import { UnaccreditedNotice } from "@/features/accreditation/components/unaccredited-notice";
import type { SectionWorkingNotes } from "../../services/working-notes";

/** Values computed by a formula print in this blue; typed values in black. */
const COMPUTED = "text-[#1d4ed8]";

const generatedAtText = (iso: string) =>
  new Intl.DateTimeFormat("es-MX", { dateStyle: "long", timeStyle: "short", timeZone: "America/Mexico_City" }).format(new Date(iso));

/** «1 de diciembre de 2026, 10:30 a.m. · Ana López». */
const recordText = (iso: string, by: string) => [generatedAtText(iso), by].filter(Boolean).join(" · ");

/** Consecutive items with the same place go under one heading. */
function byLocation<T extends { location: string[] }>(items: T[]) {
  const groups: Array<{ heading: string; items: T[] }> = [];
  for (const item of items) {
    const heading = item.location.join(" › ");
    const last = groups.at(-1);
    if (last?.heading === heading) last.items.push(item);
    else groups.push({ heading, items: [item] });
  }
  return groups;
}

function Heading({ children }: { children: ReactNode }) {
  return <h3 className="mb-1.5 break-after-avoid text-[10.5px] font-bold uppercase tracking-wide text-slate-700">{children}</h3>;
}

/** The explanation of a table or a calculation, apart from it: a tinted box with its own caption. */
function Explanation({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mt-2 rounded-sm border-l-4 border-[var(--caratula-blue)] bg-slate-50 px-2 py-1.5" data-memory-explanation>
      <p className="mb-1 text-[9px] font-bold tracking-wide text-[var(--caratula-blue)] uppercase">{title}</p>
      {children}
    </div>
  );
}

/** The caption over a table of the memory, so it reads apart from the text before it. */
function TableCaption({ children }: { children: ReactNode }) {
  return <p className="mb-1 break-after-avoid text-[9px] font-bold tracking-wide text-slate-600 uppercase">{children}</p>;
}

function Formula({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <code className={`font-mono text-[8px] leading-tight [overflow-wrap:anywhere] text-slate-600 ${className}`}>{children}</code>;
}

function Cover({ memory }: { memory: CalculationMemory }) {
  const rows: Array<[string, string]> = [
    ["Folio", memory.folio || "—"],
    ["Fecha del avalúo", formatDateValue(memory.valuationDate, "normal") || "—"],
    ["Despacho", memory.firmName || "—"],
    ["Estado", memory.concluded ? "Concluido (versión final, de solo lectura)" : "En proceso (versión de trabajo)"],
    ...(memory.record ? [
      ["Inicio del avalúo", recordText(memory.record.startedAt, memory.record.startedBy)],
      ["Conclusión del avalúo", memory.record.concludedAt ? recordText(memory.record.concludedAt, memory.record.concludedBy) : "Sin concluir"],
    ] satisfies Array<[string, string]> : []),
    ["Versión del motor de cálculo", memory.engineVersion],
    ["Generada", generatedAtText(memory.generatedAt)],
  ];
  return (
    <section data-memory-item className="mb-4 break-inside-avoid">
      <dl className="grid grid-cols-[auto_minmax(0,1fr)_auto_minmax(0,1fr)] border border-slate-300 text-[10.5px]">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="border-b border-slate-200 bg-slate-50 px-2 py-1 font-semibold text-slate-700">{label}</dt>
            <dd className="border-b border-slate-200 px-2 py-1">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-[9.5px] leading-snug text-slate-600">
        Anexo técnico del dictamen: muestra cómo se obtuvo cada valor calculado. Los valores en{" "}
        <strong className={COMPUTED}>azul</strong> se calculan con una fórmula; los valores en <strong>negro</strong> se capturaron
        directamente. Las tablas llevan las letras de columna y los números de renglón del editor, para seguir referencias como
        G1·F1 (columna G, renglón 1). Los cálculos del motor se reproducen paso a paso (P1, P2…), en el orden en que se calculan,
        con lo que el avalúo tiene guardado. Un enfoque sin datos suficientes dice «Sin cálculo» y qué falta.
      </p>
    </section>
  );
}

/** Where each chapter starts, so the index jumps to it on screen and in the PDF (FAL-29). */
const chapterAnchor = (index: number) => `memoria-${index + 1}`;
const COMPARABLES_ANCHOR = "memoria-comparables";
const WORKING_NOTES_ANCHOR = "memoria-apuntes";

/**
 * The índice: the chapters of the memory with what each one holds, in the
 * order they print, each a link to its place. The pages are laid out by the browser when printing, so
 * the index lists the contents without page numbers.
 */
function Index({ chapters, comparables, workingNotes = 0 }: { chapters: MemoryChapter[]; comparables: number; workingNotes?: number }) {
  if (!chapters.length && !comparables && !workingNotes) return null;
  return (
    <section data-memory-item data-memory-index className="mb-5 break-inside-avoid">
      <h2 className="mb-1 border-b border-slate-300 pb-0.5 text-[12px] font-black text-[var(--caratula-blue)]">Índice</h2>
      <ol className="list-decimal columns-2 gap-8 pl-5 text-[10px]">
        {chapters.map((chapter, index) => (
          <li key={chapter.heading} className="break-inside-avoid pb-0.5">
            <a className="font-semibold hover:underline" href={`#${chapterAnchor(index)}`}>{chapter.heading}</a>
            {chapter.document.length || chapter.approaches.length ? (
              <ul className="list-disc pl-4 text-[9.5px] text-slate-600">
                {chapter.document.some((item) => item.kind === "concept") ? <li>Conceptos calculados con fórmula</li> : null}
                {chapter.document.filter((item): item is MemoryTable => item.kind === "table").map((table) => <li key={table.id}>Tabla: {table.title}</li>)}
                {chapter.approaches.map((approach) => (
                  <li key={approach.key}>{approach.title}{approach.pending ? " · sin cálculo" : ""}</li>
                ))}
              </ul>
            ) : null}
          </li>
        ))}
        {comparables ? <li className="break-inside-avoid"><a className="font-semibold hover:underline" href={`#${COMPARABLES_ANCHOR}`}>Memoria técnica de comparables</a> ({comparables})</li> : null}
        {workingNotes ? <li className="break-inside-avoid"><a className="font-semibold hover:underline" href={`#${WORKING_NOTES_ANCHOR}`}>Apuntes</a> ({workingNotes})</li> : null}
      </ol>
    </section>
  );
}

/** Two items a line when every one is short enough; the paper reads them down the left column and then down the right. */
const TWO_COLUMNS = "columns-2 gap-4";
/** A long list goes in two columns whatever its lines take; a short one, when every line fits half the page. */
const fitsTwoColumns = (texts: string[], chars: number) => texts.length >= MIN_ROWS_FOR_HALVES || (texts.length > 1 && texts.every((text) => text.length <= chars));

function FormulaTable({ table }: { table: MemoryTable }) {
  const developed = table.rows.flatMap((row) => row.cells).filter((cell) => cell.computed && cell.withValues);
  const head = (
    <thead>
      <tr className="bg-slate-100 text-slate-600">
        <th className="w-6 border border-slate-300 px-1 py-0.5" />
        {table.columns.map((column) => (
          <th key={column.letter} className="border border-slate-300 px-1 py-0.5 text-center font-bold">{column.letter}</th>
        ))}
      </tr>
      <tr className="bg-slate-50">
        <th className="border border-slate-300 px-1 py-0.5" />
        {table.columns.map((column) => (
          <th key={column.letter} className="border border-slate-300 px-1 py-0.5 text-left font-semibold">{column.name}</th>
        ))}
      </tr>
    </thead>
  );
  const fontPx = memoryHalvesFont(table.columns.map((column, index) => ({
    header: column.name,
    // A formula may break anywhere under its value: it asks for a short line.
    cells: table.rows.flatMap((row) => [row.cells[index]?.text ?? "", (row.cells[index]?.formula ?? "").slice(0, 18)]),
  })).concat([{ header: "", cells: ["00"] }]), table.rows.length);
  const body = (rows: MemoryTable["rows"]) => (
    <tbody>
      {rows.map((row) => (
        <tr key={row.number} className="break-inside-avoid">
          <th className="border border-slate-300 bg-slate-100 px-1 py-0.5 text-center font-bold text-slate-600">{row.number}</th>
          {row.cells.map((cell) => (
            <td key={cell.address} className="border border-slate-300 px-1 py-0.5 align-top" data-cell={cell.address} data-computed={cell.computed || undefined}>
              <span className={cell.computed ? `font-semibold ${COMPUTED}` : "text-black"}>{cell.text}</span>
              {cell.formula ? <Formula className="block">{cell.formula}</Formula> : null}
            </td>
          ))}
        </tr>
      ))}
    </tbody>
  );
  return (
    <div data-memory-item className="mb-4">
      <TableCaption>Tabla: {table.title}</TableCaption>
      <TableInHalves rows={table.rows} fontPx={fontPx} head={head} body={body} />
      {developed.length ? (
        <Explanation title="Desarrollo de las fórmulas de la tabla">
          <ul className={cn("text-[9px]", fitsTwoColumns(developed.map((cell) => `${cell.formula}${cell.withValues}${cell.text}`), 46) && TWO_COLUMNS)}>
            {developed.map((cell) => (
              <li key={cell.address} className="break-inside-avoid pb-0.5">
                <strong className="inline-block w-9 text-slate-700">{cell.address}</strong>
                <Formula>{cell.formula}</Formula> <span className="text-slate-400">→</span> <Formula>{cell.withValues}</Formula>{" "}
                <span className="text-slate-400">=</span> <span className={`font-semibold ${COMPUTED}`}>{cell.text}</span>
              </li>
            ))}
          </ul>
        </Explanation>
      ) : null}
    </div>
  );
}

/**
 * A table of the memory: whole, or, long and narrow (`fontPx`), in two halves
 * side by side with the header over each (video 8.16, 19:40). What a page
 * does not hold goes on in two halves again: every part prints whole.
 */
function TableInHalves<T>({ rows, fontPx, head, body }: { rows: T[]; fontPx: number | null; head: ReactNode; body: (rows: T[]) => ReactNode }) {
  if (fontPx === null) return <table className="w-full border-collapse text-[9px] leading-tight">{head}{body(rows)}</table>;
  const half = (part: T[]) => <table className="w-full border-collapse leading-tight" style={{ fontSize: `${fontPx}px` }}>{head}{body(part)}</table>;
  return (
    <div className="grid gap-2" data-memory-halves="">
      {memoryPages(halvesLineCount(rows.length)).map(({ from, to }) => {
        const { left, right } = halvesRows(rows, from, to);
        return (
          <div className="grid break-inside-avoid grid-cols-2 items-start gap-x-4" key={from}>
            {half(left)}
            {right.length ? half(right) : null}
          </div>
        );
      })}
    </div>
  );
}

function FormulaConcepts({ concepts }: { concepts: MemoryConcept[] }) {
  return (
    <div data-memory-item className="mb-4">
    <TableCaption>Conceptos calculados con fórmula</TableCaption>
    <div className={concepts.length >= MIN_ROWS_FOR_HALVES ? "columns-2 gap-3" : undefined}>
    <table className="w-full border-collapse text-[9px] leading-tight">
      <thead>
        <tr className="bg-slate-100 text-left text-slate-700">
          <th className="w-[30%] border border-slate-300 px-1.5 py-0.5">Concepto</th>
          <th className="w-[38%] border border-slate-300 px-1.5 py-0.5">Fórmula</th>
          <th className="border border-slate-300 px-1.5 py-0.5">Valor</th>
        </tr>
      </thead>
      <tbody>
        {concepts.map((concept) => (
          <tr key={concept.id} className="break-inside-avoid">
            <td className="border border-slate-300 px-1.5 py-0.5 align-top">{concept.label}</td>
            <td className="border border-slate-300 px-1.5 py-0.5 align-top">
              <Formula className="block">{concept.formula}</Formula>
              {concept.withValues ? <Formula className="block text-slate-500">{concept.withValues}</Formula> : null}
            </td>
            <td className={`border border-slate-300 px-1.5 py-0.5 align-top font-semibold ${COMPUTED}`}>{concept.value}</td>
          </tr>
        ))}
      </tbody>
    </table>
    </div>
    </div>
  );
}

function Approach({ approach, engineVersion }: { approach: MemoryApproach; engineVersion: string }) {
  return (
    <section data-memory-item className="mb-4">
      <Heading>{approach.title}</Heading>
      {approach.storedVersion && approach.storedVersion !== engineVersion ? (
        <p className="mb-1 text-[9px] text-amber-800">
          Lo guardado se calculó con el motor {approach.storedVersion}; aquí se reproduce con {engineVersion}.
        </p>
      ) : null}
      {approach.differs ? (
        <p className="mb-1 text-[9px] font-semibold text-red-700">
          Algún paso no coincide con el valor guardado; se indica en el renglón. Abre el avalúo para recalcularlo.
        </p>
      ) : null}
      {approach.pending ? (
        <p className="mb-2 rounded-sm border border-amber-300 bg-amber-50 px-2 py-1 text-[9.5px] text-amber-900" data-memory-pending>
          <strong>Sin cálculo:</strong> {approach.pending}
        </p>
      ) : null}
      {approach.captured.length ? (
        <div className="mb-3 rounded-sm border border-slate-200 px-2 py-1.5 text-[9px]">
          <p className="mb-1 text-[9px] font-bold tracking-wide text-slate-600 uppercase">Valores capturados con fórmula</p>
          <ul className={fitsTwoColumns(approach.captured.map((item) => `${item.label}${item.formula}${item.withValues ?? ""}${item.value}`), 72) ? TWO_COLUMNS : undefined}>
            {approach.captured.map((item, index) => (
              <li key={`${item.label}-${index}`} className="break-inside-avoid pb-0.5" data-captured-formula={item.formula}>
                {item.label}: <Formula>{item.formula}</Formula>
                {item.withValues ? <> <span className="text-slate-400">→</span> <Formula>{item.withValues}</Formula></> : null}
                {" "}<span className="text-slate-400">=</span>{" "}
                <span className={`font-semibold ${COMPUTED}`}>{item.value}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {approach.steps.length ? (
        <>
        <TableCaption>Cálculo paso a paso</TableCaption>
        {memoryStepGroups(approach.steps.map((step) => step.label)).map(({ from, to }) => (
          <StepGroup key={from} first={from} steps={approach.steps.slice(from, to)} />
        ))}
        </>
      ) : null}
      {approach.tables?.length ? (
        <div className="flex flex-wrap items-start gap-x-4">
          {approach.tables.map((table) => <DataTable key={table.title} table={table} />)}
        </div>
      ) : null}
    </section>
  );
}

/**
 * A group of steps in two columns, read down the left one and then down the
 * right one; what a page does not hold goes on in two columns on the next
 * (video 8.16, 19:41: «todas esas largas de una sola columna»). A step never
 * breaks, and the header repeats over each column.
 */
function StepGroup({ steps, first }: { steps: MemoryApproach["steps"]; first: number }) {
  return (
    <div className={cn("mb-1.5", steps.length >= MIN_STEPS_FOR_COLUMNS && "columns-2 gap-2.5")} data-memory-steps={steps.length}>
      <table className="w-full table-fixed border-collapse text-[8.5px] leading-tight">
        <thead className="break-after-avoid break-inside-avoid">
          <tr className="break-after-avoid bg-slate-100 text-left text-slate-700">
            <th className="w-[26px] border border-slate-300 px-0.5 py-0.5 text-center">Paso</th>
            <th className="border border-slate-300 px-1 py-0.5">
              <span className="flex justify-between"><span>Concepto, fórmula y datos</span><span>Resultado</span></span>
            </th>
          </tr>
        </thead>
        <tbody>
          {steps.map((step, index) => (
            <tr key={`${step.key}-${index}`} className="break-inside-avoid" data-step={step.key}>
              <td className="border border-slate-300 px-0.5 py-0.5 text-center align-top text-slate-500">P{first + index + 1}</td>
              <td className="border border-slate-300 px-1 py-0.5 align-top">
                <div className="flex items-baseline justify-between gap-2">
                  <span>{step.label}</span>
                  <span className={cn("shrink-0 text-right font-semibold whitespace-nowrap", COMPUTED)}>{step.value}</span>
                </div>
                {step.storedValue ? <span className="block text-right text-[8px] text-red-700">Guardado: {step.storedValue}</span> : null}
                <StepDetail step={step} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Under this many, the steps of a group stay in one column. */
const MIN_STEPS_FOR_COLUMNS = 4;
/** With more data than this they go in a list of two columns under the formula; with fewer, on its line. */
const MAX_DATA_ON_A_LINE = 8;
/** Room of the data of a step, in em of its 8 px letter: half a page. */
const STEP_DATA_EM = 36;

/** The formula of a step with its rounding and its data: the thirty values of a sum take fifteen lines (video 8.16, 19:47). */
function StepDetail({ step }: { step: MemoryApproach["steps"][number] }) {
  const listed = step.inputs.length > MAX_DATA_ON_A_LINE;
  const { left, right } = halvesRows(step.inputs);
  const widest = (items: MemoryStepInput[]) => Math.max(0, ...items.map((item) => textWidthEm(`${item.name}: ${item.value}`, false)));
  const halves = widest(left) + widest(right) <= STEP_DATA_EM;
  const datum = (item: MemoryStepInput) => <>{item.name}: <span className="text-black">{item.value}</span></>;
  return (
    <div className="text-[8px] tracking-tight text-slate-600">
      <Formula className="tracking-tighter">{step.formula}</Formula>
      {step.rounding !== undefined ? <span className="text-slate-500"> · {roundingText(step.rounding)}</span> : null}
      {listed ? (
        <div
          className={halves ? "grid grid-flow-col grid-cols-2 gap-x-2" : undefined}
          style={halves ? { gridTemplateRows: `repeat(${halvesLineCount(step.inputs.length)}, auto)` } : undefined}
          data-step-inputs={halves ? "halves" : "list"}
        >
          {step.inputs.map((item) => <span key={item.name} className="block">{datum(item)}</span>)}
        </div>
      ) : step.inputs.map((item) => (
        <span key={item.name}>
          {" · "}
          {/* A short datum never parts from its name. */}
          <span className={item.name.length + item.value.length <= 40 ? "whitespace-nowrap" : undefined}>{datum(item)}</span>
        </span>
      ))}
    </div>
  );
}

type MemoryStepInput = MemoryApproach["steps"][number]["inputs"][number];

/** A header of two lines at most: it does not widen its column. */
function ShortHeader({ text }: { text: string }) {
  return text.length <= 12 ? text : <span className="inline-block w-min whitespace-pre-line" style={{ minWidth: `${headerLineChars(text)}ch` }}>{text}</span>;
}

/** A technical table of a method (sums and products, analysis of variance…), as written. */
function DataTable({ table }: { table: MemoryDataTable }) {
  const fontPx = memoryHalvesFont(table.columns.map((header, index) => ({ header, cells: table.rows.map((row) => row[index] ?? "") })), table.rows.length);
  const head = (
    <thead>
      <tr className="bg-slate-100 text-slate-700">
        {table.columns.map((column, index) => (
          <th key={`${column}-${index}`} className="border border-slate-300 px-1 py-0.5 text-center font-bold"><ShortHeader text={column} /></th>
        ))}
      </tr>
    </thead>
  );
  const body = (rows: string[][]) => (
    <tbody>
      {rows.map((row, rowIndex) => (
        <tr key={rowIndex} className="break-inside-avoid">
          {row.map((cell, index) => (
            <td key={index} className={`border border-slate-300 px-1 py-0.5 tabular-nums ${index ? "text-right" : "text-left"}`}>{cell}</td>
          ))}
        </tr>
      ))}
    </tbody>
  );
  return (
    // A narrow table shares its line with the next one when both fit; its notes never widen it.
    <div className={cn("mt-3 max-w-full grow", table.rows.length >= MIN_ROWS_FOR_HALVES && "w-full")} data-memory-table={table.title}>
      <TableCaption>Tabla: {table.title}</TableCaption>
      <TableInHalves rows={table.rows} fontPx={fontPx} head={head} body={body} />
      {table.notes.map((note) => <p key={note} className="mt-0.5 w-0 min-w-full text-[8.5px] text-slate-600">{note}</p>)}
    </div>
  );
}

/** "Memoria técnica de comparables": the sheet of each comparable used, with its photos and an active link to its listing. */
/** Room the larger page header of a larger letter takes from a sheet, which fills its page. */
const SHEET_ROOM = 0.94;

/** `scale`: of the memory's letter. A sheet is a page: with a larger letter it keeps its own size and stays on one. */
function ComparableSheets({ comparables, scale }: { comparables: ComparableCardDto[]; scale: number }) {
  if (!comparables.length) return null;
  return (
    <section className="mt-4 scroll-mt-24 break-before-page" id={COMPARABLES_ANCHOR} data-memory-comparables>
      <h2 className="mb-1 border-b border-slate-300 pb-0.5 text-[12px] font-black text-[var(--caratula-blue)]">Memoria técnica de comparables</h2>
      <p className="mb-3 text-[9.5px] text-slate-600">
        La ficha de cada comparable que usa el avalúo, con los datos capturados, sus fotografías y su fuente. La liga del anuncio queda activa en el PDF.
      </p>
      <div className="grid gap-4" style={scale > 1 ? { zoom: SHEET_ROOM / scale } : undefined}>
        {comparables.map((card) => (
          <div key={card.comparable.id} data-memory-item className="break-inside-avoid text-[10px]">
            <ComparableCardView card={card} printable="compact" />
          </div>
        ))}
      </div>
    </section>
  );
}

/** «Apuntes» of the sections, at the very end: first the figures, then the notes (video 9.16, 16:14). */
function WorkingNotesSheets({ sections }: { sections: SectionWorkingNotes[] }) {
  if (!sections.length) return null;
  return (
    <section className="mt-4 scroll-mt-24 break-before-page" id={WORKING_NOTES_ANCHOR} data-memory-working-notes>
      <h2 className="mb-1 border-b border-slate-300 pb-0.5 text-[12px] font-black text-[var(--caratula-blue)]">Apuntes</h2>
      <p className="mb-3 text-[9.5px] text-slate-600">Las imágenes de apoyo que el valuador guardó en cada sección. No forman parte del dictamen.</p>
      {sections.map((section) => (
        <div key={section.id} className="mb-3" data-memory-working-notes-section={section.id}>
          <Heading>{section.title}</Heading>
          <div className="grid grid-cols-2 gap-3">
            {section.notes.map((note) => (
              <figure key={note.id} data-memory-item className="break-inside-avoid text-[9.5px]">
                {/* eslint-disable-next-line @next/next/no-img-element -- a stored image printed as it is */}
                <img src={note.src} alt={note.title || "Apunte"} className="max-h-[320px] w-full object-contain" />
                {note.title ? <figcaption className="mt-0.5 text-center text-slate-600">{note.title}</figcaption> : null}
              </figure>
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}

/**
 * The calculation memory as it prints: the dictamen's header with the firm's
 * data repeated on every page (the header row of a table repeats in print),
 * the cover data, the formulas of the document and the engine's steps.
 */
export function CalculationMemoryDocument({
  caratula,
  comparables = [],
  headerImage,
  letterhead,
  memory,
  propertyKind,
  unaccreditedNotice = false,
  palette,
  typography,
  workingNotes = [],
}: {
  caratula: CaratulaFormData;
  headerImage: ImageContent | null;
  letterhead: Letterhead;
  memory: CalculationMemory;
  propertyKind: string | null;
  /** The sheets of the comparables used, for the memoria técnica de comparables. */
  comparables?: ComparableCardDto[];
  /** The issuer is not accredited: the memory opens with "DOCUMENTO SIN VALIDEZ OFICIAL" (docs/ACREDITACION.md). */
  unaccreditedNotice?: boolean;
  /** The colours of the valuation's dictamen, so the memory prints as it does. */
  palette?: DocumentPalette;
  /** The letter of the valuation's dictamen and its size: the memory prints in them too, scaled whole. */
  typography?: DocumentTypography;
  /** The «Apuntes» of the sections, printed last (print rules 6). */
  workingNotes?: SectionWorkingNotes[];
}) {
  const chapters = memoryChapters(memory);
  const scale = textScaleOf(typography);
  const letterStyle = typography?.typeface ? { "--font-document": typefaceOf(typography).family, fontFamily: "var(--font-document)" } : {};
  return (
    <main data-print-memory data-memory-layout="columns" className="py-8 print:p-0" style={{ ...documentPaletteVars(palette), ...letterStyle } as CSSProperties}>
      <table className="mx-auto w-full max-w-[816px] bg-white text-black shadow-sm print:max-w-none print:shadow-none" style={scale !== 1 ? { zoom: scale } : undefined} data-memory-scale={scale !== 1 ? scale : undefined}>
        <thead className="memory-page-header">
          <tr>
            <td>
              <DocumentPreviewHeader caratula={caratula} letterhead={letterhead} headerImage={headerImage} propertyKind={propertyKind} />
              <p className="mx-5 mt-1 border-b-2 border-[var(--caratula-dark-blue)] pb-0.5 text-center text-sm font-black tracking-wide text-[var(--caratula-dark-blue)] sm:mx-8">
                MEMORIA DE CÁLCULO
              </p>
            </td>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className="px-5 pt-4 pb-8 sm:px-8">
              {unaccreditedNotice ? <div className="mb-3"><UnaccreditedNotice location="memoria-calculo" /></div> : null}
              <Cover memory={memory} />
              <Index chapters={chapters} comparables={comparables.length} workingNotes={workingNotes.reduce((total, section) => total + section.notes.length, 0)} />

              {chapters.length ? (
                chapters.map((chapter, index) => (
                  <section key={chapter.heading} id={chapterAnchor(index)} className="mb-4 scroll-mt-24" data-memory-chapter={chapter.heading}>
                    <h2 className="mb-2 break-after-avoid border-b border-slate-300 pb-0.5 text-[12px] font-black text-[var(--caratula-blue)]">
                      {chapter.heading}
                    </h2>
                    {byLocation(chapter.document).map((group, groupIndex) => {
                      const concepts = group.items.filter((item): item is MemoryConcept => item.kind === "concept");
                      const subheading = group.items[0]?.location.slice(1, group.items[0].kind === "table" ? -1 : undefined).join(" › ");
                      return (
                        <div key={`${group.heading}-${groupIndex}`} className="mb-2">
                          {subheading ? <Heading>{subheading}</Heading> : null}
                          {concepts.length ? <FormulaConcepts concepts={concepts} /> : null}
                          {group.items.filter((item): item is MemoryTable => item.kind === "table").map((table) => <FormulaTable key={table.id} table={table} />)}
                        </div>
                      );
                    })}
                    {chapter.approaches.map((approach) => <Approach key={approach.key} approach={approach} engineVersion={memory.engineVersion} />)}
                  </section>
                ))
              ) : (
                <p data-memory-item className="mb-4 text-[10px] text-slate-600">El avalúo todavía no tiene tablas con fórmulas ni enfoques calculados.</p>
              )}

              <ComparableSheets comparables={comparables} scale={scale} />
              <WorkingNotesSheets sections={workingNotes} />
            </td>
          </tr>
        </tbody>
      </table>
    </main>
  );
}
