import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { valuationRequiresUnaccreditedNotice } from "@/features/accreditation/accreditation.service";
import { AUTH_PERMISSIONS } from "@/features/auth/model";
import { hasPermission } from "@/features/auth/permissions";
import { isInternalRender } from "@/infrastructure/pdf/internal-render";
import { CalculationMemoryDocument } from "@/features/valuations/components/memory/calculation-memory-document";
import { IssuedCalculationMemoryDocument } from "@/features/valuations/components/memory/issued-calculation-memory-document";
import { CalculationMemoryToolbar } from "@/features/valuations/components/memory/calculation-memory-toolbar";
import { getDocumentHeaderImage } from "@/features/valuations/components/workspace/model/section-content";
import { loadCalculationMemory } from "@/features/valuations/memory/calculation-memory.service";
import { PagePresentationProvider } from "@/features/valuations/components/page-presentation-context";
import { PrintVersionProvider } from "@/features/valuations/components/print-version-context";
import { DEFAULT_PAGE_PRESENTATION, documentPagePresentation } from "@/features/valuations/services/page-presentation";
import { ValuationWorkflowError } from "@/features/valuations/services/valuation-workflow/errors";
import { auditValuation } from "@/features/valuations/services/valuation-audit";
import { cn } from "@/lib/utils";
import { requireSession } from "@/security/guards/require-session";
import { DELIVERABLES_NEED_CONCLUSION } from "@/features/valuations/lifecycle-rules";

export const metadata: Metadata = { title: "Memoria de cálculo" };

/**
 * The calculation memory of a valuation, to read, print or download as PDF.
 * The same permission as the dictamen; a concluded valuation shows its final
 * version, read-only like everything else of it.
 */
export default async function CalculationMemoryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireSession(`/avaluos/${id}/memoria-calculo`);
  if (!hasPermission(user, AUTH_PERMISSIONS.exportValuations)) redirect(`/workspace?id=${id}`);

  const loaded = await loadCalculationMemory(user, id).catch((error: unknown) => {
    if (error instanceof ValuationWorkflowError && error.status === 404) return null;
    throw error;
  });
  if (!loaded) redirect("/avaluos");

  const unaccreditedNotice = await valuationRequiresUnaccreditedNotice(id, user.organizationId);
  const requestHeaders = await headers();
  // The server's PDF renderer opening this page is not a separate export: the PDF route audits it.
  if (!isInternalRender(requestHeaders)) {
    await auditValuation({
      action: "EXPORT",
      user,
      valuationPublicId: id,
      request: new Request(`http://internal/avaluos/${id}/memoria-calculo`, { headers: requestHeaders }),
      metadata: { format: "memoria-calculo" },
    });
  }

  const pages = documentPagePresentation(loaded.sections);
  const MemoryDocument = loaded.issued ? IssuedCalculationMemoryDocument : CalculationMemoryDocument;
  return (
    <div className={cn("min-h-dvh bg-muted/40 print:bg-white", !loaded.issued && "print:min-h-0")}>
      <CalculationMemoryToolbar concluded={loaded.memory.concluded} folio={loaded.memory.folio} valuationId={id} />
      {!loaded.memory.concluded ? <p className="hidden p-8 text-center text-sm print:block" data-preview-print-notice="">{DELIVERABLES_NEED_CONCLUSION}</p> : null}
      {/* Before the conclusion the memory is read on screen; the paper only says why it is empty. */}
      <div className={loaded.memory.concluded ? undefined : "print:hidden"}>
        {/* The memory carries the document's name in its band; its layout is its own, not the dictamen's. */}
        {/* The print rules it was concluded with: the words of the notice of an unaccredited issuer among them. */}
        <PagePresentationProvider presentation={{ ...DEFAULT_PAGE_PRESENTATION, ...(pages.documentTitle ? { documentTitle: pages.documentTitle } : {}) }}>
          <PrintVersionProvider version={loaded.printVersion}>
          <MemoryDocument
            caratula={loaded.caratula}
            comparables={loaded.comparables}
            headerImage={getDocumentHeaderImage(loaded.sections)}
            letterhead={loaded.letterhead}
            memory={loaded.memory}
            palette={pages.palette}
            typography={pages.typography}
            propertyKind={loaded.propertyKind}
            unaccreditedNotice={unaccreditedNotice}
            {...(loaded.issued ? {} : { workingNotes: loaded.workingNotes })}
          />
          </PrintVersionProvider>
        </PagePresentationProvider>
      </div>
    </div>
  );
}
