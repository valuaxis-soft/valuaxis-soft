/**
 * The firm's data a concluded valuation was issued with. The header of a
 * draft follows «Datos del despacho» as they are today (video 10.1); a
 * concluded one never changes (lifecycle-rules.ts), so concluding stamps the
 * firm's name, RFC, address, phone and email in the version's
 * `JConfiguracionCalculo`, next to its print rules (print-version.ts), and
 * its dictamen, memory and preview read them from there. One concluded
 * before the stamp existed has none and reads the firm's, as it always did.
 * The logo stays the firm's file.
 *
 * Pure: no React, no side effects.
 */
import type { Letterhead } from "../model";

const ISSUED_LETTERHEAD_KEY = "membreteEmitido";

export type IssuedLetterhead = Omit<Letterhead, "logoUrl">;

const record = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

const textOrNull = (value: unknown) => (typeof value === "string" ? value : null);

/** The version's configuration with the firm's data of today stamped, the rest kept. */
export function withIssuedLetterhead(config: unknown, letterhead: IssuedLetterhead): Record<string, unknown> {
  const { name, legalName, rfc, address, phone, email } = letterhead;
  return { ...record(config), [ISSUED_LETTERHEAD_KEY]: { name, legalName, rfc, address, phone, email } };
}

/** The firm's data a concluded version was issued with; none for a draft or one concluded before the stamp. */
export function issuedLetterheadOf(config: unknown, concluded: boolean): IssuedLetterhead | undefined {
  if (!concluded) return undefined;
  const stamped = record(config)[ISSUED_LETTERHEAD_KEY];
  if (typeof stamped !== "object" || stamped === null || Array.isArray(stamped)) return undefined;
  const row = stamped as Record<string, unknown>;
  return {
    name: typeof row.name === "string" ? row.name : "",
    legalName: textOrNull(row.legalName),
    rfc: textOrNull(row.rfc),
    address: textOrNull(row.address),
    phone: textOrNull(row.phone),
    email: textOrNull(row.email),
  };
}

/** The letterhead the valuation's documents print: the one it was issued with, else the firm's of today. */
export function letterheadOfValuation(letterhead: Letterhead, valuation: { issuedLetterhead?: IssuedLetterhead } | null | undefined): Letterhead {
  return valuation?.issuedLetterhead ? { ...valuation.issuedLetterhead, logoUrl: letterhead.logoUrl } : letterhead;
}
