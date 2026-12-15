"use client";

import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import Link from "next/link";
import { Bug, CirclePlay, LifeBuoy, LogOut, Menu, Newspaper, Plus, UsersRound, X } from "lucide-react";
import { useState } from "react";

import { ValuaxisLogo } from "@/components/brand/valuaxis-logo";
import { POPUP_OVERLAY_CLASS } from "@/components/ui/dialog";
import { forgetLocalDrafts } from "@/features/valuations/components/workspace/model/local-draft";
import { logoutAction } from "@/features/auth/actions/logout.action";
import { NAV_ICONS } from "@/features/dashboard/components/nav-icons";
import { Avatar, roleLabel } from "@/features/dashboard/components/user-menu";
import { BLOG_ADMIN_HREF } from "@/features/blog/blog-categories";
import { OPERATOR_USER_DIRECTORY_HREF } from "@/features/operator/operator-access";
import { OPERATOR_FAILURE_REPORTS_HREF, SUPPORT_HREF } from "@/features/support/support-contact";
import { TUTORIALS_HREF } from "@/features/tutorials/tutorial-catalog";
import { NEW_VALUATION_HREF, type AppNavigation, type NavItem, type NavKey } from "@/features/dashboard/navigation";
import { cn } from "@/lib/utils";

/**
 * The menu of phones and tablets (below lg): a panel from the left with every
 * destination, "Nuevo avalúo", the theme and "Cerrar sesión".
 */
