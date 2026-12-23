"use client";

import { createContext, useContext, useEffect, type ReactNode } from "react";
import { toast } from "sonner";

import { usePrintVersion } from "@/features/valuations/components/print-version-context";
import { UNACCREDITED_NOTICE_TITLE, unaccreditedNoticeText } from "../accreditation-notice";

/** Where the editor remembers, for this browser tab, that the reminder was already shown. */
export const UNACCREDITED_REMINDER_KEY = "valuaxis:recordatorio-sin-validez";

/**
 * What the reminder says. The notice itself prints in the preview and the report (Términos 4.2);
 * on screen the client asked for no fixed banner over the editor (22 Dec 2026), only a reminder.
 */
export function unaccreditedReminderText(issuerIsCurrentUser: boolean) {
  return {
    title: UNACCREDITED_NOTICE_TITLE,
    description: issuerIsCurrentUser
      ? "Mientras no acredites una cédula de especialidad, maestría o doctorado en valuación, la vista previa y el reporte llevan este aviso; no se puede quitar ni ocultar."
      : "El responsable de este avalúo no ha acreditado una cédula de especialidad, maestría o doctorado en valuación: la vista previa y el reporte llevan este aviso hasta que lo haga.",
    action: issuerIsCurrentUser ? "Acreditar mi cédula" : "Ver Mi cuenta",
  };
}

/**
 * In the editor: a reminder that pops up once per browser tab while the issuer is not accredited,
 * and closes on its own or with its button. Nothing stays fixed over the editor.
 */
export function UnaccreditedEditorReminder({ issuerIsCurrentUser }: { issuerIsCurrentUser: boolean }) {
  useEffect(() => {
    try {
      if (window.sessionStorage.getItem(UNACCREDITED_REMINDER_KEY)) return;
      window.sessionStorage.setItem(UNACCREDITED_REMINDER_KEY, "1");
    } catch {
      // Storage blocked: show it anyway.
    }
    const text = unaccreditedReminderText(issuerIsCurrentUser);
    const id = toast.warning(text.title, {
      description: text.description,
      duration: 12_000,
      closeButton: true,
      action: { label: text.action, onClick: () => window.location.assign("/cuenta#acreditacion") },
    });
    return () => {
      toast.dismiss(id);
    };
  }, [issuerIsCurrentUser]);
  return null;
}

const UnaccreditedNoticeContext = createContext(false);

/** Whether the document drawn inside prints "DOCUMENTO SIN VALIDEZ OFICIAL". Decided on the server. */
export function UnaccreditedNoticeProvider({ show, children }: { show: boolean; children: ReactNode }) {
  return <UnaccreditedNoticeContext.Provider value={show}>{children}</UnaccreditedNoticeContext.Provider>;
}

export function useUnaccreditedNotice() {
  return useContext(UnaccreditedNoticeContext);
}

/**
 * The notice as the documents print it: bold, black, in a black frame. It is
 * not content of the valuation, so the editor can neither change nor hide it.
 * Its words are those of the print rules of the document (a concluded one
 * keeps the ones it was concluded with).
 */
export function UnaccreditedNotice({ location }: { location: string }) {
  const notice = unaccreditedNoticeText(usePrintVersion());
  return (
    <section
      data-unaccredited-notice={location}
      className="my-1 break-inside-avoid border-2 border-black bg-white px-3 py-2 text-justify font-bold text-black [-webkit-print-color-adjust:exact] [print-color-adjust:exact]"
    >
      <p className="text-center text-[12px] leading-tight">{notice.title}</p>
      <p className="mt-1 text-[10.5px] leading-snug">{notice.body}</p>
    </section>
  );
}
