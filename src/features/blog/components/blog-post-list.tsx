"use client";

import { ExternalLink, Loader2, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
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
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import type { BlogPostListItem } from "../blog-admin.service";
import { BLOG_CATEGORIES, BLOG_ADMIN_HREF, blogCategory, blogPostHref, type BlogCategoryKey } from "../blog-categories";
import { BLOG_LIMITS, formatBlogDateTime } from "../blog-rules";
import { AiDraftBadge } from "./blog-ai-drafts-button";
import { BlogStatusBadge } from "./blog-status-badge";

const messageOf = (failure: unknown) => (failure instanceof Error ? failure.message : "No se pudo completar la acción.");

/** «Nueva publicación»: its title and category; the rest is written in the editor. */
export function NewPostButton() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<BlogCategoryKey>("NOTICIAS");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!title.trim()) {
      setError("Escribe el título.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { id } = await api.blogAdmin.create({ title: title.trim(), category });
      router.push(`${BLOG_ADMIN_HREF}/${id}`);
    } catch (failure) {
      setError(messageOf(failure));
      setBusy(false);
    }
  };

  return (
    <>
      <Button className="h-11 gap-2 px-4 sm:h-10" onClick={() => setOpen(true)}>
        <Plus className="size-4" aria-hidden="true" />
        Nueva publicación
      </Button>
      <Dialog open={open} onOpenChange={(next) => !busy && setOpen(next)}>
        <DialogContent>
          <form className="grid gap-4" onSubmit={(event) => void submit(event)} noValidate>
            <DialogHeader>
              <DialogTitle>Nueva publicación</DialogTitle>
              <DialogDescription>Se guarda como borrador: nadie la ve hasta que la publiques.</DialogDescription>
            </DialogHeader>
            <label className="grid gap-1.5 text-sm font-medium">
              Título
              <Input value={title} maxLength={BLOG_LIMITS.title} autoComplete="off" autoFocus disabled={busy} aria-invalid={Boolean(error)} onChange={(event) => setTitle(event.target.value)} />
            </label>
            <label className="grid gap-1.5 text-sm font-medium">
              Categoría
              <NativeSelect className="w-full" value={category} disabled={busy} onChange={(event) => setCategory(event.target.value as BlogCategoryKey)}>
                {BLOG_CATEGORIES.map((option) => <NativeSelectOption key={option.key} value={option.key}>{option.label}</NativeSelectOption>)}
              </NativeSelect>
            </label>
            {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}
            <DialogFooter>
              <Button type="button" variant="outline" disabled={busy} onClick={() => setOpen(false)}>Cancelar</Button>
              <Button type="submit" disabled={busy}>
                {busy ? <Loader2 data-icon="inline-start" className="animate-spin motion-reduce:animate-none" /> : null}
                Crear borrador
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** The publisher's list, or the trash: what each post is, and what can be done with it. */
export function BlogPostList({ posts, trash }: { posts: readonly BlogPostListItem[]; trash: boolean }) {
  const router = useRouter();
  const [removing, setRemoving] = useState<BlogPostListItem | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const run = async (post: BlogPostListItem, action: () => Promise<unknown>, done: string) => {
    setBusy(post.id);
    try {
      await action();
      toast.success(done);
      router.refresh();
    } catch (failure) {
      toast.error(messageOf(failure));
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <Table data-blog-posts="">
        <TableHeader>
          <TableRow>
            <TableHead>Publicación</TableHead>
            <TableHead>Categoría</TableHead>
            <TableHead>Estado</TableHead>
            <TableHead>Fecha de publicación</TableHead>
            <TableHead>Último cambio</TableHead>
            <TableHead><span className="sr-only">Acciones</span></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {posts.map((post) => (
            <TableRow key={post.id}>
              <TableCell className="min-w-64 whitespace-normal">
                {trash ? (
                  <span className="font-medium break-words">{post.title}</span>
                ) : (
                  <Link href={`${BLOG_ADMIN_HREF}/${post.id}`} className="font-medium break-words text-primary underline-offset-4 hover:underline">{post.title}</Link>
                )}
                <p className="text-xs break-all text-muted-foreground">{blogPostHref(post.slug)}</p>
                {post.ai ? <div className="mt-1"><AiDraftBadge /></div> : null}
              </TableCell>
              <TableCell className="whitespace-nowrap">{blogCategory(post.category)?.label}</TableCell>
              <TableCell><BlogStatusBadge status={post.status} /></TableCell>
              <TableCell className="whitespace-nowrap tabular-nums">{post.publishedAt ? formatBlogDateTime(post.publishedAt) : <span className="text-muted-foreground">—</span>}</TableCell>
              <TableCell className="whitespace-nowrap text-muted-foreground tabular-nums">{formatBlogDateTime(post.updatedAt)}</TableCell>
              <TableCell>
                <div className="flex justify-end gap-1">
                  {trash ? (
                    <Button variant="outline" disabled={busy !== null} onClick={() => void run(post, () => api.blogAdmin.setState(post.id, { action: "restaurar" }), "Publicación restaurada. Está fuera del sitio hasta que la publiques.")}>
                      <RotateCcw data-icon="inline-start" aria-hidden="true" />
                      Restaurar
                    </Button>
                  ) : (
                    <>
                      {post.status === "PUBLICADA" ? (
                        <a href={blogPostHref(post.slug)} target="_blank" rel="noopener" className={cn(buttonVariants({ variant: "ghost", size: "icon" }))} aria-label={`Ver «${post.title}» en el sitio`} title="Ver en el sitio">
                          <ExternalLink aria-hidden="true" />
                        </a>
                      ) : null}
                      <Link href={`${BLOG_ADMIN_HREF}/${post.id}`} className={cn(buttonVariants({ variant: "ghost", size: "icon" }))} aria-label={`Editar «${post.title}»`} title="Editar">
                        <Pencil aria-hidden="true" />
                      </Link>
                      <Button variant="ghost" size="icon" disabled={busy !== null} aria-label={`Mandar «${post.title}» a la papelera`} title="Mandar a la papelera" onClick={() => setRemoving(post)}>
                        <Trash2 aria-hidden="true" />
                      </Button>
                    </>
                  )}
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <TrashDialog
        post={removing}
        onClose={() => setRemoving(null)}
        onConfirm={(post) => void run(post, () => api.blogAdmin.remove(post.id), "Publicación en la papelera.")}
      />
    </>
  );
}

/** Asks before a post goes to the trash, saying what stops being read. */
export function TrashDialog<T extends Pick<BlogPostListItem, "title" | "status">>({ post, onClose, onConfirm }: { post: T | null; onClose: () => void; onConfirm: (post: T) => void }) {
  return (
    <AlertDialog open={post !== null} onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>¿Mandar a la papelera?</AlertDialogTitle>
          <AlertDialogDescription>
            «{post?.title}»{" "}
            {post?.status === "PUBLICADA" ? "dejará de verse en el sitio en este momento" : post?.status === "PROGRAMADA" ? "ya no se publicará en su fecha" : "se quita de la lista"}. La puedes restaurar desde la papelera cuando quieras.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            onClick={() => {
              if (post) onConfirm(post);
              onClose();
            }}
          >
            Mandar a la papelera
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
