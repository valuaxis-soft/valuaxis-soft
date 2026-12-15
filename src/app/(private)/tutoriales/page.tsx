import type { Metadata } from "next";
import { ExternalLink } from "lucide-react";
import { DashboardHeader } from "@/features/dashboard/components/header";
import { PageContainer, PageHeader } from "@/features/dashboard/components/page-header";
import { TutorialLibrary } from "@/features/tutorials/components/tutorial-library";
import { TUTORIALS_CHANNEL_URL, TUTORIALS_HREF, TUTORIALS_PLAYLIST_URL, tutorialsEmbedEnabled } from "@/features/tutorials/tutorial-catalog";
import { env } from "@/lib/env";
import { requireSession } from "@/security/guards/require-session";

export const metadata: Metadata = { title: "Tutoriales" };

const ACTION_CLASS =
  "inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-sm font-medium text-foreground transition-colors duration-150 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50";

/**
 * «Tutoriales»: the official videos of the Provider's YouTube channel, by
 * topic, each with its link to YouTube. Any role. The player inside the page
 * is off unless TUTORIALS_EMBED_ENABLED says otherwise (docs/LEGAL.md, «Tutoriales»).
 */
export default async function TutorialsPage() {
  const user = await requireSession(TUTORIALS_HREF);

  return (
    <div className="min-h-dvh bg-background">
      <DashboardHeader user={user} />
      <PageContainer width="narrow">
        <PageHeader
          title="Tutoriales"
          description="Los videos oficiales de Valuaxis Soft, paso a paso: elige el tema que necesitas."
          actions={
            <>
              <a className={ACTION_CLASS} href={TUTORIALS_PLAYLIST_URL} target="_blank" rel="noopener noreferrer">
                Lista completa
                <ExternalLink className="size-3.5 text-muted-foreground" aria-hidden="true" />
              </a>
              <a className={ACTION_CLASS} href={TUTORIALS_CHANNEL_URL} target="_blank" rel="noopener noreferrer">
                Canal de YouTube
                <ExternalLink className="size-3.5 text-muted-foreground" aria-hidden="true" />
              </a>
            </>
          }
        />
        <TutorialLibrary embedEnabled={tutorialsEmbedEnabled(env.TUTORIALS_EMBED_ENABLED)} />
      </PageContainer>
    </div>
  );
}
