"use client";

import Link from "next/link";
import { BadgeCheck, Bell, Bug, ChevronDown, CirclePlay, Keyboard, LifeBuoy, LogOut, Newspaper, RotateCw, Timer, UsersRound } from "lucide-react";
import { useRef } from "react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { forgetLocalDrafts } from "@/features/valuations/components/workspace/model/local-draft";
import { logoutAction } from "@/features/auth/actions/logout.action";
import { openCommandPalette } from "@/features/dashboard/components/command-palette";
import { BLOG_ADMIN_HREF } from "@/features/blog/blog-categories";
import { OPERATOR_USER_DIRECTORY_HREF } from "@/features/operator/operator-access";
import { OPERATOR_FAILURE_REPORTS_HREF, SUPPORT_HREF } from "@/features/support/support-contact";
import { TUTORIALS_HREF } from "@/features/tutorials/tutorial-catalog";
import { cn } from "@/lib/utils";

const ROLE_LABEL: Record<string, string> = {
  ADMINISTRADOR: "Administrador",
  VALUADOR: "Valuador",
  REVISOR: "Revisor",
  CONSULTA: "Consulta",
  USUARIO: "Usuario",
};

export const roleLabel = (role: string) => ROLE_LABEL[role] ?? role;

/** The initials on the account button, in the primary tint. */
export function Avatar({ initials, className }: { initials: string; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn("flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/12 text-xs font-semibold text-primary ring-1 ring-primary/20", className)}
    >
      {initials}
    </span>
  );
}

/**
 * The account menu: who is signed in, "Mi cuenta", the editor's autosave, the notifications to receive, "Ayuda y soporte", "Tutoriales", the shortcuts, "Recargar página", the theme and "Cerrar sesión".
 * The platform operator (OPERATOR_EMAILS) also gets "Usuarios de la plataforma" and "Reportes de fallas"; who publishes the blog (BLOG_PUBLISHER_EMAILS), "Blog del sitio". The pages check it again on the server.
 */
export function UserMenu({
  name,
  email,
  organizationName,
  role,
  initials,
  operator = false,
  publisher = false,
}: {
  name: string;
  email: string;
  organizationName: string;
  role: string;
  initials: string;
  operator?: boolean;
  /** Who writes the public blog (BLOG_PUBLISHER_EMAILS): «Blog del sitio», and nothing else of the operator. */
  publisher?: boolean;
}) {
  const logoutForm = useRef<HTMLFormElement>(null);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={`Cuenta de ${name}`}
          className="flex h-11 items-center gap-2 rounded-full py-1 pr-2 pl-1 text-sm font-medium transition-colors duration-150 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 aria-expanded:bg-muted lg:h-10"
        >
          <Avatar initials={initials} />
          <span className="hidden max-w-36 truncate 2xl:inline">{name}</span>
          <ChevronDown className="size-3.5 text-muted-foreground" aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64 rounded-xl p-1.5">
          <div className="flex items-center gap-3 px-2 py-2">
            <Avatar initials={initials} className="size-10 text-sm" />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{name}</p>
              <p className="truncate text-xs text-muted-foreground">{email}</p>
              <p className="mt-0.5 truncate text-xs text-muted-foreground">
                {roleLabel(role)} · {organizationName}
              </p>
            </div>
          </div>
          <DropdownMenuSeparator />
          <DropdownMenuItem className="min-h-9 gap-2 px-2" render={<Link href="/cuenta" />}>
            <BadgeCheck />
            Mi cuenta y acreditación
          </DropdownMenuItem>
          <DropdownMenuItem className="min-h-9 gap-2 px-2" render={<Link href="/cuenta#autoguardado" />}>
            <Timer />
            Autoguardado del editor
          </DropdownMenuItem>
          <DropdownMenuItem className="min-h-9 gap-2 px-2" render={<Link href="/cuenta#notificaciones" />}>
            <Bell />
            Qué notificaciones recibo
          </DropdownMenuItem>
          {operator ? (
            <DropdownMenuItem className="min-h-9 gap-2 px-2" render={<Link href={OPERATOR_USER_DIRECTORY_HREF} />}>
              <UsersRound />
              Usuarios de la plataforma
            </DropdownMenuItem>
          ) : null}
          {operator ? (
            <DropdownMenuItem className="min-h-9 gap-2 px-2" render={<Link href={OPERATOR_FAILURE_REPORTS_HREF} />}>
              <Bug />
              Reportes de fallas
            </DropdownMenuItem>
          ) : null}
          {publisher ? (
            <DropdownMenuItem className="min-h-9 gap-2 px-2" render={<Link href={BLOG_ADMIN_HREF} />}>
              <Newspaper />
              Blog del sitio
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem className="min-h-9 gap-2 px-2" render={<Link href={SUPPORT_HREF} />}>
            <LifeBuoy />
            Ayuda y soporte
          </DropdownMenuItem>
          <DropdownMenuItem className="min-h-9 gap-2 px-2" render={<Link href={TUTORIALS_HREF} />}>
            <CirclePlay />
            Tutoriales
          </DropdownMenuItem>
          <DropdownMenuItem className="min-h-9 gap-2 px-2" onClick={() => openCommandPalette("shortcuts")}>
            <Keyboard />
            Atajos de teclado
            <DropdownMenuShortcut>?</DropdownMenuShortcut>
          </DropdownMenuItem>
          {/* The installed app (PWA) has no reload button of its own. */}
          <DropdownMenuItem className="min-h-9 gap-2 px-2" onClick={() => window.location.reload()}>
            <RotateCw />
            Recargar página
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" className="min-h-9 gap-2 px-2" onClick={() => logoutForm.current?.requestSubmit()}>
            <LogOut />
            Cerrar sesión
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <form ref={logoutForm} action={logoutAction} onSubmit={forgetLocalDrafts} hidden />
    </>
  );
}
