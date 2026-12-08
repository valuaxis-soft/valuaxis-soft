import { AlertTriangle, ExternalLink, ImageOff } from "lucide-react";
import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import {
  ADDRESS_LABELS,
  ADDRESS_PARTS,
  DATA_VERIFIED_LABELS,
  OPERATION_TYPE_LABELS,
  UNIT_BASIS_LABELS,
  URBAN_PROXIMITY_LABELS,
  STREET_TYPE_LABEL,
  streetTypeText,
  characteristicLabelOf,
  formatComparableId,
  ageFromYear,
  todayInMexico,
} from "@/features/valuations/calculation/comparable-card";
import type { ComparableCardDto } from "@/features/valuations/calculation/comparable-card.service";
import { reviewStatusOf } from "@/features/valuations/calculation/comparable-review";
import { isMachineryComparable, machineryCardRows, vehicleCardRows } from "@/features/valuations/calculation/comparable-machinery";
import { comparableClassOf, comparableMarketLabel, type ComparableClass } from "@/features/valuations/calculation/comparable-classes";
import { exchangeNote } from "@/features/valuations/calculation/comparable-currency";
import { isVehicleKind, kindOfComparable } from "@/features/valuations/calculation/comparable-kinds";
import { reviewCheckLabel } from "@/features/valuations/calculation/comparable-review-checklist";
import {
  COMPARABLE_TYPE_LABELS,
  defaultCharacteristicFields,
  isBuiltComparableType,
  isRentComparableType,
  type ComparableDto,
  type ComparableType,
} from "@/features/valuations/calculation/market-types";
import { formatAgrarianHectares } from "@/features/valuations/services/concept-value-format";
import { cn } from "@/lib/utils";
import { ComparableValidityLine } from "./comparable-validity-badge";
import { SheetSection, SheetTable, type Printable, type SheetItem } from "./comparable-sheet";
import { REVIEW_TONE_STYLES } from "./review-status-style";
import { DisclosureChevron } from "@/components/ui/disclosure-chevron";

const money = (value: number | null | undefined) =>
  value === null || value === undefined ? "—" : value.toLocaleString("es-MX", { style: "currency", currency: "MXN" });
const number = (value: number | null | undefined) =>
  value === null || value === undefined ? "—" : value.toLocaleString("es-MX", { maximumFractionDigits: 4 });
/**
 * A surface in m² in hectares, both ways the firm reads them (video 10.3):
 * 4,780 m² is "0.478 ha (00-47-80.00)".
 */
const hectaresText = (squareMeters: number | null | undefined) =>
  squareMeters === null || squareMeters === undefined || squareMeters <= 0
    ? "—"
    : `${(squareMeters / 10_000).toLocaleString("es-MX", { maximumFractionDigits: 4 })} ha (${formatAgrarianHectares(squareMeters / 10_000)})`;
/** "2026-10-07" → "07/10/2026". */
export const dayText = (value: string | null | undefined) => (value ? value.split("-").reverse().join("/") : "—");
const orDash = (value: string | null | undefined) => (value?.trim() ? value : "—");

const AREA_LABELS: Record<ComparableType, string> = {
  TERRENO_VENTA: "Superficie de terreno (m²)",
  TERRENO_RENTA: "Superficie de terreno (m²)",
  INMUEBLE_VENTA: "Superficie construida (m²)",
  INMUEBLE_RENTA: "Superficie rentable (m²)",
};

/** A link to the listing that stays active in a printed PDF. */
function ListingLink({ href, printable }: { href: string; printable: boolean }) {
  return (
    <a
      className={cn("inline-flex items-center gap-1 break-all underline-offset-2 hover:underline", printable ? "text-[#1d4ed8] underline" : "text-primary")}
      href={href}
      target="_blank"
      rel="noopener noreferrer"
    >
      <ExternalLink className="size-3.5 shrink-0" /> {href}
    </a>
  );
}

/**
 * "Ficha del comparable": what the appraiser checks against the listing —
 * the photos and the screenshot of the listing, the offer, where it is, who
 * offers it, its land and construction, and the valuations it was used in.
 * Grouped as the tables of the dictamen. In the calculation memory
 * (`printable`) it leaves out the review, the warnings and the uses. A
 * machine's card shows the machine's data instead of the land and the
 * construction, and no price per m² (24 Nov 2026).
 */
