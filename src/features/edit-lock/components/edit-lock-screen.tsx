"use client";

import { Eye, Loader2, Lock, LockOpen, PauseCircle, RotateCw, ArrowLeft } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { deniedTitle, lockMoment, type EditLockHolder, type EditLockObject } from "../edit-lock";

export type EditLockStop = { error?: string } & (
  /** `paused`: this page was inside and lost its place; otherwise it never was. */
  | { kind: "taken"; holder: EditLockHolder; paused: boolean }
  | { kind: "released"; by: string }
  /** Somebody was inside while this page was away: what it shows may be old. */
  | { kind: "changed" }
  | { kind: "closed" }
  | { kind: "unreachable"; message: string }
);

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((word) => word[0]?.toUpperCase()).join("") || "?";

/** Who is inside and what can be done, in place of the editor. */
export function EditLockScreen({
  object, stop, title, previewHref, backHref, backLabel, canRelease, pending, kept, onRetry, onContinueHere, onRelease, onReload,
}: {
  object: EditLockObject;
  stop: EditLockStop;
  title: string;
  previewHref: string | null;
  backHref: string;
  backLabel: string;
  canRelease: boolean;
  pending: boolean;
  /** The editor is still on the page, under this screen, with what was written. */
  kept: boolean;
  onRetry: () => void;
  onContinueHere: () => void;
  onRelease: () => void;
  onReload: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    headingRef.current?.focus();
  }, [stop.kind]);

  const noun = object === "AVALUO" ? "avalúo" : "plantilla";
  const thisNoun = object === "AVALUO" ? "este avalúo" : "esta plantilla";
  const holder = stop.kind === "taken" ? stop.holder : null;
  const other = holder !== null && !holder.sameUser;
  const heading = stop.kind === "taken"
    ? stop.paused && stop.holder.sameUser ? `En pausa: continuaste ${thisNoun} en otra pestaña o equipo` : deniedTitle(object, stop.holder)
    : stop.kind === "released" ? `En pausa: ${stop.by || "un administrador"} liberó ${thisNoun}`
      : stop.kind === "changed" ? `Alguien más entró a ${thisNoun} mientras tu página estaba inactiva`
        : stop.kind === "closed" ? (object === "AVALUO" ? "Este avalúo ya no se puede editar" : "Esta plantilla ya no está disponible")
          : "No pudimos comprobar si alguien está dentro";
  const detail = stop.kind === "taken"
    ? other ? "Solo una persona edita a la vez, para que nadie mueva los datos de otro. Podrás entrar en cuanto salga."
      : stop.paused ? "Solo se edita en un lugar a la vez. Aquí quedó en pausa." : "Solo se edita en un lugar a la vez. Si continúas aquí, la otra página queda en pausa con lo que tenga escrito."
    : stop.kind === "released" ? "Tu página quedó en pausa. Puedes volver a entrar si nadie más está dentro."
      : stop.kind === "changed" ? "Carga lo más reciente para seguir. Si tenías cambios sin guardar, te los ofrecemos al abrir."
        : stop.kind === "closed" ? (object === "AVALUO" ? "Se concluyó o se mandó a la papelera. Ábrelo de nuevo para verlo como quedó." : "Se eliminó o ya no es de tu despacho.")
          : stop.message;

  const screen = (
    <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-background p-4" role="alertdialog" aria-labelledby="edit-lock-title" aria-describedby="edit-lock-detail" data-edit-lock-screen={stop.kind} data-edit-lock-same-user={holder ? String(holder.sameUser) : undefined}>
      <section className="brand-rule w-full max-w-2xl overflow-hidden rounded-2xl border border-border bg-card shadow-soft">
        <div className="grid gap-5 p-6 sm:p-8">
          <span className={cn("grid size-12 place-items-center rounded-xl", other ? "bg-destructive/10 text-destructive" : "bg-primary/10 text-primary")}>
            {other ? <Lock className="size-6" aria-hidden="true" /> : <PauseCircle className="size-6" aria-hidden="true" />}
          </span>
          <div className="grid gap-2">
            <p className="truncate text-sm font-medium text-muted-foreground" title={title}>{title}</p>
            <h1 id="edit-lock-title" ref={headingRef} tabIndex={-1} className="font-display text-2xl leading-tight font-semibold tracking-tight text-balance outline-none">{heading}</h1>
            <p id="edit-lock-detail" className="text-sm text-pretty text-muted-foreground">{detail}</p>
          </div>

          {holder ? (
            <div className="flex items-center gap-3 rounded-xl border border-border bg-muted/50 px-4 py-3">
              <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/10 text-sm font-semibold text-primary">{initials(holder.name)}</span>
              <p className="min-w-0 text-sm">
                <strong className="block truncate font-semibold">{holder.name || "Otro usuario"}{holder.sameUser ? " (tú)" : ""}</strong>
                <span className="block text-muted-foreground" data-edit-lock-since={holder.since}>Está dentro desde {lockMoment(holder.since)}{holder.device ? ` · ${holder.device}` : ""}</span>
              </p>
            </div>
          ) : null}

          {kept && stop.kind !== "unreachable" ? (
            <p className="rounded-lg bg-highlight/15 px-3 py-2 text-sm" role="status">Lo que escribiste aquí y no se alcanzó a guardar se conserva en esta pestaña: no la cierres hasta volver a entrar.</p>
          ) : null}
          {stop.error ? <p className="text-sm text-destructive" role="alert">{stop.error}</p> : null}

          <div className="flex flex-wrap gap-2">
            {stop.kind === "taken" && stop.holder.sameUser ? (
              <Button type="button" className="h-10 px-4" disabled={pending} onClick={onContinueHere} data-edit-lock-action="continuar">
                {pending ? <Loader2 className="animate-spin" data-icon="inline-start" /> : null}
                Continuar aquí
              </Button>
            ) : stop.kind === "changed" || stop.kind === "closed" ? (
              <Button type="button" className="h-10 px-4" onClick={onReload} data-edit-lock-action="recargar">
                <RotateCw data-icon="inline-start" />
                Cargar lo más reciente
              </Button>
            ) : (
              <Button type="button" className="h-10 px-4" disabled={pending} onClick={onRetry} data-edit-lock-action="reintentar">
                {pending ? <Loader2 className="animate-spin" data-icon="inline-start" /> : <RotateCw data-icon="inline-start" />}
                Reintentar
              </Button>
            )}
            {previewHref && stop.kind !== "unreachable" ? (
              <a href={previewHref} {...(kept ? { target: "_blank", rel: "noopener" } : {})} className={cn(buttonVariants({ variant: "outline" }), "h-10 gap-2 px-4")} data-edit-lock-action="vista">
                <Eye className="size-4" aria-hidden="true" />
                Ver vista previa
              </a>
            ) : null}
            {/* A whole page, not a step of the app: a page with changes of its own asks before it goes. */}
            <a href={backHref} className={cn(buttonVariants({ variant: "ghost" }), "h-10 gap-2 px-4")} data-edit-lock-action="volver">
              <ArrowLeft className="size-4" aria-hidden="true" />
              {backLabel}
            </a>
            {other && canRelease ? (
              <Button type="button" variant="ghost" className="ml-auto h-10 px-4 text-destructive hover:text-destructive" disabled={pending} onClick={() => setConfirming(true)} data-edit-lock-action="liberar">
                <LockOpen data-icon="inline-start" />
                Liberar…
              </Button>
            ) : null}
          </div>
        </div>
      </section>

      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Liberar {object === "AVALUO" ? "el" : "la"} {noun} y entrar?</AlertDialogTitle>
            <AlertDialogDescription>
              {holder?.name || "Quien está dentro"} quedará en pausa y lo que no haya guardado se queda en su pantalla. Queda en la bitácora que tú lo liberaste. Úsalo si ya no está trabajando o no puede salir.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => { setConfirming(false); onRelease(); }}>Liberar y entrar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
  // Over a dialog of the editor that was open when it paused: after it in the page.
  return kept ? createPortal(screen, document.body) : screen;
}
