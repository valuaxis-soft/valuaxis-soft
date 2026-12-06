"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { buttonVariants } from "@/components/ui/button";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { PHONE_ACCOUNT_LINK } from "../phone/phone-link";

/**
 * Concluding any valuation needs the verified phone of whoever concludes
 * (Álvaro, 4 Dec 2026). The conclude dialog asks «Mi cuenta» when it opens,
 * so the appraiser learns it there, with the way to verify, instead of after
 * pressing «Concluir». The server holds the rule either way.
 */
export function usePhoneConclusionBlock(open: boolean) {
  const [blocked, setBlocked] = useState(false);
  useEffect(() => {
    if (!open) return;
    let active = true;
    api.phone
      .get()
      .then((view) => {
        if (active) setBlocked(view.enabled && !view.verified);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [open]);
  return open && blocked;
}

export function PhoneConclusionNotice({ blocked }: { blocked: boolean }) {
  if (!blocked) return null;
  return (
    <div className="grid gap-2 text-sm" role="alert" data-phone-conclusion-block>
      <p className="font-medium text-destructive">
        Para concluir avalúos verifica tu teléfono en «Mi cuenta». Es un requisito para concluir cualquier avalúo; solo toma un minuto.
      </p>
      <Link href={PHONE_ACCOUNT_LINK} className={cn(buttonVariants({ size: "sm", variant: "outline" }), "w-fit")}>
        Verificar mi teléfono
      </Link>
    </div>
  );
}
