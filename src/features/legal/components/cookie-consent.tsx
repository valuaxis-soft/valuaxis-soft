"use client";

import { X } from "lucide-react";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { printedDocumentPage } from "@/security/headers/security-headers";
import { campaignTagsActive, eraseCampaignCookies, loadCampaignTags, trackCampaignConversion, trackCampaignPageView } from "../campaign-tags";
import {
  REGISTRATION_COMPLETED_PARAMETER,
  REGISTRATION_COMPLETED_VALUE,
  addressIsPrivate,
  cookieChoiceAssignment,
  type CampaignTagIds,
  type CookieChoice,
} from "../cookie-consent";
import { legalDocumentHref } from "../legal-documents";

type CookiePreferences = { openPreferences: () => void };

const CookiePreferencesContext = createContext<CookiePreferences | null>(null);

/**
 * The cookie notice of the integral privacy notice, 9.1, around every page
 * but the printed documents. Without tag ids there is nothing to accept: no
 * banner, no «Preferencias de cookies», no tag. With them, the banner asks on
 * the first visit and the tags load only after «Aceptar».
 *
 * `documentAllowsTags` says whether this document's CSP lets Meta and Google
 * in (the proxy leaves them out after a «Rechazar»): accepting on such a page
 * reloads it, and so does rejecting once the tags ran, so they stop at once.
 */
export function CookieConsent({
  ids,
  initialChoice,
  documentAllowsTags,
  nonce,
  children,
}: {
  ids: CampaignTagIds | null;
  initialChoice: CookieChoice | null;
  documentAllowsTags: boolean;
  nonce?: string;
  children: ReactNode;
}) {
  const pathname = usePathname() ?? "/";
  const [choice, setChoice] = useState(initialChoice);
  const [preferencesOpen, setPreferencesOpen] = useState(false);
  const printed = printedDocumentPage(pathname);
  const enabled = ids !== null && !printed;

  // The tags, and a page view per page, only with «Aceptar» and on an address without secrets.
  useEffect(() => {
    if (!enabled || choice !== "aceptadas" || addressIsPrivate(window.location.search)) return;
    loadCampaignTags(ids, { nonce });
    trackCampaignPageView();
  }, [enabled, choice, ids, nonce, pathname]);

  // A sign-up that just completed (the address says so once): its event, then the mark goes.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get(REGISTRATION_COMPLETED_PARAMETER) !== REGISTRATION_COMPLETED_VALUE) return;
    if (enabled) trackCampaignConversion("CompleteRegistration");
    params.delete(REGISTRATION_COMPLETED_PARAMETER);
    const rest = params.toString();
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${rest ? `?${rest}` : ""}${window.location.hash}`);
  }, [enabled, pathname]);

  const decide = useCallback(
    (next: CookieChoice) => {
      document.cookie = cookieChoiceAssignment(next, { secure: window.location.protocol === "https:" });
      setPreferencesOpen(false);
      if (next === "rechazadas") {
        eraseCampaignCookies();
        // Loaded scripts cannot be unloaded: a fresh page without them.
        if (campaignTagsActive()) return window.location.reload();
      } else if (!documentAllowsTags) {
        return window.location.reload();
      }
      setChoice(next);
    },
    [documentAllowsTags],
  );

  const preferences = useMemo<CookiePreferences | null>(() => (ids ? { openPreferences: () => setPreferencesOpen(true) } : null), [ids]);

  return (
    <CookiePreferencesContext.Provider value={preferences}>
      {children}
      {enabled && (choice === null || preferencesOpen) ? (
        <CookieBanner current={preferencesOpen ? choice : null} onDecide={decide} onClose={preferencesOpen && choice ? () => setPreferencesOpen(false) : undefined} />
      ) : null}
    </CookiePreferencesContext.Provider>
  );
}

/**
 * The banner: a title, one sentence that sends to the integral notice, and
 * «Rechazar» and «Aceptar» with the same size and weight (matrix 1.10).
 */
export function CookieBanner({ current, onDecide, onClose }: { current: CookieChoice | null; onDecide: (choice: CookieChoice) => void; onClose?: () => void }) {
  const choiceButton = "h-10 min-w-32 flex-1 px-4 text-sm font-medium sm:flex-none";
  return (
    <section
      role="region"
      aria-labelledby="cookie-banner-title"
      data-cookie-banner=""
      className="fixed inset-x-3 bottom-3 z-50 mx-auto grid max-w-2xl gap-3 rounded-2xl bg-popover p-4 text-popover-foreground shadow-float ring-1 ring-primary/10 print:hidden sm:p-5 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-4 motion-safe:duration-300"
    >
      <div className="flex items-start justify-between gap-3">
        <h2 id="cookie-banner-title" className="text-base font-semibold">
          Cookies y píxeles de medición
        </h2>
        {onClose ? (
          <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Cerrar sin cambiar">
            <X aria-hidden="true" />
          </Button>
        ) : null}
      </div>
      <p className="text-sm text-muted-foreground">
        Usamos el píxel de Meta y las etiquetas de Google para medir el resultado de las campañas publicitarias de Valuaxis Soft, solo si los aceptas.
        Rechazarlos no afecta el uso de la Plataforma. Consulta el{" "}
        <a href={legalDocumentHref("privacidad-integral")} className="font-medium text-brand underline underline-offset-2">
          Aviso de privacidad integral
        </a>
        , sección 9.1.
        {current ? <span className="mt-1 block text-foreground">Tu elección actual: {current === "aceptadas" ? "los aceptaste" : "los rechazaste"}.</span> : null}
      </p>
      <div className="flex flex-wrap justify-end gap-2">
        <Button className={choiceButton} onClick={() => onDecide("rechazadas")} data-cookie-choice="rechazadas">
          Rechazar
        </Button>
        <Button className={choiceButton} onClick={() => onDecide("aceptadas")} data-cookie-choice="aceptadas">
          Aceptar
        </Button>
      </div>
    </section>
  );
}

/**
 * «Preferencias de cookies» of the footers and of «Mi cuenta» → «Privacidad»:
 * opens the banner again. Nothing when no tag is configured.
 */
export function CookiePreferencesButton({ className }: { className?: string }) {
  const preferences = useContext(CookiePreferencesContext);
  if (!preferences) return null;
  return (
    <button type="button" onClick={preferences.openPreferences} className={cn("w-fit cursor-pointer text-left", className)} data-cookie-preferences="">
      Preferencias de cookies
    </button>
  );
}

