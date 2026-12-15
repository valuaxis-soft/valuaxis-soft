import Link from "next/link";

import { SUPPORT_HOURS, SUPPORT_HREF, type SupportContact } from "@/features/support/support-contact";
import { TUTORIALS_HREF } from "@/features/tutorials/tutorial-catalog";
import { cn } from "@/lib/utils";
import { LEGAL_FOOTER_LINKS } from "../legal-links";
import { CookiePreferencesButton } from "./cookie-consent";

/**
 * The footer of every private screen (matrix, permanent links; Terms 9.2 and
 * 16.1): the legal documents one click away and the support channels with
 * the hours of personal attention, «Tutoriales», and «Preferencias de cookies» when campaign
 * tags are configured (integral privacy notice 9.1). `page` closes a page that scrolls; `strip`
 * is one quiet line at the bottom of the editors, whose shell is exactly one
 * viewport tall.
 */
export function PrivateFooter({ contact, variant = "page" }: { contact: SupportContact; variant?: "page" | "strip" }) {
  const strip = variant === "strip";
  return (
    <footer
      data-private-footer={variant}
      className={cn(
        "border-t border-border text-muted-foreground print:hidden",
        strip ? "shrink-0 bg-card px-3 py-1 text-[11px] leading-5" : "bg-background px-4 pt-4 pb-16 text-xs lg:px-6",
      )}
    >
      <div className={cn("mx-auto flex w-full flex-wrap items-center gap-x-4 gap-y-1", strip ? "justify-end" : "max-w-7xl justify-center")}>
        <p className="flex flex-wrap items-center gap-x-2" data-support-footer="">
          <Link href={SUPPORT_HREF} className="font-medium hover:text-foreground">
            Soporte
          </Link>
          {/* From an editor, in another tab: the appraiser keeps the valuation open. */}
          <Link href={TUTORIALS_HREF} className="font-medium hover:text-foreground" data-tutorials-link="" {...(strip ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
            Tutoriales
          </Link>
          <a href={`mailto:${contact.email}`} className="hover:text-foreground">
            {contact.email}
          </a>
          {contact.whatsapp ? (
            <a href={contact.whatsapp.href} target="_blank" rel="noopener noreferrer" className="hover:text-foreground">
              WhatsApp {contact.whatsapp.number}
            </a>
          ) : null}
          <span>{SUPPORT_HOURS}</span>
        </p>
        <nav aria-label="Legal" data-legal-footer="" className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {LEGAL_FOOTER_LINKS.map((link) => (
            <Link key={link.href} href={link.href} className="hover:text-foreground hover:underline">
              {link.label}
            </Link>
          ))}
          <CookiePreferencesButton className="hover:text-foreground hover:underline" />
        </nav>
      </div>
    </footer>
  );
}
