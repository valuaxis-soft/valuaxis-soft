"use client";

import { useState, type ChangeEvent, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

import { Columns3, MapPinned, Plus, Rows3, Sigma, SquareCheckBig } from "lucide-react";

import type { NewTableKind } from "../workspace/model/content-factories";
import type { ContainerAddress } from "@/features/valuations/services/structure-transfer";
import { CloseAddMenuContext } from "./add-menu-context";
import { AddSignatureItems } from "./document-signers-context";
import type { EditorCapabilities } from "./editor-capabilities";
import { openNextFormula } from "./formula-concept-field";
import { UploadButton } from "./image-upload-control";
import { ImageRightsNotice } from "../legal-notice";
import { usePopoverDragGuard } from "./popover-drag-guard";
import { DOCUMENT_IMAGE_ACCEPT } from "@/features/valuations/services/document-image-upload";
import { filesAsChangeEvent } from "@/features/files/clipboard-image";
import { PasteImageButton } from "@/features/files/components/paste-image-button";

export function ContentCreationControl({
  capabilities,
  conceptControl,
  croquisLock,
  lock,
  onAddCroquis,
  onAddFormula,
  onAddImage,
  onAddTable,
  readOnly,
  signatureAddress,
}: {
  capabilities: {
    concepts?: boolean;
    images?: boolean;
    tables?: boolean;
  };
  conceptControl?: ReactNode;
  /** Why a croquis cannot go here (Datos generales): the option stays, disabled, and says so. */
  croquisLock?: string | null;
  /** Why nothing can be added here: the button stays, disabled, and says so. */
  lock?: string;
  /** «Croquis de localización»: opens the croquis generator for this block or subbloque (V5.7-01). */
  onAddCroquis?: () => void;
  /** «Fórmula»: one to show, set as in a book; it does not calculate (video 9.2). */
  onAddFormula?: () => void;
  onAddImage?: (event: ChangeEvent<HTMLInputElement>) => void;
  onAddTable?: (kind?: NewTableKind) => void;
  readOnly: boolean;
  /** «Firma»: the block or subbloque a signature is added to; absent, it is not offered. */
  signatureAddress?: ContainerAddress;
}) {
  const [open, setOpen] = useState(false);
  const keepOpen = usePopoverDragGuard();
  const canAddConcept = Boolean(capabilities.concepts && conceptControl);
  const canAddImage = Boolean(capabilities.images && onAddImage);
  const canAddTable = Boolean(capabilities.tables && onAddTable);

  if (lock || (!canAddConcept && !canAddImage && !canAddTable)) {
    return (
      <Button type="button" size="sm" variant="outline" disabled title={lock ?? "Aquí no se agrega contenido."} data-structural-action="add">
        <Plus data-icon="inline-start" />
        Agregar
      </Button>
    );
  }

  return (
    // Its "Concepto" opens inside it: a text selected there and let go outside keeps both open.
    <Popover
      open={open}
      onOpenChange={(next, details) => {
        if (keepOpen(next, details)) return;
        setOpen(next);
      }}
    >
      <PopoverTrigger
        render={
          <Button type="button" size="sm" variant="outline" disabled={readOnly} data-structural-action="add">
            <Plus data-icon="inline-start" />
            Agregar
          </Button>
        }
      />
      <PopoverContent align="start" className="w-64 p-2" data-content-creation="">
        {/* Larger than a menu: the options are read at a glance. */}
        <CloseAddMenuContext.Provider value={() => setOpen(false)}>
        <div className="flex flex-col gap-1">
          {canAddConcept ? conceptControl : null}
          {canAddConcept && onAddFormula ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-10 justify-start text-sm"
              disabled={readOnly}
              title="Una fórmula para mostrar, con fracciones, potencias y corchetes; no calcula"
              data-content-creation-formula=""
              onClick={() => {
                setOpen(false);
                openNextFormula();
                onAddFormula();
              }}
            >
              <Sigma data-icon="inline-start" />
              Fórmula
            </Button>
          ) : null}
          {canAddConcept && signatureAddress ? <AddSignatureItems address={signatureAddress} readOnly={readOnly} onAdded={() => setOpen(false)} /> : null}
          {canAddImage && onAddImage ? (
            <UploadButton
              // Several photos at once (an annex of ten): each becomes its own image, in order.
              accept={DOCUMENT_IMAGE_ACCEPT}
              multiple
              label="Imágenes"
              variant="ghost"
              className="h-10 w-full justify-start text-sm"
              disabled={readOnly}
              onChange={onAddImage}
            />
          ) : null}
          {canAddImage && onAddImage ? (
            // The image just copied (a screenshot, a photo of a page), without saving it as a file first.
            <PasteImageButton
              baseName="imagen"
              multiple
              label="Pegar imagen"
              variant="ghost"
              className="w-full justify-start"
              disabled={readOnly}
              onFiles={(files) => onAddImage(filesAsChangeEvent(files))}
            />
          ) : null}
          {canAddImage && onAddImage && !readOnly ? <ImageRightsNotice className="px-2 py-1" /> : null}
          {canAddImage && onAddCroquis ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-10 justify-start text-sm"
              disabled={readOnly || Boolean(croquisLock)}
              title={croquisLock ?? "Abre el generador de croquis y coloca el croquis aquí"}
              data-content-creation-croquis=""
              onClick={() => {
                setOpen(false);
                onAddCroquis();
              }}
            >
              <MapPinned data-icon="inline-start" />
              Croquis de localización
            </Button>
          ) : null}
          {canAddTable && onAddTable ? (
            <>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-10 justify-start text-sm"
                disabled={readOnly}
                onClick={() => onAddTable()}
              >
                <Columns3 data-icon="inline-start" />
                Tabla
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-10 justify-start text-sm"
                disabled={readOnly}
                title="Recuadro de valores: renglones con su dato, fórmula o vínculo, con marco y sombreado"
                onClick={() => {
                  setOpen(false);
                  onAddTable("boxes");
                }}
                data-content-creation-boxes=""
              >
                <SquareCheckBig data-icon="inline-start" />
                Recuadro de valores
              </Button>
            </>
          ) : null}
        </div>
        </CloseAddMenuContext.Provider>
      </PopoverContent>
    </Popover>
  );
}

