import type { PrismaClient } from "@prisma/client";
import type { ConceptType, ConceptValueFormat } from "@/features/valuations/model";

export type Tx = Omit<
  PrismaClient,
  "$connect" | "$disconnect" | "$on" | "$transaction" | "$use" | "$extends"
>;

export type SectionPayload = {
  id?: string;
  label?: string;
  title?: string;
  enabled?: boolean;
  required?: boolean;
  sortOrder?: number;
  startOnNewPage?: boolean;
  /** A section the appraiser added: stored under its own id, outside the registry. */
  custom?: boolean;
  /** The appraiser renamed the tab; the title is kept as sent. */
  titleEdited?: boolean;
  /** A registry section the appraiser deleted: stored hidden and read back out of the tab strip. */
  removed?: boolean;
  /** The approaches of the section left out of the dictamen; stored with its configuration. */
  excludedFromReport?: string[];
  blocks?: BlockPayload[];
};

export type BlockPayload = {
  id?: string;
  label?: string;
  title?: string;
  enabled?: boolean;
  required?: boolean;
  sortOrder?: number;
  startOnNewPage?: boolean;
  concepts?: ConceptPayload[];
  subBlocks?: ApartadoPayload[];
  tables?: TablePayload[];
  images?: ImagePayload[];
};

export type ConceptPayload = {
  id?: string;
  label?: string;
  value?: unknown;
  enabled?: boolean;
  type?: ConceptType;
  labelKey?: string;
  valueKey?: string;
  layoutSpan?: "full" | "half";
  rowId?: string;
  spacingBefore?: number;
  spacingAfter?: number;
  valueFormat?: ConceptValueFormat;
  customUnit?: string;
  options?: string[];
  /** Stored with the concept's configuration; `value` carries its last result. */
  formula?: unknown;
  generatedLabel?: string;
  calculationUnlinked?: boolean;
  calculationKey?: string;
  ownLabel?: string;
};

export type ApartadoPayload = {
  id?: string;
  title?: string;
  enabled?: boolean;
  sortOrder?: number;
  startOnNewPage?: boolean;
  concepts?: ConceptPayload[];
  tables?: TablePayload[];
  images?: ImagePayload[];
};

/** A table as sent by the editor: TableV2 (current) or the legacy string grid. */
export type TablePayload = {
  id?: string;
  title?: string;
  version?: number;
  columns?: unknown[];
  columnKeys?: string[];
  rows?: unknown[];
  boundaryDistanceFormats?: Array<{ valueFormat?: ConceptValueFormat; customUnit?: string }>;
  enabled?: boolean;
  schema?: unknown;
};

export type ImagePayload = {
  id?: string;
  title?: string;
  src?: string;
  enabled?: boolean;
  layoutWidth?: "normal" | "wide" | "full";
  layoutWidthPercent?: number;
};

export type CaratulaPayload = {
  numeroAvaluo?: string | null;
  folio?: string | null;
  solicitante?: string | null;
  propietario?: string | null;
  objeto?: string | null;
  proposito?: string | null;
  /** Single signer of clients that do not send `firmas`. */
  valuador?: string | null;
  registroValuador?: string | null;
  /** Every signature, in order; when sent it replaces the stored list. */
  firmas?: unknown;
  valorTotal?: string | number | null;
  valorConLetra?: string | null;
  fechaAvaluo?: string | null;
  /** Whole months, 1 to 12; the validity date follows from the valuation date. */
  mesesVigencia?: number | null;
  /** Used only while `mesesVigencia` is empty. */
  fechaVigencia?: string | null;
  /** Framing of the principal cover image, `{ x, y }` in 0–100; when sent it replaces the stored one. */
  enfoqueImagenPrincipal?: unknown;
};
