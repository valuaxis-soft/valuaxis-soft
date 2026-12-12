import type { Metadata } from "next";
import { PrivateFooter } from "@/features/legal/components/private-footer";
import { supportContact } from "@/features/support/support-contact";
import { env } from "@/lib/env";

export const metadata: Metadata = {
  title: "Avalúo",
};

/**
 * The editor needs a fixed-height shell: its panels scroll on their own and the
 * page must not. The container is exactly one viewport tall; content taller
 * than that (the creation form) scrolls inside it. Below it, always in sight,
 * one line with the legal links and support (the private layout leaves its
 * footer out here).
 */
export default function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-dvh flex-col">
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-none">{children}</div>
      <PrivateFooter contact={supportContact(env.SUPPORT_WHATSAPP)} variant="strip" />
    </div>
  );
}
