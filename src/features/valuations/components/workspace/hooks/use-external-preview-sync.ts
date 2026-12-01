import { useCallback, useEffect, useEffectEvent, useRef } from "react";
import { toast } from "sonner";

import {
  externalPreviewNavigation,
  getExternalPreviewChannelName,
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

export function readStoredExternalPreview(): boolean {
  try {
    return localStorage.getItem("valuoExternalPreview") === "1";
  } catch {
    return false;
  }
}

/**
 * "2 pantallas" preview: opens the popup window and keeps it in sync with the
 * editor over a BroadcastChannel while the split layout is external.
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

  const openExternalPreviewWindow = useCallback(() => {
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
      toast.error("No se pudo abrir la vista en 2 pantallas. Revisa el bloqueo de ventanas emergentes.");
      return;
    }

    externalPreviewWindowRef.current = openedWindow;
    openedWindow.focus();
    // Persist external preview active state so main can restore after F5
    try { localStorage.setItem("valuoExternalPreview", "1"); } catch {}
    postExternalPreviewState();
  }, [postExternalPreviewState, valuationId]);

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

  useEffect(() => {
    if (workspaceMode !== "split" || splitLayout !== "external") {
      externalPreviewChannelRef.current?.close();
      externalPreviewChannelRef.current = null;
      // Clear external preview flag if user explicitly left external mode; the
      // first render after a reload is not external yet and must keep it.
      if (wasExternalRef.current) {
        try { localStorage.removeItem("valuoExternalPreview"); } catch {}
      }
      wasExternalRef.current = false;
      return;
    }
    wasExternalRef.current = true;

    if (typeof BroadcastChannel === "undefined") {
      toast.error("Tu navegador no permite sincronizar la vista en 2 pantallas.");
      return;
    }

    const channel = new BroadcastChannel(externalPreviewChannelName);
    externalPreviewChannelRef.current = channel;
    channel.onmessage = (event: MessageEvent<ExternalPreviewMessage>) => {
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
  }, [externalPreviewChannelName, postExternalPreviewState, splitLayout, workspaceMode]);

  useEffect(() => {
    if (workspaceMode === "split" && splitLayout === "external") {
      openExternalPreviewWindow();
    }
  }, [openExternalPreviewWindow, splitLayout, workspaceMode]);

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
