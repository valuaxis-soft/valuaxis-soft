import type { CSSProperties, ReactNode } from "react";
import { DOCUMENT_PALETTE_PRESETS, documentPaletteVars } from "@/features/valuations/services/document-palette";
import { cn } from "@/lib/utils";

/**
 * The tables of the three approaches as the dictamen prints them, with
 * invented figures that add up (one house: 240 m² of land, 215 m² built).
 * Each approach wears one of the dictamen's palettes, read the way the
 * printed document reads it: the palette's variable with the colour of
 * always as its fallback. They are real tables with a caption that sums each
 * group up. On a phone (below `sm`) each row of a table reads as a record of
 * label and figure instead of being cut at the edge; a table that cannot be
 * stacked (Bravo Armejo's) scrolls inside its own sheet from its first
 * column, which stays put, with a fade on the side that still has more.
 */

const paletteVars = (key: string) =>
  documentPaletteVars(DOCUMENT_PALETTE_PRESETS.find((palette) => palette.key === key)) as CSSProperties;

const STRONG_BG = "bg-[var(--caratula-dark-blue,#00285A)] text-[var(--doc-on-strong,#fff)]";
const STRONG_TEXT = "text-[var(--doc-apartado,#2F5495)]";
const PASTEL_BG = "bg-[var(--doc-pastel,#BDD7EE)] text-[var(--doc-on-pastel,#00285A)]";
const ZEBRA_BG = "bg-[var(--doc-zebra,#F1F5F9)]";
const RULE = "border-[var(--doc-rule,#A9BCD6)]";

type Cell = string | { text: string; bold?: boolean; strong?: boolean; tone?: boolean; sub?: string };
type Column = { label: ReactNode; align?: "left" | "center" | "right"; className?: string };

const ALIGN = { left: "text-left", center: "text-center", right: "text-right" } as const;

/** A sheet of the document: its numbered title bar and whatever it prints. */
function Sheet({
  tag,
  title,
  note,
  label,
  minWidth,
  phoneScroll,
  className,
  children,
}: {
  tag: string;
  title: string;
  note?: string;
  /** What the scrolling region is called when it scrolls (keyboard users reach it). */
  label: string;
  /** The narrowest the content reads at (from `sm` up); below it the sheet scrolls sideways. */
  minWidth?: string;
  /** Keep `minWidth` on a phone too: the content does not stack, so it scrolls. */
  phoneScroll?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("overflow-hidden rounded-xl bg-white text-[#1a1a1a] shadow-lift ring-1 ring-black/5", className)}>
      <div className={cn("flex items-center gap-2 border-b px-3 py-2", ZEBRA_BG, RULE)}>
        <span className={cn("shrink-0 rounded px-1.5 py-0.5 text-[10px] leading-none font-bold whitespace-nowrap", STRONG_BG)}>{tag}</span>
        <p className={cn("text-[11px] font-bold tracking-wide", STRONG_TEXT)}>{title}</p>
        {note ? <p className="ml-auto text-right text-[10px] text-neutral-500">{note}</p> : null}
      </div>
      <div className="relative [timeline-scope:--vx-sheet]">
        <div
          role="group"
          aria-label={label}
          tabIndex={0}
          className="overflow-x-auto overscroll-x-contain outline-none [scroll-timeline:--vx-sheet_x] focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
        >
          <div
            className={cn("grid gap-2 p-3", minWidth && (phoneScroll ? "min-w-(--vx-sheet-min)" : "sm:min-w-(--vx-sheet-min)"))}
            style={minWidth ? ({ ["--vx-sheet-min" as string]: minWidth } as CSSProperties) : undefined}
          >
            {children}
          </div>
        </div>
        {minWidth ? (
          <div aria-hidden="true" className="vx-scroll-fade pointer-events-none absolute inset-y-0 right-0 w-10 bg-linear-to-l from-white to-transparent" />
        ) : null}
      </div>
    </div>
  );
}