export function ComparableCardView({ card, printable = false, map, machinery: machineryHint }: {
  card: ComparableCardDto;
  /** On the paper of the memory; "compact", the memory of print rules 2. */
  printable?: Printable;
  /** The map with the comparable's pin, under its location (V8.2); the printed memory has none. */
  map?: ReactNode;
  /** The comparable is of machinery and equipment (its class); without it, one that carries a machine's data is. */
  machinery?: boolean;
}) {
  const { comparable, type } = card;
  // The names the market gives the card's data (its columns renamed, or renamed in the card: video 8.9).
  const named = (key: string, label: string) => card.fieldLabels?.[key]?.trim() || label;
  const rent = isRentComparableType(type);
  const unitValue = comparable.area && comparable.price ? comparable.price / comparable.area : null;
  const operation = comparable.operationType ?? (rent ? "RENTA" : "VENTA");
  const id = formatComparableId(comparable.folio);
  const builtins = defaultCharacteristicFields(type);
  const extra = Object.entries(comparable.extra ?? {});
  const review = comparable.review;
  const built = isBuiltComparableType(type);
  const kind = kindOfComparable({ type, constructionType: comparable.constructionType, propertyDetails: comparable.propertyDetails });
  // A machine's card by its class (comparable-classes), or by the machine's data it carries.
  const machinery = isMachineryComparable(comparable, machineryHint
    ?? comparableClassOf({ assetClass: comparable.propertyDetails?.assetClass, constructionType: comparable.constructionType }) === "MAQUINARIA");
  // An automobile, a truck…: the fields of the automobile book.
  const vehicle = machinery && isVehicleKind(kind?.key);
  // An offer in dollars shows the dollars, the rate and the pesos the calculation uses.
  const exchange = exchangeNote(comparable);
  // The land's area also in "Terreno" (V5.4-12): the area of a land comparable, the land of a built one.
  const landArea = built ? comparable.landArea : comparable.area;
  // Rural land is managed in hectares (video 10.3): a land comparable gives its surface and its unit value
  // per hectare too, and a built one whose land reaches a hectare its surface. Not in a memory concluded before.
  const hectares = card.hectares !== false && !machinery;
  const landInHectares = hectares && (!built || (landArea ?? 0) >= 10_000);
  const perHectare = hectares && !built && !rent;

  const offer: SheetItem[] = [
    { label: machinery ? "Tipo de bien" : "Tipo de inmueble", value: kind?.label ?? "—" },
    { label: rent ? "Renta mensual" : "Precio de oferta", value: <span className="font-semibold tabular-nums">{money(comparable.price)}</span> },
    ...(rent ? [{ label: "Renta anual", value: <span className="tabular-nums">{money(comparable.price === null ? null : comparable.price * 12)}</span> }] : []),
    ...(exchange ? [{ label: "Precio en dólares", value: <span className="tabular-nums" data-exchange-note="">{exchange}</span>, wide: true }] : []),
    ...(machinery ? [] : [
      { label: rent ? "$/m²/mes" : "$/m²", value: <span className="tabular-nums">{money(unitValue)}</span> },
      ...(perHectare ? [{ label: "$/ha", value: <span className="tabular-nums" data-card-per-hectare="">{money(unitValue === null ? null : unitValue * 10_000)}</span> }] : []),
      { label: AREA_LABELS[type], value: <span className="tabular-nums">{number(comparable.area)}</span> },
    ]),
    { label: "Operación", value: OPERATION_TYPE_LABELS[operation] },
    { label: named("offerDate", "Fecha de la oferta"), value: dayText(comparable.offerDate) },
    // A machine shows its age here: its «Construcción» is not shown, and its «Año» is in «Datos de la máquina».
    // Not captured, the age of its «Año» to today (the card has no valuation's day).
    ...(machinery ? [{ label: "Edad (años)", value: number(comparable.propertyDetails?.age ?? ageFromYear(comparable.machinery?.year, todayInMexico())) }] : []),
  ];
  const location: SheetItem[] = [
    { label: "Ubicación", value: orDash(comparable.location), wide: true },
    ...ADDRESS_PARTS.flatMap((part) => [
      // The type of road beside the road (with «Otro», which one); one captured before it existed reads «Calle».
      ...(part === "street" ? [{ label: STREET_TYPE_LABEL, value: streetTypeText(comparable.address) }] : []),
      { label: ADDRESS_LABELS[part], value: orDash(comparable.address?.[part]) },
    ]),
    { label: named("urbanProximity", "Proximidad urbana"), value: comparable.urbanProximity ? URBAN_PROXIMITY_LABELS[comparable.urbanProximity] : "—" },
    {
      label: "Latitud, longitud",
      value: comparable.latitude !== null && comparable.latitude !== undefined && comparable.longitude !== null && comparable.longitude !== undefined
        ? `${comparable.latitude}, ${comparable.longitude}` : "—",
    },
  ];
  const source: SheetItem[] = [
    { label: named("sourceName", "Fuente o portal"), value: orDash(comparable.sourceName) },
    // Printed without them (the memoria leaves them out unless the appraiser includes them), the rows go too.
    ...(printable && !comparable.contactName && !comparable.contactPhone ? [] : [
      { label: named("contactName", "Contacto"), value: orDash(comparable.contactName) },
      { label: named("contactPhone", "Teléfono"), value: orDash(comparable.contactPhone) },
    ]),
    { label: named("consultedOn", "Fecha de consulta"), value: dayText(comparable.consultedOn) },
    { label: named("validUntil", "Vigencia de la oferta"), value: dayText(comparable.validUntil) },
    { label: named("publicationId", "ID de publicación"), value: orDash(comparable.listingDetails?.publicationId) },
    { label: named("url", "Liga del anuncio"), value: comparable.url ? <ListingLink href={comparable.url} printable={Boolean(printable)} /> : "—", wide: true },
  ];
  const land: SheetItem[] = [
    { label: named("landArea", "Superficie de terreno (m²)"), value: <span className="tabular-nums">{number(landArea)}</span> },
    ...(landInHectares ? [{ label: "Superficie de terreno (ha)", value: <span className="tabular-nums" data-card-hectares="">{hectaresText(landArea)}</span> }] : []),
    { label: named("landUse", "Uso de suelo"), value: orDash(comparable.landUse) },
    ...builtins.filter((field) => !["area", "price", "notes", "conservation", "quality"].includes(field.key)).map((field) => {
      const value = comparable[field.key as keyof typeof comparable];
      // The format's tag of the zoning key reads "USO DE SUELO", like the description above it.
      const label = field.key === "landUseKey" ? "Clave de uso de suelo" : field.label.charAt(0) + field.label.slice(1).toLowerCase();
      return { label, value: value === null || value === undefined || value === "" ? "—" : String(value) };
    }),
    { label: named("paving", "Pavimento / acceso"), value: orDash(comparable.propertyDetails?.paving) },
    { label: named("blockPosition", "Ubicación en manzana"), value: orDash(comparable.propertyDetails?.blockPosition) },
  ];
  const machine: SheetItem[] = machinery ? (vehicle ? vehicleCardRows : machineryCardRows)(comparable.machinery).map((row) => ({ label: row.label, value: row.value })) : [];
  const construction: SheetItem[] = built && !machinery ? [
    { label: named("constructionType", "Tipo de construcción"), value: orDash(comparable.constructionType) },
    { label: "Calidad", value: orDash(comparable.quality) },
    { label: "Conservación", value: orDash(comparable.conservation) },
    { label: named("age", "Edad (años)"), value: number(comparable.propertyDetails?.age) },
    ...(comparable.propertyDetails?.year ? [{ label: "Año", value: String(comparable.propertyDetails.year) }] : []),
    { label: named("levels", "Niveles"), value: number(comparable.propertyDetails?.levels) },
    { label: named("bedrooms", "Recámaras"), value: number(comparable.bedrooms) },
    { label: named("bathrooms", "Baños"), value: number(comparable.bathrooms) },
    { label: named("parking", "Estacionamientos"), value: number(comparable.propertyDetails?.parking) },
  ] : [];
  const characteristics: SheetItem[] = [
    ...extra.map(([key, value]) => ({ label: characteristicLabelOf(key, card.characteristicLabels), value })),
    ...(comparable.attributes ?? []).map((attribute) => ({ label: attribute.name, value: attribute.value })),
    ...(comparable.characteristicsText ? [{ label: "Texto de características", value: comparable.characteristicsText, wide: true }] : []),
    { label: "Observaciones", value: orDash(comparable.notes), wide: true },
  ];
  const details = listingDetailItems(comparable, Boolean(printable));

  return (
    <article className={cn("grid text-sm", printable === "compact" ? "gap-1.5" : "gap-3", printable && "text-black")} data-comparable-card={id ?? comparable.id}>
      <ComparableCardHeader
        id={id}
        type={type}
        assetClass={machinery ? "MAQUINARIA" : "INMUEBLE"}
        // Its number is its place in a valuation: one in the base general has none (QA of video 9.4).
        reference={card.valuation ? comparable.reference : null}
        review={printable ? null : review}
        where={card.valuation ? `Capturado en el avalúo ${card.valuation.folio}` : "En la base general, sin avalúo"}
      />
      {printable ? null : <ComparableValidityLine validity={card.validity} />}

      {printable ? null : <ComparableCardWarnings warnings={card.warnings} />}

      <div className={cn("grid gap-3", printable ? "grid-cols-2" : "sm:grid-cols-2")}>
        <SheetSection title="Fotografías" printable={printable}>
          {comparable.photos.length ? (
            // Up to ten photos: four a row past six, so the card stays the height it had.
            <div className={cn("grid gap-1.5 p-1.5", comparable.photos.length > 6 ? "grid-cols-4" : "grid-cols-3")} data-card-photos>
              {comparable.photos.map((photo) => (
                <a key={photo.id} href={photo.url} target="_blank" rel="noopener noreferrer" className="block aspect-square overflow-hidden rounded-sm border bg-muted">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={photo.url} alt={photo.title} className="size-full object-cover" />
                </a>
              ))}
            </div>
          ) : (
            <p className="flex items-center gap-1 p-2 text-xs text-muted-foreground"><ImageOff className="size-4" /> Sin fotografías.</p>
          )}
        </SheetSection>
        <SheetSection title="Pantalla de referencia" printable={printable}>
          {comparable.screenshot ? (
            <a href={comparable.screenshot.url} target="_blank" rel="noopener noreferrer" className="block p-1.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={comparable.screenshot.url} alt="Pantalla de referencia del anuncio" className="max-h-64 w-full object-contain" />
            </a>
          ) : (
            <p className="flex items-center gap-1 p-2 text-xs text-highlight-strong"><AlertTriangle className="size-4" /> Sin pantalla de referencia.</p>
          )}
        </SheetSection>
      </div>

      <SheetSection title="Oferta" printable={printable}><SheetTable items={offer} printable={printable} /></SheetSection>
      <SheetSection title="Ubicación" printable={printable}>
        <SheetTable items={location} printable={printable} />
        {printable ? null : map}
      </SheetSection>
      <SheetSection title="Fuente de información" printable={printable}>
        <SheetTable items={source} printable={printable} />
        {comparable.listingText && !printable ? (
          <details className="border-t p-2">
            <summary className="cursor-pointer text-xs text-muted-foreground"><DisclosureChevron className="mr-1 inline-block size-3.5 align-[-2px]" />Texto del anuncio como se pegó</summary>
            <p className="mt-2 text-xs whitespace-pre-wrap">{comparable.listingText}</p>
          </details>
        ) : null}
      </SheetSection>
      {machinery ? (
        <SheetSection title={vehicle ? "Datos del vehículo" : "Datos de la máquina o equipo"} printable={printable}><div data-machinery-card data-vehicle-card={vehicle ? "" : undefined}><SheetTable items={machine} printable={printable} /></div></SheetSection>
      ) : (
        <SheetSection title="Terreno" printable={printable}><SheetTable items={land} printable={printable} /></SheetSection>
      )}
      {construction.length ? (
        <SheetSection title="Construcción" printable={printable}><SheetTable items={construction} printable={printable} /></SheetSection>
      ) : null}
      <SheetSection title="Características y observaciones" printable={printable}><SheetTable items={characteristics} printable={printable} /></SheetSection>
      {details.length ? (
        <SheetSection title="Más datos del anuncio" printable={printable}><SheetTable items={details} printable={printable} /></SheetSection>
      ) : null}

      {printable ? null : <ComparableCardReview review={review} />}

      {printable ? null : <ComparableCardUses uses={card.uses} />}
    </article>
  );
}

