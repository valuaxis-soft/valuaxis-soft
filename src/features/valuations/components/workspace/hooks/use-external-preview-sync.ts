import { useCallback, useEffect, useEffectEvent, useRef } from "react";
import { toast } from "sonner";

import {
  externalPreviewNavigation,
  externalPreviewOnArrival,
  getExternalPreviewChannelName,
  PREVIEW_WINDOW_ANSWER_MS,
  PREVIEW_WINDOW_FEATURES,
  previewWindowName,
  previewWindowUrl,
  type ExternalPreviewMessage,
  type ExternalPreviewPayload,
} from "@/features/valuations/components/workspace/external-preview-sync";
import type {
  SplitLayout,
  WorkspaceMode,
} from "@/features/valuations/components/workspace/valuation-workspace-layout";

const OFFER_TOAST_ID = "external-preview-offer";

export function readStoredExternalPreview(): boolean {
  try {
    return localStorage.getItem("valuoExternalPreview") === "1";
  } catch {
    return false;
  }
}

/**
 * "2 pantallas" preview: opens the popup window and keeps it in sync with the
 * editor over a BroadcastChannel, also after the editor shows another layout
 * while the window is still open.
 */
export function useExternalPreviewSync({
  onNavigate,
  payload: externalPreviewPayload,
  splitLayout,
  valuationId,
  workspaceMode,
}: {
  /** The window asked for the previous or next section: the preview browses there, the window follows. */
  onNavigate?: (direction: -1 | 1, from?: string) => void;
  payload: ExternalPreviewPayload;
  splitLayout: SplitLayout;
  valuationId: string | null;
  workspaceMode: WorkspaceMode;
}) {
  const externalPreviewChannelRef = useRef<BroadcastChannel | null>(null);
  const externalPreviewPayloadRef = useRef<ExternalPreviewPayload | null>(null);
  const externalPreviewChangedAtRef = useRef(0);
  // Which editor tab this is, and when the appraiser was last in it: with the valuation open in two, the window shows that one.
  const editorIdRef = useRef<string | null>(null);
  const activeAtRef = useRef(0);
  const externalPreviewWindowRef = useRef<Window | null>(null);
  // A preview window of this valuation answered (one left open across a reload shows this editor without reopening).
  const windowAnsweredRef = useRef(false);
  // Whether the layout was external, so leaving it (not a reload) clears the stored choice.
  const wasExternalRef = useRef(false);
  const externalPreviewChannelName = getExternalPreviewChannelName(valuationId);
  const navigate = useEffectEvent((direction: -1 | 1, from?: string) => onNavigate?.(direction, from));

  const postExternalPreviewState = useCallback(() => {
    const payload = externalPreviewPayloadRef.current;
    if (!payload) return;
    editorIdRef.current ??= crypto.randomUUID();

    externalPreviewChannelRef.current?.postMessage({
      type: "preview-state",
      payload,
      changedAt: externalPreviewChangedAtRef.current,
      editorId: editorIdRef.current,
      activeAt: activeAtRef.current,
    } satisfies ExternalPreviewMessage);
  }, []);

  // The one-click offer opens the window through the latest `openExternalPreviewWindow`.
  const openRef = useRef<(options?: { automatic?: boolean }) => void>(() => undefined);
  const offerToOpen = useCallback(() => {
    toast("La vista en 2 pantallas está lista", {
      id: OFFER_TOAST_ID,
      description: "Tu navegador abre la segunda pantalla solo con un clic.",
      duration: Infinity,
      action: { label: "Abrir la segunda pantalla", onClick: () => openRef.current() },
    });
  }, []);

  const openExternalPreviewWindow = useCallback((options: { automatic?: boolean } = {}) => {
    if (typeof window === "undefined") return;

    const existingWindow = externalPreviewWindowRef.current;
    if (existingWindow && !existingWindow.closed) {
      existingWindow.focus();
      // Chosen again after another layout: a reload restores it as well.
      try { localStorage.setItem("valuoExternalPreview", "1"); } catch {}
      postExternalPreviewState();
      return;
    }

    const openedWindow = window.open(previewWindowUrl(valuationId), previewWindowName(valuationId), PREVIEW_WINDOW_FEATURES);

    if (!openedWindow) {
      // Not opened from a click, the browser keeps it closed: that is no error, one click opens it.
      if (options.automatic) offerToOpen();
      else toast.error("No se pudo abrir la vista en 2 pantallas. Revisa el bloqueo de ventanas emergentes.");
      return;
    }
    toast.dismiss(OFFER_TOAST_ID);

    externalPreviewWindowRef.current = openedWindow;
    openedWindow.focus();
    // Persist external preview active state so main can restore after F5
    try { localStorage.setItem("valuoExternalPreview", "1"); } catch {}
    postExternalPreviewState();
  }, [offerToOpen, postExternalPreviewState, valuationId]);
  useEffect(() => {
    openRef.current = openExternalPreviewWindow;
  }, [openExternalPreviewWindow]);

  // Before the first state is sent: a tab opened (or reloaded) in front is the one the appraiser is in.
  useEffect(() => {
    if (document.hasFocus()) activeAtRef.current = Date.now();
    const here = () => { activeAtRef.current = Date.now(); };
    const back = () => {
      here();
      postExternalPreviewState();
    };
    window.addEventListener("focus", back);
    document.addEventListener("pointerdown", here, true);
    document.addEventListener("keydown", here, true);
    return () => {
      window.removeEventListener("focus", back);
      document.removeEventListener("pointerdown", here, true);
      document.removeEventListener("keydown", here, true);
    };
  }, [postExternalPreviewState]);

  useEffect(() => {
    externalPreviewPayloadRef.current = externalPreviewPayload;
    externalPreviewChangedAtRef.current = Date.now();
    postExternalPreviewState();
  }, [externalPreviewPayload, postExternalPreviewState]);

  // Leaving «2 pantallas» on purpose (not a reload) clears the stored choice.
  useEffect(() => {
    if (workspaceMode === "split" && splitLayout === "external") {
      wasExternalRef.current = true;
      if (typeof BroadcastChannel === "undefined") toast.error("Tu navegador no permite sincronizar la vista en 2 pantallas.");
      return;
    }
    if (wasExternalRef.current) {
      try { localStorage.removeItem("valuoExternalPreview"); } catch {}
    }
    wasExternalRef.current = false;
  }, [splitLayout, workspaceMode]);

  /*
   * The channel stays open whatever the layout shown: a preview window left
   * open after going back to the editor alone kept the last state and did not
   * turn its pages (videos 9.7, 16:39, and 9.11, 00:55: «no está
   * actualizada»). With no window listening, a message reaches nobody.
   */
  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;

    const channel = new BroadcastChannel(externalPreviewChannelName);
    externalPreviewChannelRef.current = channel;
    channel.onmessage = (event: MessageEvent<ExternalPreviewMessage>) => {
      if (event.data?.type === "preview-ready") windowAnsweredRef.current = true;
      if (event.data?.type === "preview-ready" || event.data?.type === "main-ready") {
        postExternalPreviewState();
      }
      const asked = externalPreviewNavigation(event.data, editorIdRef.current ?? undefined);
      if (asked) navigate(asked.direction, asked.from);
    };

    // Announce main is ready so external popup can request state after F5
    channel.postMessage({ type: "main-ready" } satisfies ExternalPreviewMessage);
    postExternalPreviewState();

    return () => {
      channel.close();
      if (externalPreviewChannelRef.current === channel) {
        externalPreviewChannelRef.current = null;
      }
    };
  }, [externalPreviewChannelName, postExternalPreviewState]);

  /*
   * «2 pantallas» shown without its window: remembered from before (a reload,
   * the editor opened again) or the layout chosen again with another button.
   * A window still open answers and shows this editor; else it is opened only
   * while the browser allows it (just after a click), and otherwise the
   * editor offers to open it with one click: a browser opens no window by
   * itself, and the red «Revisa el bloqueo de ventanas emergentes» after every
   * reload was a false alarm (QA of 16 Dec 2026).
   */
  useEffect(() => {
    if (workspaceMode !== "split" || splitLayout !== "external") return;
    const opened = externalPreviewWindowRef.current;
    if (opened && !opened.closed) return;
    const timer = window.setTimeout(() => {
      const next = externalPreviewOnArrival({ windowAnswered: windowAnsweredRef.current, userActivated: navigator.userActivation?.isActive ?? false });
      if (next === "open") openExternalPreviewWindow({ automatic: true });
      else if (next === "offer") offerToOpen();
    }, PREVIEW_WINDOW_ANSWER_MS);
    return () => {
      window.clearTimeout(timer);
      toast.dismiss(OFFER_TOAST_ID);
    };
  }, [offerToOpen, openExternalPreviewWindow, splitLayout, workspaceMode]);

  // Closing the editor tab closes its preview window too, whatever the layout
  // shown: the window waits a moment for an editor to answer, so a reload keeps it.
  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const announceClosed = () => {
      const channel = new BroadcastChannel(externalPreviewChannelName);
      channel.postMessage({ type: "main-closed", ...(editorIdRef.current ? { editorId: editorIdRef.current } : {}) } satisfies ExternalPreviewMessage);
      channel.close();
    };
    window.addEventListener("pagehide", announceClosed);
    return () => window.removeEventListener("pagehide", announceClosed);
  }, [externalPreviewChannelName]);

  useEffect(() => {
    if (workspaceMode !== "split" || splitLayout !== "external") return;

    const timer = window.setInterval(() => {
      const externalWindow = externalPreviewWindowRef.current;
      if (externalWindow?.closed) {
        externalPreviewWindowRef.current = null;
        try { localStorage.removeItem("valuoExternalPreview"); } catch {}
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, [splitLayout, workspaceMode]);

  return { openExternalPreviewWindow };
}
