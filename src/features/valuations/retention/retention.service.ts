import { sendLoggedAccountNotice } from "@/features/account/standing/account-notice-log";
import {
  retentionExpiry,
  retentionSuppressionDate,
  retentionSuppressionDue,
  retentionWarningDue,
} from "@/features/account/standing/account-standing-rules";
import { recordAuditEvent } from "@/features/auth/repositories/audit.repository";
import { prisma } from "@/infrastructure/database/prisma-client";
import { storageProvider } from "@/infrastructure/storage/storage-provider";
import { buildPublicAppUrl } from "@/lib/public-url";
import { SuppressionBlockedError, suppressValuationContent } from "./valuation-suppression";

/**
 * The retention of concluded valuations (matrix 1.12; Terms 14.5; privacy
 * notice 8.3, point 3), run once a day by `pnpm valuations:retention`
 * (docs/OPERACION.md §21). A concluded valuation is kept during its validity,
 * at most twelve months from its conclusion. Thirty calendar days before, its
 * appraiser gets an email to download or back up the report, the memoria with
 * the comparables' cards and the images. Once expired, and never less than
 * thirty days after that email, its content is suppressed with its images,
 * captures, files and the data of third parties and advertisers
 * (valuation-suppression.ts); its row stays as the account's history (folio,
 * conclusion date, type of property), so no folio is ever reused.
 *
 * Safe by construction:
 * - off unless VALUATION_RETENTION_ENABLED=true; even then nothing is sent or
 *   deleted without `apply` (the default is a dry run that only counts);
 * - only concluded valuations (locked, with a conclusion date) are looked at;
 * - never suppressed without a warning that was sent (devpware_avisos_correo,
 *   BEnviado) at least thirty days before;
 * - idempotent: a warning is sent once per valuation, a suppressed valuation
 *   is not looked at again, and a run that stops halfway is resumed the next
 *   day;
 * - in batches: at most `batchSize` actions (emails plus suppressions) a run;
 * - every warning is in the email log and every suppression in the audit.
 *
 * The result has counts only, never folios or names.
 */

export const isValuationRetentionEnabled = (environment: Record<string, string | undefined> = process.env) =>
  environment.VALUATION_RETENTION_ENABLED?.trim().toLowerCase() === "true";

export const RETENTION_WARNING_KIND = "GUARDA_POR_VENCER";
/** Emails plus suppressions in one run: what is left goes the next day. */
export const RETENTION_BATCH_SIZE = 50;

export type RetentionRunResult = {
  /** Concluded valuations still kept, looked at. */
  reviewed: number;
  /** Warning emails that are (or would be) sent. */
  warnings: number;
  /** Valuations whose content is (or would be) suppressed. */
  suppressed: number;
  /** Suppressions that could not be done (left as they were). */
  blocked: number;
  failedEmails: number;
  /** Storage objects deleted, and those that could not be. */
  filesDeleted: number;
  fileErrors: number;
  /** Due actions left for the next run because the batch was full. */
  deferred: number;
  applied: boolean;
};

type ObjectDeleter = { deleteObject(key: string): Promise<void> };