/** The band over the card: its number, its type, its reference, its review and where it was captured. */
export function ComparableCardHeader(props: {
  id: string | null;
  type: ComparableType;
  /** A machine's or a vehicle's card never names a real estate market. */
  assetClass?: ComparableClass | null;
  reference: number | null;
  review?: ComparableDto["review"];
  where: string;
}) {
  return (
    <header className="flex flex-wrap items-center gap-2 rounded-sm bg-[var(--caratula-blue,#003B73)] px-3 py-2 text-[color:var(--doc-on-strong,#fff)]" data-card-header="">
      <span className="font-mono text-base font-semibold">{props.id ?? "Sin número"}</span>
      <span className="rounded-sm bg-white/15 px-1.5 py-0.5 text-xs" data-card-market="">{comparableMarketLabel(props.type, props.assetClass)}</span>
      {props.reference ? <span className="rounded-sm bg-white/15 px-1.5 py-0.5 text-xs">Comparable {props.reference}</span> : null}
      {props.review ? (
        <span className={cn("rounded-sm px-1.5 py-0.5 text-xs font-medium", REVIEW_TONE_STYLES[reviewStatusOf(props.review.status, null, props.review).tone].solid)}>
          {reviewStatusOf(props.review.status, null, props.review).label}
        </span>
      ) : null}
      <span className="ml-auto text-xs text-[color:color-mix(in_oklab,var(--doc-on-strong,#fff)_80%,transparent)]">{props.where}</span>
    </header>
  );
}

