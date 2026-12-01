"use client";

/**
 * «Textos que se lleva la plantilla» (30 Nov 2026): the appraiser's long texts
 * and paragraphs outside Consideraciones, to choose which start the valuations
 * made with the template; and, in a valuation made with a template saved
 * before that choice, the notice of the texts it brought (template-texts.ts).
 */
import { Search, TriangleAlert } from "lucide-react";
import { useState } from "react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { AppSection } from "@/features/valuations/model";
import { templateTexts, textsToReview, type TemplateText } from "@/features/valuations/services/template-texts";
import { openValuationPlace } from "../calculation/calculation-precision-control";

const PREVIEW_LENGTH = 140;
const preview = (text: string) => (text.length > PREVIEW_LENGTH ? `${text.slice(0, PREVIEW_LENGTH).trimEnd()}…` : text);
const searchable = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** The list: where each text is, its first words and, when it seems the client's, why. */
export function TemplateTextsPicker({ texts, chosen, onChange }: {
  texts: readonly TemplateText[];
  chosen: ReadonlySet<string>;
  onChange: (keys: string[]) => void;
}) {
  const [search, setSearch] = useState("");
  const words = searchable(search).split(/\s+/).filter(Boolean);
  const shown = texts.filter((text) => words.every((word) => searchable(`${text.place} ${text.text}`).includes(word)));
  const set = (keys: readonly string[], on: boolean) => {
    const next = new Set(chosen);
    for (const key of keys) {
      if (on) next.add(key);
      else next.delete(key);
    }
    onChange(texts.map((text) => text.key).filter((key) => next.has(key)));
  };
  const count = texts.filter((text) => chosen.has(text.key)).length;
  return (
    <div className="grid min-w-0 gap-2" data-template-texts>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-40 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input autoComplete="off" aria-label="Buscar en los textos" className="pl-8" placeholder="Buscar texto o sección" value={search} onChange={(event) => setSearch(event.target.value)} />
        </div>
        <Button type="button" size="sm" variant="outline" onClick={() => set(shown.map((text) => text.key), true)}>Seleccionar todos</Button>
        <Button type="button" size="sm" variant="outline" onClick={() => set(shown.map((text) => text.key), false)}>Ninguno</Button>
      </div>
      <ul className="grid max-h-60 content-start gap-1 overflow-y-auto rounded-md border p-2">
        {shown.length ? shown.map((text) => {
          const id = `template-text-${text.key.replace(/[^\w-]+/g, "-")}`;
          return (
            <li key={text.key} className="flex items-start gap-2 rounded px-1 py-1" data-template-text={text.key}>
              <Checkbox id={id} className="mt-0.5" checked={chosen.has(text.key)} onCheckedChange={(next) => set([text.key], next === true)} />
              <label htmlFor={id} className="grid min-w-0 flex-1 gap-0.5">
                <span className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <span className="min-w-0 wrap-break-word">{text.place}</span>
                  {text.client ? <Badge variant="outline" className="border-highlight text-highlight-strong" title={`Este texto ${text.client}`}>parece del cliente</Badge> : null}
                </span>
                <span className="text-sm wrap-break-word">{preview(text.text)}</span>
              </label>
            </li>
          );
        }) : <li className="text-sm text-muted-foreground">Ningún texto coincide con la búsqueda.</li>}
      </ul>
      <p className="text-sm text-muted-foreground" data-template-texts-count>
        {count === 1 ? "1 texto elegido" : `${count} textos elegidos`} de {texts.length}. Los demás quedan con el texto del sistema o en blanco en los avalúos nuevos.
        De lo que viaja siempre se quitan los nombres de personas, teléfonos y correos.
      </p>
    </div>
  );
}

const NO_FACTS = { names: [], places: [], folios: [] };

/** In the template's editor: which of its texts start the valuations made with it. `valuationTexts`: the ones that do not; null, never chosen. */
export function TemplateTextsDialog({ open, onOpenChange, sections, valuationTexts, onChoose }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sections: AppSection[];
  valuationTexts: readonly string[] | null;
  onChoose: (keys: string[]) => void;
}) {
  const [picked, setPicked] = useState<string[] | null>(null);
  const texts = open ? templateTexts(sections, NO_FACTS) : [];
  const initial = texts.filter((text) => (valuationTexts ? !valuationTexts.includes(text.key) : text.client === null)).map((text) => text.key);
  const chosen = picked ?? initial;
  const close = (next: boolean) => {
    onOpenChange(next);
    if (!next) setPicked(null);
  };
  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Textos que se lleva la plantilla</DialogTitle>
          <DialogDescription>
            Los textos largos y párrafos fuera de Consideraciones con los que empiezan los avalúos hechos con esta plantilla. Los que dejes sin marcar se
            quedan en la plantilla, pero no pasan a los avalúos nuevos.
          </DialogDescription>
        </DialogHeader>
        {texts.length ? <TemplateTextsPicker texts={texts} chosen={new Set(chosen)} onChange={setPicked} /> : (
          <p className="text-sm text-muted-foreground">La plantilla no tiene textos propios fuera de Consideraciones.</p>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => close(false)}>Cancelar</Button>
          <Button type="button" disabled={!texts.length} onClick={() => { onChoose(chosen); close(false); }}>Guardar textos</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The texts a valuation brought from a template of before, by section, until they are reviewed or the notice is dismissed. */
export function InheritedTextsNotice({ sections, onReviewed }: { sections: AppSection[]; onReviewed: (keys?: string[]) => void }) {
  const texts = textsToReview(sections);
  if (!texts.length) return null;
  const bySection = [...new Set(texts.map((text) => text.sectionId))].map((sectionId) => {
    const own = texts.filter((text) => text.sectionId === sectionId);
    const section = sections.find((item) => item.id === sectionId);
    return { sectionId, name: section?.title || section?.label || sectionId, texts: own };
  });
  return (
    <Alert data-inherited-texts={texts.length}>
      <TriangleAlert />
      <AlertTitle>Esta plantilla trae textos de otro avalúo: revísalos</AlertTitle>
      <AlertDescription>
        <p>Se guardó antes de que se eligieran los textos que se lleva. Al cambiar o borrar un texto sale de esta lista.</p>
        <ul className="mt-1 grid gap-1">
          {bySection.map((item) => (
            <li key={item.sectionId} className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <Button
                type="button"
                variant="link"
                size="sm"
                className="h-auto px-0"
                onClick={() => openValuationPlace({ sectionId: item.sectionId, selector: `[data-concept-id="${window.CSS.escape(item.texts[0].conceptId)}"]` })}
              >
                {item.name}
              </Button>
              <span className="text-sm text-muted-foreground">{item.texts.length === 1 ? "1 texto" : `${item.texts.length} textos`}</span>
              <Button type="button" variant="ghost" size="xs" onClick={() => onReviewed(item.texts.map((text) => text.key))}>Ya lo revisé</Button>
            </li>
          ))}
        </ul>
        <Button type="button" variant="outline" size="sm" className="mt-2" onClick={() => onReviewed()}>Descartar aviso</Button>
      </AlertDescription>
    </Alert>
  );
}
