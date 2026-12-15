"use client";

import { ExternalLink, Play, Search, X } from "lucide-react";
import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  TUTORIALS,
  TUTORIALS_HREF,
  YOUTUBE_PRIVACY_URL,
  documentServedAtTutorials,
  filterTutorials,
  tutorialEmbedUrl,
  tutorialWatchUrl,
  tutorialsByTopic,
  type Tutorial,
} from "@/features/tutorials/tutorial-catalog";

const LINK_CLASS = "text-primary underline underline-offset-2 hover:text-brand";

/** The address the open document was loaded from, whatever the app navigated to since. */
function loadedDocumentUrl() {
  const [entry] = performance.getEntriesByType("navigation");
  return entry?.name ?? window.location.href;
}

/**
 * The player of one tutorial: a single sandboxed iframe from YouTube's
 * privacy-enhanced domain, with what playing and full screen need and no
 * more. Mounted only after «Ver aquí»; YouTube gets the app's origin as
 * referrer (its player refuses to start without one), never the address.
 */
export function TutorialPlayer({ tutorial }: { tutorial: Tutorial }) {
  return (
    <div className="mt-3 aspect-video w-full overflow-hidden rounded-lg border border-border bg-ink" data-tutorial-player="">
      <iframe
        src={tutorialEmbedUrl(tutorial)}
        title={`Tutorial ${tutorial.number}: ${tutorial.title}`}
        loading="lazy"
        referrerPolicy="strict-origin"
        sandbox="allow-scripts allow-same-origin allow-presentation"
        allow="fullscreen"
        allowFullScreen
        className="size-full border-0"
      />
    </div>
  );
}

/**
 * The list of «Tutoriales»: the search box and the tutorials by topic, each
 * with «Ver en YouTube». With `embedEnabled`, also «Ver aquí»: only that click
 * mounts the one iframe of that video, from YouTube's privacy-enhanced
 * domain; until then the page asks nothing of YouTube or Google (no
 * thumbnails, fonts or scripts of theirs), and the notice above the list says so.
 */
export function TutorialLibrary({ embedEnabled }: { embedEnabled: boolean }) {
  const [query, setQuery] = useState("");
  const [playing, setPlaying] = useState<string | null>(null);
  const topics = useMemo(() => tutorialsByTopic(filterTutorials(query)), [query]);
  const found = topics.reduce((count, topic) => count + topic.tutorials.length, 0);

  const play = (tutorial: Tutorial) => {
    // A document opened on another page never got YouTube's frame source: load this page first.
    if (!documentServedAtTutorials(loadedDocumentUrl())) {
      window.history.replaceState(null, "", `${TUTORIALS_HREF}#tutorial-${tutorial.number}`);
      window.location.reload();
      return;
    }
    setPlaying(tutorial.id);
  };

  return (
    <div className="grid gap-6" data-tutorial-library="">
      <div className="grid gap-3">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Buscar un tutorial: tablas, croquis, comparables…"
            aria-label="Buscar un tutorial"
            autoComplete="off"
            className="h-11 pl-9"
          />
        </div>
        <p className="text-sm text-muted-foreground" aria-live="polite" data-tutorial-count="">
          {found === TUTORIALS.length ? `${found} tutoriales` : `${found} de ${TUTORIALS.length} tutoriales`}
        </p>
        {embedEnabled ? (
          <p className="rounded-lg border border-border bg-muted/50 px-3 py-2 text-sm text-pretty text-muted-foreground" data-tutorial-embed-notice="">
            Los videos los sirve YouTube, un servicio de Google. Esta página no carga nada de YouTube hasta que pulsas «Ver aquí»; al hacerlo, tu navegador se conecta con ese
            servicio para reproducir el video, conforme a la{" "}
            <a className={LINK_CLASS} href={YOUTUBE_PRIVACY_URL} target="_blank" rel="noopener noreferrer">
              Política de Privacidad de Google
            </a>
            .
          </p>
        ) : null}
      </div>

      {topics.length ? (
        topics.map((topic) => (
          <section key={topic.key} aria-labelledby={`tema-${topic.key}`} className="grid gap-3" data-tutorial-topic={topic.key}>
            <h2 id={`tema-${topic.key}`} className="font-display text-xl font-semibold tracking-tight text-primary">
              {topic.label}
            </h2>
            <ul className="grid gap-3">
              {topic.tutorials.map((tutorial) => (
                <li
                  key={tutorial.id}
                  id={`tutorial-${tutorial.number}`}
                  className="scroll-mt-24 rounded-xl border border-border bg-card p-3 shadow-xs sm:p-4"
                  data-tutorial={tutorial.id}
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary" aria-hidden="true">
                        <Play className="size-4 fill-current" />
                      </span>
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-pretty text-foreground sm:text-base">
                          <span className="text-muted-foreground tabular-nums">{String(tutorial.number).padStart(2, "0")}</span> {tutorial.title}
                        </h3>
                        <p className="mt-0.5 text-sm text-pretty text-muted-foreground">{tutorial.description}</p>
                        <p className="mt-1 text-xs text-muted-foreground tabular-nums">Duración: {tutorial.duration} min</p>
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-2 pl-13 sm:pl-0">
                      {embedEnabled && playing !== tutorial.id ? (
                        <Button type="button" size="lg" onClick={() => play(tutorial)} aria-label={`Ver aquí el tutorial ${tutorial.number}: ${tutorial.title}`} data-tutorial-play="">
                          <Play aria-hidden="true" />
                          Ver aquí
                        </Button>
                      ) : null}
                      {embedEnabled && playing === tutorial.id ? (
                        <Button type="button" variant="outline" size="lg" onClick={() => setPlaying(null)}>
                          <X aria-hidden="true" />
                          Cerrar video
                        </Button>
                      ) : null}
                      <a
                        href={tutorialWatchUrl(tutorial)}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Ver en YouTube el tutorial ${tutorial.number}: ${tutorial.title} (se abre en otra pestaña)`}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-sm font-medium text-foreground transition-colors duration-150 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
                      >
                        Ver en YouTube
                        <ExternalLink className="size-3.5 text-muted-foreground" aria-hidden="true" />
                      </a>
                    </div>
                  </div>
                  {embedEnabled && playing === tutorial.id ? (
                    <TutorialPlayer tutorial={tutorial} />
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        ))
      ) : (
        <p className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
          Ningún tutorial coincide con «{query.trim()}». Prueba con otra palabra o{" "}
          <button type="button" className={LINK_CLASS} onClick={() => setQuery("")}>
            muestra todos
          </button>
          .
        </p>
      )}
    </div>
  );
}