/** The warnings of the comparable: a notice, never a block. */
export function ComparableCardWarnings({ warnings }: { warnings: ComparableCardDto["warnings"] }) {
  if (!warnings.length) return null;
  return (
    <ul className="grid gap-1 rounded-md border border-highlight/50 bg-highlight/10 p-2 text-xs text-foreground" aria-label="Avisos">
      {warnings.map((warning) => (
        <li key={warning.key} className="flex items-start gap-1"><AlertTriangle className="mt-0.5 size-3.5 shrink-0" /> {warning.message}</li>
      ))}
    </ul>
  );
}

/** «Más datos del anuncio»: what the master workbook or the listing brought that the capture does not ask for. */
export function listingDetailItems(comparable: ComparableDto, printable = false): SheetItem[] {
  if (!comparable.propertyDetails && !comparable.listingDetails) return [];
  return [
    { label: "Moneda", value: comparable.listingDetails?.currency ?? "MXN" },
    { label: "Base del unitario", value: comparable.propertyDetails?.unitBasis ? UNIT_BASIS_LABELS[comparable.propertyDetails.unitBasis] : "—" },
    { label: "Origen del dato", value: orDash(comparable.listingDetails?.dataOrigin) },
    { label: "Datos verificados", value: comparable.listingDetails?.dataVerified ? DATA_VERIFIED_LABELS[comparable.listingDetails.dataVerified] : "—" },
    { label: "Cambio de precio", value: dayText(comparable.listingDetails?.priceChangedOn) },
    { label: "Confianza de la extracción", value: orDash(comparable.listingDetails?.extractionConfidence) },
    ...(comparable.listingDetails?.photoUrl ? [{ label: "URL de la fotografía", value: <ListingLink href={comparable.listingDetails.photoUrl} printable={printable} />, wide: true }] : []),
  ];
}

