"use client";

import { CalendarClock, CircleCheck, ExternalLink, Eye, EyeOff, ImagePlus, Loader2, Save, Send, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { leavingLinkHref } from "@/features/valuations/components/workspace/model/navigation-guard";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import type { BlogPostDraft } from "../blog-admin.service";
import { BLOG_CATEGORIES, BLOG_ADMIN_HREF, blogPostHref, isEventCategory, requiresSource, type BlogCategoryKey } from "../blog-categories";
import { BLOG_LIMITS, blogPostSaveSchema, formatBlogDateTime, mexicoLocalInput, problemsSentence, publishProblems, slugify, type BlogPostInput } from "../blog-rules";
import { BlogAiPanel } from "./blog-ai-panel";
import { BlogStatusBadge } from "./blog-status-badge";
import { BlogTextEditor } from "./blog-text-editor";
import { TrashDialog } from "./blog-post-list";

type Fields = Omit<BlogPostInput, "base" | "tags"> & { tags: string };

const fieldsOf = (post: BlogPostDraft): Fields => ({
  title: post.title,
  slug: post.slug,
  summary: post.summary,
  content: post.content,
  category: post.category,
  author: post.author,
  sourceName: post.sourceName,
  sourceUrl: post.sourceUrl,
  eventStart: post.eventStart,
  eventEnd: post.eventEnd,
  eventVenue: post.eventVenue,
  coverAlt: post.coverAlt,
  seoTitle: post.seoTitle,
  seoDescription: post.seoDescription,
  tags: post.tags.join(", "),
  aiNotice: post.ai?.notice,
});

const sameFields = (a: Fields, b: Fields) => (Object.keys(a) as (keyof Fields)[]).every((key) => a[key] === b[key]);

const tagList = (text: string) => [...new Set(text.split(",").map((tag) => tag.trim()).filter(Boolean))];

const messageOf = (failure: unknown) => (failure instanceof Error ? failure.message : "No se pudo completar la acción.");

type Busy = "save" | "state" | "cover" | null;

export function BlogPostEditor({ initial }: { initial: BlogPostDraft }) {
  const router = useRouter();
  const [post, setPost] = useState(initial);
  const [fields, setFields] = useState(() => fieldsOf(initial));
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);
  const [scheduling, setScheduling] = useState(false);
  const [when, setWhen] = useState("");
  const [confirming, setConfirming] = useState<"publish" | "unpublish" | "cover" | null>(null);
  const [trashing, setTrashing] = useState(false);
  const coverInput = useRef<HTMLInputElement>(null);

  const dirty = !sameFields(fields, fieldsOf(post));
  const set = <Key extends keyof Fields>(key: Key, value: Fields[Key]) => setFields((current) => ({ ...current, [key]: value }));
  const problems = publishProblems({ ...fields, hasCover: Boolean(post.coverUrl) });
  const leave = useLeaveGuard(dirty);

  const save = useCallback(async (): Promise<boolean> => {
    const input: BlogPostInput = { ...fields, tags: tagList(fields.tags), base: post.updatedAt };
    const parsed = blogPostSaveSchema.safeParse(input);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      setError(issue?.path[0] === "tags" ? `Escribe hasta ${BLOG_LIMITS.tags} etiquetas de ${BLOG_LIMITS.tag} letras, separadas con comas.` : issue?.message ?? "Revisa los datos.");
      return false;
    }
    setBusy("save");
    setError(null);
    try {
      const saved = await api.blogAdmin.save(post.id, input);
      setPost(saved);
      // What was typed while it was being saved stays, as a change to save.
      setFields((current) => (sameFields(current, fields) ? fieldsOf(saved) : current));
      return true;
    } catch (failure) {
      setError(messageOf(failure));
      return false;
    } finally {
      setBusy(null);
    }
  }, [fields, post.id, post.updatedAt]);

  const saveAndSay = useCallback(async () => {
    if (await save()) toast.success(post.status === "PUBLICADA" ? "Cambios guardados: ya se ven en el sitio." : "Publicación guardada.");
  }, [post.status, save]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "s") return;
      event.preventDefault();
      if (dirty && !busy) void saveAndSay();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [busy, dirty, saveAndSay]);

  const changeState = async (input: Parameters<typeof api.blogAdmin.setState>[1], done: string) => {
    if (dirty && input.action !== "despublicar" && !(await save())) return false;
    setBusy("state");
    setError(null);
    try {
      const changed = await api.blogAdmin.setState(post.id, input);
      setPost(changed);
      // Taken off the site with changes pending: they are still there to save.
      if (!dirty || input.action !== "despublicar") setFields(fieldsOf(changed));
      toast.success(done);
      return true;
    } catch (failure) {
      setError(messageOf(failure));
      return false;
    } finally {
      setBusy(null);
    }
  };

  const changeCover = async (run: () => Promise<BlogPostDraft>, done: string) => {
    setBusy("cover");
    setError(null);
    try {
      const { coverUrl } = await run();
      setPost((current) => ({ ...current, coverUrl }));
      toast.success(done);
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setBusy(null);
    }
  };

  const preview = async () => {
    if (dirty && !(await save())) return;
    window.open(`${BLOG_ADMIN_HREF}/${post.id}/vista-previa`, "_blank", "noopener");
  };

  const inSite = post.status === "PUBLICADA";
  const scheduled = post.status === "PROGRAMADA";
  const canSchedule = !inSite && !post.slugLocked;
  const disabled = busy !== null;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6" data-blog-editor="">
      <header className="grid gap-2">
        <Link href={BLOG_ADMIN_HREF} className="w-fit text-sm font-medium text-brand underline-offset-4 hover:underline">← Blog del sitio</Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="min-w-0 font-display text-3xl leading-[1.1] font-semibold tracking-tight break-words text-primary">{fields.title.trim() || "Sin título"}</h1>
          <BlogStatusBadge status={post.status} />
        </div>
        <p className="text-sm text-muted-foreground tabular-nums">
          {inSite && post.publishedAt ? `En el sitio desde el ${formatBlogDateTime(post.publishedAt)}. Lo que guardes se ve en ese momento.` : null}
          {scheduled && post.publishedAt ? `Saldrá al sitio el ${formatBlogDateTime(post.publishedAt)} (hora del centro).` : null}
          {post.status === "BORRADOR" ? "Nadie la ve hasta que la publiques." : null}
          {post.status === "DESPUBLICADA" ? "Ya no se ve en el sitio." : null}
        </p>
      </header>

      {error ? <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm">{error}</p> : null}

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
          <Panel title="Publicación">
            <Field label="Título" count={[fields.title.length, BLOG_LIMITS.title]}>
              <Input value={fields.title} maxLength={BLOG_LIMITS.title} autoComplete="off" onChange={(event) => set("title", event.target.value)} />
            </Field>
            <Field label="Resumen" hint="Una o dos frases: salen en la lista, en los buscadores y al compartir la liga." count={[fields.summary.length, BLOG_LIMITS.summary]}>
              <Textarea rows={2} value={fields.summary} maxLength={BLOG_LIMITS.summary} onChange={(event) => set("summary", event.target.value)} />
            </Field>
            <div className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
              <p className="text-sm font-medium">Texto</p>
              <BlogTextEditor value={fields.content} onChange={(value) => set("content", value)} />
            </div>
          </Panel>

          <Panel title={requiresSource(fields.category) ? "Fuente oficial (obligatoria)" : "Fuente"}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Nombre de la fuente" hint="Por ejemplo, Diario Oficial de la Federación.">
                <Input value={fields.sourceName} maxLength={BLOG_LIMITS.sourceName} autoComplete="off" onChange={(event) => set("sourceName", event.target.value)} />
              </Field>
              <Field label="Liga de la fuente" hint="La página oficial donde se publicó.">
                <Input type="url" inputMode="url" placeholder="https://" value={fields.sourceUrl} maxLength={BLOG_LIMITS.sourceUrl} autoComplete="off" onChange={(event) => set("sourceUrl", event.target.value)} />
              </Field>
            </div>
          </Panel>

          {isEventCategory(fields.category) ? (
            <Panel title="Evento (obligatorio)">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Empieza"><Input type="date" value={fields.eventStart ?? ""} onChange={(event) => set("eventStart", event.target.value || null)} /></Field>
                <Field label="Termina" hint="Vacío si dura un día."><Input type="date" min={fields.eventStart ?? undefined} value={fields.eventEnd ?? ""} onChange={(event) => set("eventEnd", event.target.value || null)} /></Field>
              </div>
              <Field label="Sede" hint="Lugar, ciudad y estado; o «En línea».">
                <Input value={fields.eventVenue} maxLength={BLOG_LIMITS.venue} autoComplete="off" onChange={(event) => set("eventVenue", event.target.value)} />
              </Field>
            </Panel>
          ) : null}

          <Panel title="Buscadores">
            <Field label="Dirección" hint={post.slugLocked ? "Ya estuvo en el sitio: no cambia, para que las ligas compartidas sigan abriendo." : "El final de la liga. Se puede cambiar hasta que se publique."}>
              <div className="flex gap-2">
                <Input value={fields.slug} maxLength={BLOG_LIMITS.slug} readOnly={post.slugLocked} aria-readonly={post.slugLocked} autoComplete="off" spellCheck={false} className={cn(post.slugLocked && "bg-muted")} onChange={(event) => set("slug", event.target.value)} onBlur={() => !post.slugLocked && fields.slug !== post.slug && set("slug", slugify(fields.slug))} />
                {post.slugLocked ? null : <Button type="button" variant="outline" onClick={() => set("slug", slugify(fields.title))}>Usar el título</Button>}
              </div>
            </Field>
            <Field label="Título para buscadores" hint="Vacío: el título de la publicación." count={[fields.seoTitle.length, BLOG_LIMITS.seoTitle]}>
              <Input value={fields.seoTitle} maxLength={BLOG_LIMITS.seoTitle} autoComplete="off" onChange={(event) => set("seoTitle", event.target.value)} />
            </Field>
            <Field label="Descripción para buscadores" hint="Vacía: el resumen." count={[fields.seoDescription.length, BLOG_LIMITS.seoDescription]}>
              <Textarea rows={2} value={fields.seoDescription} maxLength={BLOG_LIMITS.seoDescription} onChange={(event) => set("seoDescription", event.target.value)} />
            </Field>
            <Field label="Etiquetas" hint={`Separadas con comas, hasta ${BLOG_LIMITS.tags}.`}>
              <Input value={fields.tags} autoComplete="off" onChange={(event) => set("tags", event.target.value)} />
            </Field>
          </Panel>
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:sticky lg:top-24">
          <Panel title="Publicar">
            <Field label="Categoría">
              <NativeSelect className="w-full" value={fields.category} onChange={(event) => set("category", event.target.value as BlogCategoryKey)}>
                {BLOG_CATEGORIES.map((option) => <NativeSelectOption key={option.key} value={option.key}>{option.label}</NativeSelectOption>)}
              </NativeSelect>
            </Field>
            <Field label="Autor">
              <Input value={fields.author} maxLength={BLOG_LIMITS.author} autoComplete="off" onChange={(event) => set("author", event.target.value)} />
            </Field>
            {problems.length ? (
              <p className="rounded-lg bg-highlight/10 px-3 py-2 text-sm" data-blog-problems="">
                <span className="font-medium text-highlight-strong">{inSite || scheduled ? "Para guardar" : "Para publicar"}:</span> {problemsSentence(problems).replace(/^Falta/, "falta")}
              </p>
            ) : (
              <p className="flex items-center gap-2 text-sm text-success-strong"><CircleCheck className="size-4" aria-hidden="true" />Completa.</p>
            )}
            <div className="grid gap-2">
              <Button className="h-10" variant={inSite ? "default" : "outline"} disabled={disabled || !dirty} onClick={() => void saveAndSay()}>
                {busy === "save" ? <Loader2 className="animate-spin motion-reduce:animate-none" /> : <Save aria-hidden="true" />}
                {dirty ? (inSite ? "Guardar cambios" : "Guardar") : "Guardado"}
              </Button>
              <Button className="h-10" variant="outline" disabled={disabled} onClick={() => void preview()}><Eye aria-hidden="true" />Vista previa</Button>
              {inSite ? (
                <a href={blogPostHref(post.slug)} target="_blank" rel="noopener" className={cn(buttonVariants({ variant: "outline" }), "h-10")}><ExternalLink aria-hidden="true" />Ver en el sitio</a>
              ) : (
                <Button className="h-10" disabled={disabled || problems.length > 0} onClick={() => setConfirming("publish")}><Send aria-hidden="true" />Publicar ahora</Button>
              )}
              {canSchedule ? (
                <Button
                  className="h-10"
                  variant="outline"
                  disabled={disabled || problems.length > 0}
                  onClick={() => {
                    setWhen(scheduled && post.publishedAt ? mexicoLocalInput(new Date(post.publishedAt)) : "");
                    setError(null);
                    setScheduling(true);
                  }}
                >
                  <CalendarClock aria-hidden="true" />
                  {scheduled ? "Cambiar la fecha" : "Programar"}
                </Button>
              ) : null}
              {inSite || scheduled ? (
                <Button className="h-10" variant="outline" disabled={disabled} onClick={() => setConfirming("unpublish")}><EyeOff aria-hidden="true" />{scheduled ? "Quitar la programación" : "Quitar del sitio"}</Button>
              ) : null}
              <Button className="h-10" variant="destructive" disabled={disabled} onClick={() => setTrashing(true)}><Trash2 aria-hidden="true" />Mandar a la papelera</Button>
            </div>
          </Panel>

          {post.ai ? <BlogAiPanel ai={post.ai} notice={fields.aiNotice ?? post.ai.notice} onNoticeChange={(value) => set("aiNotice", value)} /> : null}

          <Panel title="Portada">
            {post.coverUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={post.coverUrl} alt={fields.coverAlt || "Portada sin descripción"} width={1280} height={720} className="aspect-video w-full rounded-lg object-cover ring-1 ring-border" />
            ) : (
              <p className="rounded-lg border border-dashed px-3 py-6 text-center text-sm text-muted-foreground">{post.ai ? "Sin portada propia: se dibuja una con el título y los colores de la marca." : "Sin portada: la lista muestra el nombre de la categoría."}</p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" disabled={disabled} onClick={() => coverInput.current?.click()}>
                {busy === "cover" ? <Loader2 className="animate-spin motion-reduce:animate-none" /> : <ImagePlus aria-hidden="true" />}
                {post.coverUrl ? "Cambiar" : "Subir imagen"}
              </Button>
              {post.coverUrl ? <Button variant="ghost" disabled={disabled} onClick={() => setConfirming("cover")}><X aria-hidden="true" />Quitar</Button> : null}
            </div>
            <input
              ref={coverInput}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              tabIndex={-1}
              aria-label="Imagen de la portada"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) void changeCover(() => api.blogAdmin.uploadCover(post.id, file), "Portada guardada.");
              }}
            />
            <Field label="Descripción de la portada" hint="Qué se ve, para quien no puede verla.">
              <Input value={fields.coverAlt} maxLength={BLOG_LIMITS.coverAlt} autoComplete="off" onChange={(event) => set("coverAlt", event.target.value)} />
            </Field>
            <p className="text-xs text-muted-foreground">JPG, PNG o WebP, horizontal (16:9, 1280 × 720 o más). Sube solo imágenes propias o con licencia.</p>
          </Panel>
        </div>
      </div>

      <Dialog open={scheduling} onOpenChange={(open) => !disabled && setScheduling(open)}>
        <DialogContent>
          <form
            className="grid gap-4"
            noValidate
            onSubmit={async (event) => {
              event.preventDefault();
              if (await changeState({ action: "programar", at: when }, "Publicación programada.")) setScheduling(false);
            }}
          >
            <DialogHeader>
              <DialogTitle>Programar</DialogTitle>
              <DialogDescription>Sale al sitio sola en esa fecha y hora (centro de México).</DialogDescription>
            </DialogHeader>
            <Field label="Fecha y hora"><Input type="datetime-local" value={when} autoFocus onChange={(event) => { setWhen(event.target.value); setError(null); }} /></Field>
            {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}
            <DialogFooter>
              <Button type="button" variant="outline" disabled={disabled} onClick={() => setScheduling(false)}>Cancelar</Button>
              <Button type="submit" disabled={disabled || !when}>Programar</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Confirm open={confirming === "publish"} title="¿Publicar ahora?" action="Publicar" onClose={() => setConfirming(null)} onConfirm={() => void changeState({ action: "publicar" }, "Publicada: ya se ve en el sitio.")}>
        {post.ai ? "La redactó la IA: confirma que la leíste completa y revisaste cada cifra contra su fuente. " : ""}Cualquier persona podrá leerla en {blogPostHref(fields.slug)}. Su dirección ya no podrá cambiar.
      </Confirm>
      <Confirm
        open={confirming === "unpublish"}
        destructive
        title={scheduled ? "¿Quitar la programación?" : "¿Quitar del sitio?"}
        action={scheduled ? "Quitar la programación" : "Quitar del sitio"}
        onClose={() => setConfirming(null)}
        onConfirm={() => void changeState({ action: "despublicar" }, scheduled ? "Ya no está programada: quedó como borrador." : "Ya no se ve en el sitio.")}
      >
        {scheduled ? "Vuelve a ser un borrador." : "Dejará de verse en el sitio en este momento. La puedes volver a publicar."}
      </Confirm>
      <Confirm open={confirming === "cover"} destructive title="¿Quitar la portada?" action="Quitar" onClose={() => setConfirming(null)} onConfirm={() => void changeCover(() => api.blogAdmin.removeCover(post.id), "Portada quitada.")}>
        {inSite ? "Se quita también del sitio en este momento. " : ""}La imagen se borra; para usarla de nuevo hay que subirla.
      </Confirm>
      <Confirm open={leave.asking} destructive title="Hay cambios sin guardar" action="Salir sin guardar" cancel="Seguir editando" onClose={leave.stay} onConfirm={leave.go}>
        Si sales ahora se pierden los cambios que no se han guardado.
      </Confirm>
      <TrashDialog
        post={trashing ? { title: fields.title, status: post.status } : null}
        onClose={() => setTrashing(false)}
        onConfirm={async () => {
          setBusy("state");
          try {
            await api.blogAdmin.remove(post.id);
            leave.release();
            toast.success("Publicación en la papelera.");
            router.push(BLOG_ADMIN_HREF);
            router.refresh();
          } catch (failure) {
            setError(messageOf(failure));
            setBusy(null);
          }
        }}
      />
    </div>
  );
}

