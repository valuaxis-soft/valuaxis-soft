"use client";

import { Loader2, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { api } from "@/lib/api-client";
import type { BlogDraftsJob } from "../ai-drafts/blog-drafts.service";

const POLL_MS = 3000;

/** A badge that tells an AI draft from one written by hand. */
export function AiDraftBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-brand/10 px-2 py-0.5 text-xs font-medium whitespace-nowrap text-brand">
      <Sparkles className="size-3" aria-hidden="true" />
      Redactado con IA
    </span>
  );
}

/**
 * «Generar borradores»: a batch of AI drafts with fresh data and recent
 * publications. It runs in the server for a few minutes; this asks how it
 * goes and says what came out. Nothing it writes is published.
 */
export function GenerateDraftsButton({ disabledReason, initialJob }: { disabledReason: string | null; initialJob: BlogDraftsJob | null }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  // A batch already running (another tab, the page reloaded) is followed from where it goes.
  const [job, setJob] = useState<BlogDraftsJob | null>(initialJob?.status === "running" ? initialJob : null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const running = job?.status === "running";

  useEffect(() => {
    if (!running) return;
    const poll = async () => {
      try {
        const next = await api.blogAdmin.aiDraftsStatus();
        setJob(next);
        if (next?.status === "running") timer.current = setTimeout(() => void poll(), POLL_MS);
        else if (next?.status === "done") {
          toast.success(next.result?.created.length ? `Listo: ${next.result.created.length} ${next.result.created.length === 1 ? "borrador" : "borradores"} para revisar.` : "Listo: no hubo borradores nuevos.");
          router.refresh();
        }
      } catch (failure) {
        setError(failure instanceof Error ? failure.message : "No se pudo leer el avance.");
      }
    };
    timer.current = setTimeout(() => void poll(), POLL_MS);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [running, router]);

  const start = async () => {
    setStarting(true);
    setError(null);
    try {
      setJob(await api.blogAdmin.startAiDrafts());
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "No se pudieron generar los borradores.");
    } finally {
      setStarting(false);
    }
  };

  const result = job?.status === "done" ? job.result : null;
  return (
    <>
      <Button variant="outline" className="h-11 gap-2 px-4 sm:h-10" disabled={Boolean(disabledReason)} title={disabledReason ?? undefined} onClick={() => setOpen(true)}>
        {running ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Sparkles className="size-4" aria-hidden="true" />}
        Generar borradores
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent data-blog-ai-dialog="">
          <DialogHeader>
            <DialogTitle>Generar borradores con IA</DialogTitle>
            <DialogDescription>
              Se actualizan los indicadores de Banxico e INEGI, se revisan el Diario Oficial de la Federación y las publicaciones recientes de fuentes oficiales y reconocidas, y la IA redacta hasta 3 borradores de temas que aún no tienen uno. Quedan como borrador: nadie los ve hasta que los leas, revises cada cifra contra su fuente y los publiques.
            </DialogDescription>
          </DialogHeader>
          {running ? (
            <p role="status" className="flex items-center gap-2 rounded-lg bg-muted px-3 py-2 text-sm">
              <Loader2 className="size-4 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden="true" />
              {job?.phase}… Tarda unos minutos; puedes cerrar esta ventana.
            </p>
          ) : null}
          {result ? (
            <div role="status" className="grid gap-2 text-sm" data-blog-ai-result="">
              <p className="font-medium">{result.created.length ? `${result.created.length} ${result.created.length === 1 ? "borrador nuevo" : "borradores nuevos"}:` : "No hubo borradores nuevos."}</p>
              {result.created.length ? <ul className="list-disc pl-5">{result.created.map((draft) => <li key={draft.id}>{draft.title}</li>)}</ul> : null}
              {result.notes.map((note) => <p key={note} className="text-muted-foreground">{note}</p>)}
              <p className="text-xs text-muted-foreground tabular-nums">{result.seconds} s · costo aproximado de la IA: USD {result.usage.usd.toFixed(2)}</p>
            </div>
          ) : null}
          {job?.status === "failed" || error ? <p role="alert" className="text-sm text-destructive">{error ?? job?.error}</p> : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cerrar</Button>
            <Button disabled={running || starting} onClick={() => void start()}>
              {starting ? <Loader2 data-icon="inline-start" className="animate-spin motion-reduce:animate-none" /> : null}
              {result || job?.status === "failed" ? "Generar otra vez" : "Generar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