/** «Revisión»: who reviewed it, when, and every check it saved. */
export function ComparableCardReview({ review }: { review: ComparableDto["review"] }) {
  if (!review || review.status === "POR_REVISAR") return null;
  return (
    <SheetSection title="Revisión">
      <div className="grid gap-2 p-2 text-xs">
        <p>
          {reviewStatusOf(review.status, null, review).label}
          {review.reviewedBy ? ` por ${review.reviewedBy}` : ""}
          {review.reviewedAt ? ` el ${new Date(review.reviewedAt).toLocaleString("es-MX")}` : ""}
        </p>
        <ul className="flex flex-wrap gap-1">
          {/* Every check the review saved, under the name it had then (the firm's list may have changed since). */}
          {Object.entries(review.checks).filter(([, marked]) => marked !== undefined).map(([check, marked]) => (
            <li key={check}><Badge variant={marked ? "secondary" : "destructive"}>{marked ? "✓" : "✗"} {reviewCheckLabel(check, review.labels)}</Badge></li>
          ))}
        </ul>
        {review.notes ? <p className="whitespace-pre-wrap">{review.notes}</p> : null}
      </div>
    </SheetSection>
  );
}

/** «Avalúos en que se usó», each with a link to open it. */
export function ComparableCardUses({ uses }: { uses: ComparableCardDto["uses"] }) {
  return (
    <SheetSection title="Avalúos en que se usó">
      <ul className="grid gap-1 p-2 text-xs">
        {uses.map((use) => (
          <li key={`${use.valuationId}:${use.type}:${use.reference}`} className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{use.folio}</span>
            <span className="text-muted-foreground">{use.title ?? ""}</span>
            {use.client ? <span className="text-muted-foreground">· cliente {use.client}</span> : null}
            <span className="text-muted-foreground">· {COMPARABLE_TYPE_LABELS[use.type]}, comparable {use.reference}, agregado el {dayText(use.addedOn)}</span>
            <a className="text-primary underline-offset-2 hover:underline" href={`/workspace?id=${use.valuationId}`} target="_blank" rel="noopener noreferrer">Abrir avalúo</a>
          </li>
        ))}
        {!uses.length ? <li className="text-muted-foreground">Todavía no se usa en un avalúo.</li> : null}
      </ul>
    </SheetSection>
  );
}