/** "Agregar" and "Subbloque" of a Block, in every Block: where one does not apply it is disabled and says why. */
export function ActionStrip({
  capabilities,
  conceptControl,
  croquisLock,
  locks = {},
  onAddCroquis,
  onAddFormula,
  onAddImage,
  onAddApartado,
  onAddTable,
  readOnly,
  signatureAddress,
  subBlockLabel,
}: {
  capabilities: Pick<EditorCapabilities, "apartados" | "concepts" | "images" | "tables">;
  conceptControl: ReactNode;
  croquisLock?: string | null;
  locks?: { add?: string; subblock?: string };
  onAddCroquis?: () => void;
  onAddFormula?: () => void;
  onAddImage: (event: ChangeEvent<HTMLInputElement>) => void;
  onAddApartado: () => void;
  onAddTable: (kind?: NewTableKind) => void;
  readOnly: boolean;
  signatureAddress?: ContainerAddress;
  subBlockLabel: string;
}) {
  const subblockLock = locks.subblock ?? (capabilities.apartados ? undefined : "Este bloque no lleva subbloques.");
  return (
    <div className="flex flex-wrap gap-2" data-block-action-strip>
      <ContentCreationControl
        capabilities={capabilities}
        conceptControl={conceptControl}
        lock={locks.add}
        signatureAddress={signatureAddress}
        croquisLock={croquisLock}
        onAddCroquis={onAddCroquis}
        onAddFormula={onAddFormula}
        readOnly={readOnly}
        onAddImage={onAddImage}
        onAddTable={onAddTable}
      />
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={readOnly || Boolean(subblockLock)}
        title={subblockLock}
        data-structural-action="subblock"
        onClick={onAddApartado}
      >
        <Rows3 />
        {subBlockLabel}
      </Button>
    </div>
  );
}