const cellOf = (cell: Cell) => (typeof cell === "string" ? { text: cell } : cell);

/** The table as the dictamen prints it from `sm` up; on a phone, one record per row. */
function Table(props: { columns: Column[]; rows: Cell[][]; total?: [string, string] }) {
  return (
    <>
      <FullTable {...props} />
      <StackedTable {...props} />
    </>
  );
}

/**
 * A phone's reading of a table: each row is a small card headed by its
 * reference (and its description, when the second column is one), its figures
 * as label and value, and the row's result across the bottom.
 */
function StackedTable({ columns, rows, total }: { columns: Column[]; rows: Cell[][]; total?: [string, string] }) {
  const described = columns[1]?.align === "left";
  const first = described ? 2 : 1;
  return (
    <div data-stacked-table="" className="grid gap-1.5 text-[10px] leading-tight tabular-nums sm:hidden">
      {rows.map((row, rowIndex) => {
        const head = cellOf(row[0]);
        const description = described ? cellOf(row[1]) : null;
        const result = cellOf(row[row.length - 1]);
        return (
          <section key={rowIndex} className={cn("overflow-hidden rounded border", RULE)}>
            <header className={cn("flex items-baseline gap-1.5 border-b px-2 py-1", PASTEL_BG, RULE)}>
              <span className="shrink-0 font-bold">
                {columns[0].label} {head.text}
              </span>
              {description ? (
                <span className="min-w-0">
                  · {description.text}
                  {description.sub ? <span className="text-[9px] opacity-75"> · {description.sub}</span> : null}
                </span>
              ) : null}
            </header>
            <dl className="grid grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-x-2 gap-y-1 px-2 py-1.5">
              {row.slice(first, -1).map((cell, index) => {
                const value = cellOf(cell);
                return (
                  <div key={index} className="min-w-0">
                    <dt className="text-[9px] text-neutral-500">{columns[first + index].label}</dt>
                    <dd className={cn((value.bold || value.strong) && "font-bold", value.strong && STRONG_TEXT)}>
                      {value.text}
                      {value.sub ? <span className="block text-[9px] text-neutral-500">{value.sub}</span> : null}
                    </dd>
                  </div>
                );
              })}
            </dl>
            <dl className={cn("flex items-baseline justify-between gap-2 border-t px-2 py-1", RULE, ZEBRA_BG)}>
              <dt className="text-[9px] text-neutral-600">{columns[columns.length - 1].label}</dt>
              <dd className={cn("text-[11px] font-bold", result.strong && STRONG_TEXT)}>{result.text}</dd>
            </dl>
          </section>
        );
      })}
      {total ? (
        <p className={cn("flex items-baseline justify-between gap-2 rounded border px-2 py-1 font-bold", RULE, ZEBRA_BG)}>
          <span>{total[0]}</span>
          <span className="text-[11px]">{total[1]}</span>
        </p>
      ) : null}
    </div>
  );
}