export async function runRetention(options: {
  apply: boolean;
  now?: Date;
  valuationIds?: readonly number[];
  storage?: ObjectDeleter;
  batchSize?: number;
}): Promise<RetentionRunResult> {
  const now = options.now ?? new Date();
  const apply = options.apply && isValuationRetentionEnabled();
  const storage = options.storage ?? storageProvider;
  const batchSize = Math.max(1, options.batchSize ?? RETENTION_BATCH_SIZE);
  const valuations = await prisma.avaluo.findMany({
    where: {
      BBloqueado: true,
      DFechaConclusion: { not: null },
      DFechaSupresion: null,
      ...(options.valuationIds ? { IdAvaluo: { in: [...options.valuationIds] } } : {}),
    },
    orderBy: { DFechaConclusion: "asc" },
    select: {
      IdAvaluo: true,
      IdOrganizacion: true,
      UIdentificadorPublico: true,
      SFolio: true,
      DFechaConclusion: true,
      versionFinal: { select: { caratula: { select: { DFechaVigencia: true } } } },
      usuarioCreador: { select: { IdUsuario: true, SNombre: true, SApellidoPaterno: true, SCorreo: true } },
      usuarioResponsable: { select: { IdUsuario: true, SNombre: true, SApellidoPaterno: true, SCorreo: true } },
    },
  });
  // The first warning that went out for each valuation: the thirty days count from it.
  const warnings = valuations.length
    ? await prisma.avisoCorreo.findMany({
        where: { STipo: RETENTION_WARNING_KIND, BEnviado: true, SIdentificadorEntidad: { in: valuations.map((row) => row.UIdentificadorPublico) } },
        select: { SIdentificadorEntidad: true, DFechaEnvio: true },
        orderBy: { DFechaEnvio: "asc" },
      })
    : [];
  const warnedAt = new Map<string, Date>();
  for (const warning of warnings) if (warning.SIdentificadorEntidad && !warnedAt.has(warning.SIdentificadorEntidad)) warnedAt.set(warning.SIdentificadorEntidad, warning.DFechaEnvio);

  const result: RetentionRunResult = {
    reviewed: 0, warnings: 0, suppressed: 0, blocked: 0, failedEmails: 0, filesDeleted: 0, fileErrors: 0, deferred: 0, applied: apply,
  };
  let actions = 0;
  for (const valuation of valuations) {
    result.reviewed += 1;
    const concludedAt = valuation.DFechaConclusion as Date;
    const expiry = retentionExpiry({ concludedAt, validUntil: valuation.versionFinal?.caratula?.DFechaVigencia ?? null });
    const warned = warnedAt.get(valuation.UIdentificadorPublico) ?? null;

    if (retentionSuppressionDue(expiry, warned, now)) {
      if (actions >= batchSize) {
        result.deferred += 1;
        continue;
      }
      actions += 1;
      result.suppressed += 1;
      if (!apply) continue;
      try {
        const outcome = await suppressValuationContent(valuation.IdAvaluo, now);
        for (const key of outcome.storageKeys) {
          try {
            await storage.deleteObject(key);
            result.filesDeleted += 1;
          } catch {
            result.fileErrors += 1;
          }
        }
        await recordAuditEvent({
          typeKey: "ELIMINACION_LOGICA",
          organizationId: valuation.IdOrganizacion,
          entity: "Avaluo",
          entityId: valuation.UIdentificadorPublico,
          action: "VALUATION_RETENTION_SUPPRESSED",
          result: "OK",
          metadata: {
            avisado: warned?.toISOString() ?? null,
            vencimiento: expiry.toISOString(),
            versiones: outcome.versions,
            comparables: outcome.comparables,
            propiedades: outcome.properties,
            archivos: outcome.files,
          },
        });
      } catch (error) {
        result.suppressed -= 1;
        result.blocked += 1;
        console.error(
          "[RETENTION] A valuation could not be suppressed",
          error instanceof SuppressionBlockedError ? error.reason : error instanceof Error ? error.name : "unknown",
        );
      }
      continue;
    }

    if (warned || !retentionWarningDue(expiry, now)) continue;
    if (actions >= batchSize) {
      result.deferred += 1;
      continue;
    }
    actions += 1;
    result.warnings += 1;
    if (!apply) continue;
    const person = valuation.usuarioResponsable ?? valuation.usuarioCreador;
    const { sent } = await sendLoggedAccountNotice({
      userId: person.IdUsuario,
      to: person.SCorreo,
      notice: {
        kind: "GUARDA_POR_VENCER",
        recipientName: `${person.SNombre} ${person.SApellidoPaterno ?? ""}`.trim(),
        email: person.SCorreo,
        folio: valuation.SFolio,
        concludedAt,
        // The day it is actually suppressed: its expiry, or thirty days from this email if that is later.
        expiresAt: retentionSuppressionDate(expiry, now),
        valuationUrl: valuationLink(valuation.UIdentificadorPublico),
      },
      entity: { name: "Avaluo", id: valuation.UIdentificadorPublico },
      at: now,
    });
    if (!sent) result.failedEmails += 1;
  }
  return result;
}

function valuationLink(publicId: string) {
  try {
    return buildPublicAppUrl(`/workspace?id=${publicId}`).toString();
  } catch {
    return `/workspace?id=${publicId}`;
  }
}
