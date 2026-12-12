"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

/**
 * Screens that draw the footer themselves: the editors, whose shell is one
 * viewport tall and carries it as a strip, and the blog preview, which shows
 * the public site's own footer.
 */
const OWN_FOOTER = [/^\/workspace(\/|$)/, /^\/organizacion\/plantillas\/[^/]+\/editar\/?$/, /^\/publicaciones\/[^/]+\/vista-previa\/?$/];

export const drawsOwnFooter = (pathname: string) => OWN_FOOTER.some((pattern) => pattern.test(pathname));

/** The private layout's footer, except on the screens that draw their own. */
export function PrivateFooterGate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return drawsOwnFooter(pathname ?? "") ? null : children;
}
