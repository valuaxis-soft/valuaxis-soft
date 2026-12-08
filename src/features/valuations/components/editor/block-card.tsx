"use client";

import type { ComponentProps, CSSProperties, ReactNode, RefObject } from "react";
import {
  BlockEditorCard,
  BlockEditorContent,
  BlockEditorHeader,
} from "./section-editor";
import type { SurfaceTone } from "./surface-tone";
import { StructuralActions, type StructuralActionLocks } from "./structural-actions";
import { BlockPageOrientationProvider } from "./table-page-fit-notice";
import type { ConceptPresentation } from "@/features/valuations/services/concept-presentation";
import type { PageBreakMode, PageOrientation } from "@/features/valuations/services/document-structure";

type BlockCardProps = {
  // Card shell
  blockId?: string;
  cardRef: (node: HTMLElement | null) => void;
  style?: CSSProperties;
  className?: string;
  /** Its tone among the alternating surfaces: white or soft blue by its place in the section. */
  tone?: SurfaceTone;

  // Header
  badge?: ReactNode;
  dragHandle?: ReactNode;
  title: ReactNode;
  titleEdit?: ComponentProps<typeof BlockEditorHeader>["titleEdit"];

  // Structural actions (passed to StructuralActions)
  structuralActions?: {
    conceptPresentation?: ConceptPresentation;
    disabled?: boolean;
    itemLabel: string;
    locks?: StructuralActionLocks;
    move?: {
      canMoveDown: boolean;
      canMoveUp: boolean;
      onMoveDown: () => void;
      onMoveUp: () => void;
    };
    onConceptPresentationChange?: (next: ConceptPresentation | undefined) => void;
    onResetConceptPresentations?: () => void;
    visibility?: {
      onChange: (visible: boolean) => void;
      visible: boolean;
    };
    pageBreak?: {
      onChange: (value: PageBreakMode) => void;
      value: PageBreakMode;
    };
    pageOrientation?: {
      onChange: (value: PageOrientation) => void;
      value: PageOrientation;
    };
    deleteAction?: {
      onDelete: () => void;
      size?: "icon" | "icon-sm";
    };
  };

  /** Actions of the editor's own shown before the structural ones (copy, move). */
  extraActions?: ReactNode;
  /** The right-click menu of the title, with the block's actions. */
  titleContextMenu?: (controls: { titleRef: RefObject<HTMLInputElement | null> }) => ReactNode;

  // Content
  children?: ReactNode;
};

export function BlockCard({
  blockId,
  cardRef,
  style,
  className,
  tone,
  badge,
  dragHandle,
  title,
  titleEdit,
  structuralActions,
  extraActions,
  titleContextMenu,
  children,
}: BlockCardProps) {
  return (
    <BlockEditorCard
      blockId={blockId}
      cardRef={cardRef}
      style={style}
      className={className}
      tone={tone}
    >
      <BlockEditorHeader
        badge={badge}
        dragHandle={dragHandle}
        title={title}
        titleEdit={titleEdit}
        titleContextMenu={titleContextMenu}
      >
        {extraActions}
        {structuralActions ? (
          <StructuralActions
            conceptPresentation={structuralActions.conceptPresentation}
            disabled={structuralActions.disabled}
            itemLabel={structuralActions.itemLabel}
            locks={structuralActions.locks}
            onConceptPresentationChange={structuralActions.onConceptPresentationChange}
            onResetConceptPresentations={structuralActions.onResetConceptPresentations}
            move={structuralActions.move}
            visibility={structuralActions.visibility}
            pageBreak={structuralActions.pageBreak}
            pageOrientation={structuralActions.pageOrientation}
            deleteAction={structuralActions.deleteAction}
          />
        ) : null}
      </BlockEditorHeader>
      <BlockEditorContent>
        {/* A table too wide for the page offers to lay this block on its side. */}
        <BlockPageOrientationProvider value={structuralActions?.pageOrientation}>
          {children}
        </BlockPageOrientationProvider>
      </BlockEditorContent>
    </BlockEditorCard>
  );
}