const HELD_ENTRY = "blogEditorHeld";

/** An entry of the history of its own, so «Atrás» stays on this page and can ask. */
const holdEntry = () => window.history.pushState({ ...window.history.state, [HELD_ENTRY]: true }, "", window.location.href);

/**
 * Asks before changes not saved are lost: a link of the app, the browser's
 * Atrás, closing the tab or reloading it.
 */
function useLeaveGuard(dirty: boolean) {
  const router = useRouter();
  const [target, setTarget] = useState<string | "back" | null>(null);
  const released = useRef(false);

  useEffect(() => {
    if (!dirty) return;
    released.current = false;
    if (!window.history.state?.[HELD_ENTRY]) holdEntry();
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!released.current) event.preventDefault();
    };
    const onClick = (event: MouseEvent) => {
      if (released.current) return;
      const href = leavingLinkHref(event, event.target instanceof Element ? event.target.closest("a") : null, window.location);
      if (!href) return;
      event.preventDefault();
      event.stopPropagation();
      setTarget(href);
    };
    const onPopState = () => {
      if (released.current) return;
      holdEntry();
      setTarget("back");
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onClick, true);
    window.addEventListener("popstate", onPopState);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("popstate", onPopState);
    };
  }, [dirty]);

  const release = () => {
    released.current = true;
  };
  return {
    asking: target !== null,
    stay: () => setTarget(null),
    release,
    go: () => {
      release();
      // «Atrás» goes to the list: the entries before this one may be this same page.
      if (target) router.push(target === "back" ? BLOG_ADMIN_HREF : target);
    },
  };
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="grid grid-cols-[minmax(0,1fr)] gap-4 rounded-2xl border border-border bg-card p-4 sm:p-5">
      <h2 className="text-base font-semibold text-primary">{title}</h2>
      {children}
    </section>
  );
}

function Field({ label, hint, count, children }: { label: string; hint?: string; count?: [number, number]; children: ReactNode }) {
  return (
    <label className="grid min-w-0 gap-1.5 text-sm font-medium">
      <span className="flex items-baseline justify-between gap-2">
        {label}
        {count ? <span className="text-xs font-normal text-muted-foreground tabular-nums">{count[0]} / {count[1]}</span> : null}
      </span>
      {children}
      {hint ? <span className="text-xs font-normal text-muted-foreground">{hint}</span> : null}
    </label>
  );
}

function Confirm({ open, title, action, cancel = "Cancelar", destructive = false, onClose, onConfirm, children }: {
  open: boolean;
  title: string;
  action: string;
  cancel?: string;
  destructive?: boolean;
  onClose: () => void;
  onConfirm: () => void;
  children: ReactNode;
}) {
  return (
    <AlertDialog open={open} onOpenChange={(next) => !next && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{children}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{cancel}</AlertDialogCancel>
          <AlertDialogAction
            variant={destructive ? "destructive" : "default"}
            onClick={() => {
              onConfirm();
              onClose();
            }}
          >
            {action}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