function FullTable({ columns, rows, total }: { columns: Column[]; rows: Cell[][]; total?: [string, string] }) {
  return (
    <table className={cn("hidden w-full border-collapse overflow-hidden border text-[10px] leading-tight tabular-nums sm:table", RULE)}>
      <thead>
        <tr>
          {columns.map((column, index) => (
            <th key={index} className={cn("border px-1.5 py-1 text-center align-middle font-bold", PASTEL_BG, RULE, column.className)}>
              {column.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, rowIndex) => (
          <tr key={rowIndex}>
            {row.map((cell, index) => {
              const value = cellOf(cell);
              return (
                <td
                  key={index}
                  className={cn(
                    "border-x px-1.5 py-1 whitespace-nowrap",
                    RULE,
                    ALIGN[columns[index].align ?? "right"],
                    rowIndex % 2 === 1 && ZEBRA_BG,
                    value.tone && ZEBRA_BG,
                    value.bold && "font-bold",
                    value.strong && cn("font-bold", STRONG_TEXT),
                  )}
                >
                  {value.text}
                  {value.sub ? <span className="block text-[9px] text-neutral-500">{value.sub}</span> : null}
                </td>
              );
            })}
          </tr>
        ))}
        {total ? (
          <tr className={cn("border-t font-bold", ZEBRA_BG, RULE)}>
            <td colSpan={columns.length - 1} className="px-1.5 py-1 text-left">
              {total[0]}
            </td>
            <td className="px-1.5 py-1 text-right">{total[1]}</td>
          </tr>
        ) : null}
      </tbody>
    </table>
  );
}

/** The framed figures under a table, as the dictamen prints its boxes of values. */
function Boxes({ items }: { items: Array<{ label: string; hint?: string; value: string; chosen?: boolean }> }) {
  return (
    <dl
      className="grid grid-cols-2 gap-1.5 sm:grid-cols-[repeat(var(--vx-boxes),minmax(0,1fr))]"
      style={{ ["--vx-boxes" as string]: items.length } as CSSProperties}
    >
      {items.map((item) => (
        <div key={item.label} className={cn("rounded border px-2 py-1.5 max-sm:odd:last:col-span-2", RULE, item.chosen && ZEBRA_BG)}>
          <dt className={cn("text-[9px] leading-tight", item.chosen ? STRONG_TEXT : "text-neutral-600")}>
            {item.label}
            {item.hint ? <span className="text-neutral-500"> · {item.hint}</span> : null}
          </dt>
          <dd className={cn("text-[11px] font-bold tabular-nums", item.chosen && STRONG_TEXT)}>{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The value the approach concludes, in the box of the cover's concluded value. */
function Conclusion({ name, value, words, className }: { name: string; value: string; words: string; className?: string }) {
  return (
    <div className={cn("overflow-hidden rounded-xl bg-white text-[#1a1a1a] shadow-lift ring-1 ring-black/5", className)}>
      <p className={cn("py-1 text-center text-[10px] font-bold tracking-wider", STRONG_BG)}>CONCLUSIÓN</p>
      <div className="p-1.5">
        <div className={cn("border px-2 py-2 text-center", ZEBRA_BG, "border-[var(--caratula-dark-blue,#00285A)]")}>
          <p className={cn("text-[10px] font-bold tracking-wide", STRONG_TEXT)}>{name}</p>
          <p className={cn("text-xl leading-tight font-bold tabular-nums sm:text-2xl", STRONG_TEXT)}>
            {value} <span className="text-sm">M.N.</span>
          </p>
          <p className="text-[8.5px] text-neutral-700">{words}</p>
        </div>
      </div>
    </div>
  );
}

const SubTitle = ({ children }: { children: ReactNode }) => <p className={cn("text-[10px] font-bold tracking-wide", STRONG_TEXT)}>{children}</p>;

const Group = ({ label, palette, children }: { label: string; palette: string; children: ReactNode }) => (
  <figure className="grid gap-3 lg:gap-0" style={paletteVars(palette)}>
    <figcaption className="sr-only">{label}</figcaption>
    {children}
  </figure>
);

function CostMockup() {
  return (
    <Group
      palette="bosque"
      label="Tablas del enfoque de costos de un avalúo de ejemplo: terreno de 240 m² en $1,257,120.00, construcciones en $2,015,625.00, instalaciones especiales en $94,534.00 y valor físico de reposición de $3,370,000.00 M.N."
    >
      <Sheet tag="A" title="TERRENO" note="Homologación indirecta" label="Tabla del terreno" className="lg:mr-[38%]">
        <Table
          columns={[
            { label: "Fracción", align: "center" },
            { label: "Superficie de terreno (m²)" },
            { label: "Valor unitario de mercado ($/m²)" },
            { label: "Factor resultante" },
            { label: "Valor unitario resultante ($/m²)" },
            { label: "Valor parcial ($)" },
          ]}
          rows={[[{ text: "1", bold: true }, "240.00", "5,400.00", { text: "0.97", bold: true }, "5,238.00", { text: "$1,257,120.00", strong: true, tone: true }]]}
        />
        <p className="text-[9px] text-neutral-500">El factor resultante proviene de la homologación de terrenos.</p>
      </Sheet>

      <Sheet
        tag="B · C"
        title="CONSTRUCCIONES E INSTALACIONES ESPECIALES"
        label="Tablas de construcciones e instalaciones especiales"
        minWidth="40rem"
        className="relative lg:-mt-3 lg:ml-6"
      >
        <SubTitle>B) CONSTRUCCIONES</SubTitle>
        <Table
          columns={[
            { label: "Ref.", align: "center" },
            { label: "Tipo de construcción", align: "left" },
            { label: "Superficie (m²)" },
            { label: "VRN ($/m²)" },
            { label: "Edad (años)" },
            { label: "Vida útil" },
            { label: "Factor de edad" },
            { label: "Factor de conservación" },
            { label: "Factor resultante" },
            { label: "Valor neto de reposición ($)" },
          ]}
          rows={[
            [
              { text: "T-1", bold: true },
              "Casa habitación, 2 niveles, calidad media",
              "215.00",
              "12,500.00",
              "15",
              "70",
              "0.79",
              "0.95",
              { text: "0.75", bold: true },
              { text: "$2,015,625.00", strong: true, tone: true },
            ],
          ]}
        />
        <SubTitle>C) INSTALACIONES ESPECIALES</SubTitle>
        <Table
          columns={[
            { label: "Ref.", align: "center" },
            { label: "Descripción", align: "left" },
            { label: "Unidad", align: "center" },
            { label: "Cant." },
            { label: "VRN unitario ($)" },
            { label: "Edad (años)" },
            { label: "Vida útil" },
            { label: "Factor de edad" },
            { label: "Factor de conservación" },
            { label: "Factor resultante" },
            { label: "Valor neto de reposición ($)" },
          ]}
          rows={[
            [{ text: "IE-1", bold: true }, "Cisterna de concreto con equipo de bombeo", "lote", "1", "65,000.00", "10", "40", "0.75", "0.95", { text: "0.71", bold: true }, { text: "$46,150.00", bold: true }],
            [{ text: "IE-2", bold: true }, "Barda perimetral de block", "ml", "48.00", "1,600.00", "12", "40", "0.70", "0.90", { text: "0.63", bold: true }, { text: "$48,384.00", bold: true }],
          ]}
          total={["Suma de instalaciones especiales", "$94,534.00"]}
        />
        <Boxes
          items={[
            { label: "A) Terreno", hint: "redondeado", value: "$1,260,000.00" },
            { label: "B) Construcciones", hint: "redondeado", value: "$2,020,000.00" },
            { label: "C) Instalaciones especiales", hint: "redondeado", value: "$90,000.00" },
            { label: "Valor físico sin redondear", value: "$3,367,279.00", chosen: true },
          ]}
        />
      </Sheet>

      <Conclusion
        name="VALOR FÍSICO DE REPOSICIÓN"
        value="$3,370,000.00"
        words="(TRES MILLONES TRESCIENTOS SETENTA MIL PESOS 00/100 M.N.)"
        className="relative lg:-mt-2 lg:ml-auto lg:w-1/2"
      />
    </Group>
  );
}

/**
 * The five comparables of the example (invented streets and neighbourhoods),
 * shared with the dictamen's pages: offer ÷ built area = unit value.
 */
export const COMPARABLES = [
  { ref: "1", street: "Calle Fresno", colonia: "Las Arboledas", offer: "$3,762,000.00", area: "209.00", unit: "$18,000.00", distance: "350 m" },
  { ref: "2", street: "Av. de los Pinos", colonia: "Real del Valle", offer: "$4,180,000.00", area: "224.00", unit: "$18,660.71", distance: "420 m" },
  { ref: "3", street: "Calle Cedro", colonia: "Lomas del Sur", offer: "$3,596,000.00", area: "206.00", unit: "$17,456.31", distance: "510 m" },
  { ref: "4", street: "Av. Santa Fe", colonia: "Santa Fe Norte", offer: "$4,350,000.00", area: "232.00", unit: "$18,750.00", distance: "380 m" },
  { ref: "5", street: "Calle San Miguel", colonia: "Los Arcángeles", offer: "$3,895,000.00", area: "212.50", unit: "$18,329.41", distance: "290 m" },
] as const;

export const HOMOLOGATION = [
  ["1", "$18,000.00", "0.99", "1.03", "1.00", "1.02", "0.96", "1.00", "$18,000.00"],
  ["2", "$18,660.71", "1.01", "1.00", "1.02", "0.98", "0.95", "0.96", "$17,914.28"],
  ["3", "$17,456.31", "0.98", "1.01", "1.00", "1.03", "0.97", "0.99", "$17,281.75"],
  ["4", "$18,750.00", "1.02", "0.99", "1.01", "0.99", "0.94", "0.95", "$17,812.50"],
  ["5", "$18,329.41", "1.00", "1.02", "0.99", "1.01", "0.96", "0.98", "$17,962.82"],
];

/** A row of plain cells with the first one (the reference) and the last two (the resulting factor and the figure) set apart. */
const homologationRow = (row: string[]): Cell[] =>
  row.map((text, index) => {
    if (index === 0) return { text, strong: true };
    if (index === row.length - 2) return { text, bold: true };
    if (index === row.length - 1) return { text, strong: true, tone: true };
    return text;
  });

function MarketMockup() {
  return (
    <Group
      palette="terracota"
      label="Tablas del enfoque de mercado de un avalúo de ejemplo: cinco comparables de inmuebles en venta, su homologación con seis factores, promedio de $17,794.27 por metro cuadrado, valor unitario adoptado de $18,000.00 y valor comparativo de mercado de $3,870,000.00 M.N."
    >
      <Sheet
        tag="X.1"
        title="COMPARABLES · INMUEBLES EN VENTA"
        note="Sujeto: casa habitación, 215.00 m²"
        label="Tabla de comparables"
        minWidth="30rem"
        className="lg:mr-[12%]"
      >
        <Table
          columns={[
            { label: "Ref.", align: "center" },
            { label: "Ubicación", align: "left" },
            { label: "Oferta (inmueble)" },
            { label: "Superficie construida (m²)" },
            { label: "Valor unitario ($/m²)" },
          ]}
          rows={COMPARABLES.map((comparable) => [
            { text: comparable.ref, strong: true },
            { text: comparable.street, sub: comparable.colonia },
            comparable.offer,
            comparable.area,
            { text: comparable.unit, bold: true },
          ])}
        />
      </Sheet>

      <Sheet
        tag="X.2"
        title="HOMOLOGACIÓN (INMUEBLES EN VENTA)"
        note="Factores con 2 decimales"
        label="Tabla de homologación"
        minWidth="33rem"
        className="relative lg:-mt-2 lg:mr-[6%] lg:ml-10"
      >
        <Table
          columns={[
            { label: "Ref.", align: "center" },
            { label: "Valor unitario $/m²" },
            { label: "Sup." },
            { label: "Ubic." },
            { label: "Edad" },
            { label: "Cons." },
            { label: "Neg." },
            { label: "FRe" },
            { label: "Valor unitario homologado $/m²" },
          ]}
          rows={HOMOLOGATION.map(homologationRow)}
        />
        <Boxes
          items={[
            { label: "Promedio homologado", value: "$17,794.27 /m²" },
            { label: "Mediana homologada", value: "$17,914.28 /m²" },
            { label: "Valor unitario adoptado", value: "$18,000.00 /m²", chosen: true },
            { label: "Superficie construida del sujeto", value: "215.00 m²" },
          ]}
        />
      </Sheet>

      <Conclusion
        name="VALOR COMPARATIVO DE MERCADO"
        value="$3,870,000.00"
        words="(TRES MILLONES OCHOCIENTOS SETENTA MIL PESOS 00/100 M.N.)"
        className="relative lg:-mt-2 lg:ml-auto lg:w-1/2"
      />
    </Group>
  );
}

const RENTS = [
  ["1", "$25,500.00", "210.00", "$121.43", "0.97", "1.00", "1.01", "1.02", "1.00", "$121.43"],
  ["2", "$27,600.00", "230.00", "$120.00", "0.96", "1.02", "0.99", "1.00", "0.97", "$116.40"],
  ["3", "$23,600.00", "200.00", "$118.00", "0.98", "0.99", "1.02", "1.01", "1.00", "$118.00"],
  ["4", "$26,800.00", "215.00", "$124.65", "0.97", "1.01", "1.00", "0.99", "0.97", "$120.91"],
];

/** The criterion column of Bravo Armejo's table stays in view while its rates scroll (a phone). */
const PINNED = "sticky left-0 z-[1]";

const RATES = ["7 %", "8 %", "9 %", "10 %", "11 %", "12 %"];

/**
 * Bravo Armejo's table: each criterion, its six descriptors and the column
 * the appraiser rated (0 is 7 %). Seven criteria, so the capitalization of a
 * column is its rate / 7 and the resulting rate is Σ count × capitalization:
 * 2 × 1.0000 + 4 × 1.1429 + 1 × 1.4286 = 8.0000 %.
 */
const RATE_CRITERIA: Array<{ name: string; options: Array<string | [string, string]>; rated: number }> = [
  { name: "EDAD (AÑOS)", options: ["0 - 5", "5 - 20", "20 - 40", "40 - 50", "50 - 60", "MÁS DE 60"], rated: 1 },
  { name: "VIDA ÚTIL REMANENTE", options: ["MÁS DE 60", "50 - 60", "40 - 50", "20 - 40", "5 - 20", "TERMINADA"], rated: 1 },
  { name: "ESTADO DE CONSERVACIÓN", options: ["NUEVA", "MUY BUENO", "BUENO", "REGULAR", "MALO", "RUINOSO"], rated: 1 },
  { name: "PROYECTO", options: ["MUY BUENO", "BUENO", "ADECUADO", "REGULAR", "DEFICIENTE", "MALO"], rated: 0 },
  {
    name: "REL. SUP. (TERRENO/CONSTR.)",
    options: [
      ["CONST>TERR", "MAYOR 3-1"],
      ["CONST>TERR", "HASTA 3-1"],
      ["CONST>TERR", "HASTA 2-1"],
      ["CONST=TERR", "1 - 1"],
      ["TERR>CONST", "HASTA 3-1"],
      ["TERR>CONST", "MAYOR 3-1"],
    ],
    rated: 3,
  },
  {
    name: "USO DEL INMUEBLE",
    options: [
      ["CASA", "UNIF."],
      ["EDIF. PROD.", "HAB-COM"],
      ["DPTO/CASA", "CONDOM."],
      ["OFNA/LOCAL", "CONDOM."],
      ["OFNA/LOCAL", "UNIF."],
      ["BODEGA", "INDUSTRIA"],
    ],
    rated: 0,
  },
  { name: "CLASIFICACIÓN DE ZONA", options: ["LUJO", "1ER. ORDEN", "2DO. ORDEN", "3ER. ORDEN", "PROL. SERV. COM.", "PROL. SERV. INC."], rated: 1 },
];

const RATE_RESULT: Array<[string, string[]]> = [
  ["SUMA CALIFICACIONES", ["2", "4", "0", "1", "0", "0"]],
  ["CAPITALIZACIÓN", ["1.0000", "1.1429", "1.2857", "1.4286", "1.5714", "1.7143"]],
  ["TASAS PARCIALES", ["2.0000", "4.5714", "0.0000", "1.4286", "0.0000", "0.0000"]],
];

function RateTable() {
  const head = cn("border px-1 py-1 text-center font-bold", PASTEL_BG, RULE);
  const cell = cn("border px-1 py-1 text-center", RULE);
  const ratesHead = (name: string) => (
    <>
      <tr>
        <th rowSpan={2} className={cn(head, PINNED, "w-[19%]")}>
          {name}
        </th>
        <th colSpan={RATES.length} className={head}>
          TASAS
        </th>
      </tr>
      <tr>
        {RATES.map((rate) => (
          <th key={rate} className={head}>
            {rate}
          </th>
        ))}
      </tr>
    </>
  );
  return (
    <table className={cn("w-full table-fixed border-collapse border text-[9px] leading-tight tabular-nums", RULE)}>
      <tbody>
        {ratesHead("CONCEPTO")}
        {RATE_CRITERIA.map((criterion) => (
          <RateCriterion key={criterion.name} criterion={criterion} cell={cell} />
        ))}
        {ratesHead("RESULTADO")}
        {RATE_RESULT.map(([name, values]) => (
          <tr key={name}>
            <td className={cn(cell, PINNED, "bg-white text-neutral-600 italic")}>{name}</td>
            {values.map((value, index) => (
              <td key={index} className={cell}>
                {value}
              </td>
            ))}
          </tr>
        ))}
        <tr className={cn("font-bold", ZEBRA_BG, STRONG_TEXT)}>
          <td className={cn(cell, PINNED, ZEBRA_BG, "text-[10px]")}>TASA RESULTANTE</td>
          <td colSpan={RATES.length} className={cn(cell, "pr-6 text-right text-[11px]")}>
            8.0000 %
          </td>
        </tr>
      </tbody>
    </table>
  );
}

function RateCriterion({ criterion, cell }: { criterion: (typeof RATE_CRITERIA)[number]; cell: string }) {
  return (
    <>
      <tr>
        <td className={cn(cell, PINNED, "bg-white font-bold", STRONG_TEXT)}>{criterion.name}</td>
        {criterion.options.map((option, index) => (
          <td key={index} className={cell}>
            {typeof option === "string" ? (
              option
            ) : (
              <>
                <span className="block text-[7.5px] text-neutral-500">{option[0]}</span>
                {option[1]}
              </>
            )}
          </td>
        ))}
      </tr>
      <tr>
        <td className={cn(cell, PINNED, ZEBRA_BG, "text-neutral-600 italic")}>calificación</td>
        {criterion.options.map((_, index) => (
          <td key={index} className={cn(cell, index === criterion.rated ? cn("font-bold", STRONG_BG) : ZEBRA_BG)}>
            {index === criterion.rated ? "1" : ""}
          </td>
        ))}
      </tr>
    </>
  );
}

/** Two-column list of a concept and its amount; `strong` rows are the ones that add up. */
function Ledger({ rows }: { rows: Array<{ label: string; value: string; strong?: boolean; bold?: boolean }> }) {
  return (
    <table className={cn("w-full border-collapse border text-[10px] leading-tight tabular-nums", RULE)}>
      <tbody>
        {rows.map((row) => (
          <tr key={row.label} className={cn("border-b last:border-0", RULE, row.strong && cn("font-bold", ZEBRA_BG, STRONG_TEXT))}>
            <td className="px-2 py-1 text-left">{row.label}</td>
            <td className={cn("px-2 py-1 text-right whitespace-nowrap", row.bold && "font-bold")}>{row.value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function IncomeMockup() {
  return (
    <Group
      palette="acero"
      label="Tablas del enfoque de ingresos de un avalúo de ejemplo: homologación de cuatro rentas con renta unitaria adoptada de $120.00 por metro cuadrado al mes, cálculo de la tasa con la tabla de Bravo Armejo (8.0000 %), deducciones del 16 %, ingreso neto anual de $260,064.00 y valor por capitalización de rentas de $3,250,000.00 M.N."
    >
      <Sheet
        tag="XI.1"
        title="HOMOLOGACIÓN DE RENTAS"
        note="Factores con 2 decimales"
        label="Tabla de homologación de rentas"
        minWidth="33rem"
        className="lg:mr-[26%]"
      >
        <Table
          columns={[
            { label: "Ref.", align: "center" },
            { label: "Renta mensual" },
            { label: "Superficie (m²)" },
            { label: "Renta unitaria $/m²/mes" },
            { label: "Neg." },
            { label: "Ubic." },
            { label: "Sup." },
            { label: "Cons." },
            { label: "FRe" },
            { label: "Renta unitaria homologada $/m²/mes" },
          ]}
          rows={RENTS.map(homologationRow)}
        />
        <Boxes
          items={[
            { label: "Promedio homologado", value: "$119.19 /m²/mes" },
            { label: "Mediana homologada", value: "$119.46 /m²/mes" },
            { label: "Renta unitaria adoptada", value: "$120.00 /m²/mes", chosen: true },
          ]}
        />
      </Sheet>

      <Sheet
        tag="XI.2"
        title="CÁLCULO DE TASA · TABLA DE BRAVO ARMEJO"
        note="Partidas de calificación"
        label="Tabla de Bravo Armejo"
        minWidth="32rem"
        phoneScroll
        className="relative lg:-mt-3 lg:ml-6"
      >
        <RateTable />
        <p className="text-[9px] text-neutral-500">Fuente: tabla de Bravo Armejo para la construcción de la tasa de capitalización.</p>
      </Sheet>

      <div className="relative grid gap-3 lg:mt-3 lg:ml-6 lg:grid-cols-2 lg:items-start">
        <Sheet tag="XI.3" title="DEDUCCIONES" label="Tabla de deducciones">
          <Ledger
            rows={[
              { label: "Ingreso bruto anual", value: "$309,600.00", bold: true },
              { label: "Vacíos · 5 %", value: "− $15,480.00" },
              { label: "Predial · 1 %", value: "− $3,096.00" },
              { label: "Mantenimiento · 4 %", value: "− $12,384.00" },
              { label: "Administración · 5 %", value: "− $15,480.00" },
              { label: "Seguros · 1 %", value: "− $3,096.00" },
              { label: "Deducciones · 16 %", value: "− $49,536.00", strong: true },
              { label: "Ingreso neto anual", value: "$260,064.00", strong: true },
            ]}
          />
          <p className="text-[9px] text-neutral-500">Ingreso bruto: 215.00 m² × $120.00/m²/mes × 12 meses.</p>
        </Sheet>
        <div className="grid gap-3">
          <Sheet tag="XI.4" title="TASA DE CAPITALIZACIÓN" label="Tabla de la tasa de capitalización">
            <Ledger
              rows={[
                { label: "Ingreso neto anual", value: "$260,064.00" },
                { label: "Tasa de capitalización · Bravo Armejo", value: "8.0000 %", bold: true },
                { label: "Valor por capitalización · $260,064.00 ÷ 0.08", value: "$3,250,800.00", strong: true },
              ]}
            />
          </Sheet>
          <Conclusion
            name="VALOR POR CAPITALIZACIÓN DE RENTAS"
            value="$3,250,000.00"
            words="(TRES MILLONES DOSCIENTOS CINCUENTA MIL PESOS 00/100 M.N.)"
          />
        </div>
      </div>
    </Group>
  );
}

export const APPROACH_MOCKUPS = {
  costos: CostMockup,
  mercado: MarketMockup,
  ingresos: IncomeMockup,
} as const;
