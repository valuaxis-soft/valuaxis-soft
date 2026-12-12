import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { googleMapsBrowserKey } from "@/features/maps/server/google-maps-keys";
import { NONCE_HEADER } from "@/security/headers/security-headers";
import { valuationIssuerNotice } from "@/features/accreditation/accreditation.service";
import { CreateValuationForm, type PayReturn } from "@/features/valuations/components/create-valuation-form";
import { EditLockGate } from "@/features/edit-lock/components/edit-lock-gate";
import { canReleaseEditLock, currentEditLock } from "@/features/edit-lock/edit-lock.service";
import { ValuationWorkspace } from "@/features/valuations/components/workspace/valuation-workspace";
import { AUTH_PERMISSIONS } from "@/features/auth/model";
import { hasPermission } from "@/features/auth/permissions";
import { requireSession } from "@/security/guards/require-session";
import { getValuationByPublicId } from "@/features/valuations/repositories/valuation.repository";
import { getValuationDisplay } from "@/features/firm/valuation-display.service";
import { valuationIdentity } from "@/features/firm/valuation-identity";
import { getCustomUnits, getFirmLists, getLetterhead } from "@/features/firm/firm.service";
import { letterheadOfValuation } from "@/features/valuations/services/issued-letterhead";
import { isAiEnabled } from "@/features/ai/ai-gateway-provider";
import { getValuationCreationCatalogs } from "@/features/valuations/services/valuation-catalogs.service";
import { getUserPreferences } from "@/features/account/user-preferences.service";
import { phoneRequirementBlock } from "@/features/account/phone/phone-verification.service";
import { layoutRefreshPolicy } from "@/features/valuations/services/layout-refresh";
import { env } from "@/lib/env";

const payReturnOf = (value: string | undefined): PayReturn | null => (value === "exito" || value === "pendiente" || value === "cancelado" ? value : null);

export default async function WorkspacePage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string; action?: string; plantilla?: string; pago?: string }>;
}) {
  const params = await searchParams;
  const user = await requireSession("/workspace");
  const valuationId = params.id || null;
  const action = params.action || null;

  if (action === "new") {
    if (!hasPermission(user, AUTH_PERMISSIONS.createValuations)) redirect("/dashboard");
    const [catalogs, phoneBlock] = await Promise.all([getValuationCreationCatalogs(user.organizationId), phoneRequirementBlock(user.id)]);
    return <CreateValuationForm catalogs={catalogs} identityParts={(await getValuationDisplay(user.organizationId)).parts} preselectedTemplate={params.plantilla ?? null} payReturn={payReturnOf(params.pago)} phoneRequired={phoneBlock?.message ?? null} currentUserId={user.id} />;
  }

  if (!valuationId || !hasPermission(user, AUTH_PERMISSIONS.viewValuations)) redirect("/dashboard");

  // Before the document: whoever leaves in between is seen inside, never the other way around.
  const holder = await currentEditLock({ object: "AVALUO", id: valuationId }, user);
  const [initialValuation, letterhead, customUnits, firmLists, preferences, display] = await Promise.all([
    getValuationByPublicId(valuationId, user.organizationId),
    getLetterhead(user.organizationId),
    getCustomUnits(user.organizationId),
    getFirmLists(user.organizationId),
    getUserPreferences(user.id),
    getValuationDisplay(user.organizationId),
  ]);
  if (!initialValuation) redirect("/dashboard");
  const issuerNotice = await valuationIssuerNotice(valuationId, user.organizationId);
  // Runtime variable: the Docker build has no production.env, the container loads it. The croquis panel loads Google Maps with it.
  const googleMapsKey = googleMapsBrowserKey();
  const nonce = (await headers()).get(NONCE_HEADER) ?? undefined;

  // No <style nonce> here: after a navigation inside the app this request's nonce is not the document's.
  // The maps loader gives Google the document's (google-maps-loader.ts, V7.3-08).
  const canPreview = hasPermission(user, AUTH_PERMISSIONS.exportValuations);
  return (
    <EditLockGate
      key={valuationId}
      object="AVALUO"
      id={valuationId}
      // Concluded, or without permission to edit: read-only, it takes no lock.
      enabled={!initialValuation.locked && hasPermission(user, AUTH_PERMISSIONS.editValuations)}
      initialHolder={holder}
      title={valuationIdentity(initialValuation, display.parts).name}
      previewHref={canPreview ? `/avaluos/${valuationId}/dictamen` : null}
      backHref="/avaluos"
      backLabel="Volver a Avalúos"
      canRelease={canReleaseEditLock(user)}
    >
      <ValuationWorkspace
        currentUser={user}
        letterhead={letterheadOfValuation(letterhead, initialValuation)}
        customUnits={customUnits}
        firmLists={firmLists}
        display={display}
        autosaveSeconds={preferences.autosaveSeconds}
        layoutRefresh={layoutRefreshPolicy(env.VALUATION_LAYOUT_REFRESH)}
        valuationId={valuationId}
        initialValuation={initialValuation}
        aiEnabled={isAiEnabled()}
        googleMaps={{ apiKey: googleMapsKey, nonce }}
        unaccreditedNotice={issuerNotice.show ? { issuerIsCurrentUser: issuerNotice.issuerUserId === user.id } : null}
      />
    </EditLockGate>
  );
}