export function MobileNav({
  navigation,
  active,
  name,
  email,
  role,
  initials,
  operator = false,
  publisher = false,
}: {
  navigation: AppNavigation;
  active?: NavKey;
  name: string;
  email: string;
  role: string;
  initials: string;
  /** The platform operator: "Usuarios de la plataforma" under "Tu cuenta". */
  operator?: boolean;
  /** Who writes the public blog (BLOG_PUBLISHER_EMAILS): «Blog del sitio», and nothing else of the operator. */
  publisher?: boolean;
}) {
  const [open, setOpen] = useState(false);

  const link = (item: NavItem) => {
    const Icon = NAV_ICONS[item.key];
    const current = active === item.key;
    return (
      <Link
        key={item.key}
        href={item.href}
        onClick={() => setOpen(false)}
        aria-current={current ? "page" : undefined}
        className={cn(
          "flex min-h-12 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors duration-150 outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
          current ? "bg-accent text-brand" : "text-foreground hover:bg-accent hover:text-accent-foreground",
        )}
      >
        <Icon className="size-5 shrink-0" aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <span className="block">{item.label}</span>
          <span className={cn("block truncate text-xs font-normal", current ? "text-primary/80" : "text-muted-foreground")}>{item.description}</span>
        </span>
      </Link>
    );
  };

  return (
    <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
      <DialogPrimitive.Trigger
        aria-label="Abrir menú"
        className="inline-flex size-11 items-center justify-center rounded-lg text-foreground transition-colors duration-150 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 lg:hidden"
      >
        <Menu className="size-5" aria-hidden="true" />
      </DialogPrimitive.Trigger>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop className={cn("fixed inset-0 z-50 transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0 motion-reduce:transition-none", POPUP_OVERLAY_CLASS)} />
        <DialogPrimitive.Popup className="fixed inset-y-0 left-0 z-50 flex w-[min(20rem,calc(100vw-3rem))] flex-col bg-background brand-rule shadow-float outline-none transition-transform duration-200 ease-out data-ending-style:-translate-x-full data-starting-style:-translate-x-full motion-reduce:transition-none">
          <div className="flex h-16 items-center justify-between border-b border-border px-4">
            <DialogPrimitive.Title render={<div />}>
              <ValuaxisLogo />
            </DialogPrimitive.Title>
            <DialogPrimitive.Close
              aria-label="Cerrar menú"
              className="inline-flex size-11 items-center justify-center rounded-lg outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <X className="size-5" aria-hidden="true" />
            </DialogPrimitive.Close>
          </div>

          <nav aria-label="Menú" className="flex-1 overflow-y-auto px-3 py-4">
            {navigation.canCreateValuation ? (
              <Link
                href={NEW_VALUATION_HREF}
                onClick={() => setOpen(false)}
                className="mb-4 flex h-12 items-center justify-center gap-2 rounded-lg bg-brand text-sm font-medium text-brand-foreground transition-colors duration-150 outline-none hover:bg-brand/90 focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <Plus className="size-4" aria-hidden="true" />
                Nuevo avalúo
              </Link>
            ) : null}
            <div className="grid gap-1">{navigation.primary.map(link)}</div>
            {navigation.organization.length ? (
              <>
                <p className="mt-5 mb-1 px-3 text-xs font-medium tracking-wide text-muted-foreground uppercase">Despacho</p>
                <div className="grid gap-1">{navigation.organization.map(link)}</div>
              </>
            ) : null}
            <p className="mt-5 mb-1 px-3 text-xs font-medium tracking-wide text-muted-foreground uppercase">Tu cuenta</p>
            <div className="grid gap-1">
              {link(navigation.account)}
              <Link
                href={SUPPORT_HREF}
                onClick={() => setOpen(false)}
                className="flex min-h-12 items-center gap-3 rounded-lg px-3 text-sm font-medium text-foreground transition-colors duration-150 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <LifeBuoy className="size-5 shrink-0" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="block">Ayuda y soporte</span>
                  <span className="block truncate text-xs font-normal text-muted-foreground">Correo, WhatsApp y reportar una falla</span>
                </span>
              </Link>
              <Link
                href={TUTORIALS_HREF}
                onClick={() => setOpen(false)}
                className="flex min-h-12 items-center gap-3 rounded-lg px-3 text-sm font-medium text-foreground transition-colors duration-150 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <CirclePlay className="size-5 shrink-0" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="block">Tutoriales</span>
                  <span className="block truncate text-xs font-normal text-muted-foreground">Videos paso a paso, por tema</span>
                </span>
              </Link>
              {operator ? (
                <Link
                  href={OPERATOR_FAILURE_REPORTS_HREF}
                  onClick={() => setOpen(false)}
                  className="flex min-h-12 items-center gap-3 rounded-lg px-3 text-sm font-medium text-foreground transition-colors duration-150 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <Bug className="size-5 shrink-0" aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <span className="block">Reportes de fallas</span>
                    <span className="block truncate text-xs font-normal text-muted-foreground">Lo que reportan los usuarios y su respuesta</span>
                  </span>
                </Link>
              ) : null}
              {publisher ? (
                <Link
                  href={BLOG_ADMIN_HREF}
                  onClick={() => setOpen(false)}
                  className="flex min-h-12 items-center gap-3 rounded-lg px-3 text-sm font-medium text-foreground transition-colors duration-150 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <Newspaper className="size-5 shrink-0" aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <span className="block">Blog del sitio</span>
                    <span className="block truncate text-xs font-normal text-muted-foreground">Noticias y congresos del sitio público</span>
                  </span>
                </Link>
              ) : null}
              {operator ? (
                <Link
                  href={OPERATOR_USER_DIRECTORY_HREF}
                  onClick={() => setOpen(false)}
                  className="flex min-h-12 items-center gap-3 rounded-lg px-3 text-sm font-medium text-foreground transition-colors duration-150 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <UsersRound className="size-5 shrink-0" aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <span className="block">Usuarios de la plataforma</span>
                    <span className="block truncate text-xs font-normal text-muted-foreground">Registro de personas, sin sus avalúos</span>
                  </span>
                </Link>
              ) : null}
            </div>
          </nav>

          <div className="flex items-center gap-3 border-t border-border p-4">
            <Avatar initials={initials} className="size-10 text-sm" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{name}</p>
              <p className="truncate text-xs text-muted-foreground">
                {roleLabel(role)} · {email}
              </p>
            </div>
            <form action={logoutAction} onSubmit={forgetLocalDrafts}>
              <button
                type="submit"
                aria-label="Cerrar sesión"
                title="Cerrar sesión"
                className="inline-flex size-11 items-center justify-center rounded-lg text-destructive outline-none hover:bg-destructive/10 focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <LogOut className="size-5" aria-hidden="true" />
              </button>
            </form>
          </div>
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
