"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect } from "react";

import { rememberPage } from "@/features/dashboard/last-page";
import { forgetEditorPlace } from "@/features/valuations/components/workspace/model/editor-place-memory";

function Remember() {
  const pathname = usePathname();
  const query = useSearchParams()?.toString() ?? "";
  useEffect(() => {
    if (!pathname) return;
    rememberPage(query ? `${pathname}?${query}` : pathname);
    // Out of the valuation: opening it again starts at its first section, as always.
    forgetEditorPlace();
  }, [pathname, query]);
  return null;
}

/** Keeps the page of the top bar, with its filters, for the editor's back arrow (last-page.ts). */
export function PageMemory() {
  return <Suspense fallback={null}><Remember /></Suspense>;
}
