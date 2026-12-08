"use client";

/**
 * Who signs, in the editor (video 8.16, 14:40): «Agregar → Firma» in every
 * block and subbloque, the concept that shows and chooses it, and the signers'
 * data found in «Vincular con…» and «Buscar texto».
 */
import { createContext, useContext, useState, type ReactNode } from "react";
import { PenLine, SquareSplitHorizontal } from "lucide-react";

import { Button } from "@/components/ui/button";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import type { Concept } from "@/features/valuations/model";
import {
  ALL_SIGNATURES,
  isJointSignature,
  printedSignatures,
  signatureConcept,
  signatureSignerOf,
} from "@/features/valuations/services/document-signers";
import type { ContainerAddress } from "@/features/valuations/services/structure-transfer";
import { emptySignature, printedSignatureLines, withSignatureIds, type ValuationSignature } from "@/features/valuations/services/valuation-signatures";
import { cn } from "@/lib/utils";
import { DisclosureChevron } from "@/components/ui/disclosure-chevron";

type DocumentSigners = {
  signatures: readonly ValuationSignature[];
  /** Adds the signatures of these signers (`ALL_SIGNATURES`: one concept for all), side by side at the end of the container. */
  addSignatures: (address: ContainerAddress, signers: string[]) => void;
  /** One concept per signer in place of one for all of them. */
  separate: (conceptId: string) => void;
  /** The concept follows this datum of a signer from now on. */
  linkDatum: (conceptId: string, key: string) => void;
  /** Opens «Firmas» of the carátula. */
  openSignatures: () => void;
};

const NO_SIGNERS: DocumentSigners = { signatures: [], addSignatures: () => undefined, separate: () => undefined, linkDatum: () => undefined, openSignatures: () => undefined };

const DocumentSignersContext = createContext<DocumentSigners>(NO_SIGNERS);

export function DocumentSignersProvider({ value, children }: { value: DocumentSigners; children?: ReactNode }) {
  return <DocumentSignersContext.Provider value={value}>{children}</DocumentSignersContext.Provider>;
}

export const useDocumentSigners = () => useContext(DocumentSignersContext);

const nameOf = (signature: ValuationSignature, index: number) => signature.name.trim() || `Firma ${index + 1} (sin nombre)`;

/** «Firma» of «Agregar»: whose signature, or all of them. */
export function AddSignatureItems({ address, readOnly, onAdded }: { address: ContainerAddress; readOnly: boolean; onAdded: () => void }) {
  const { signatures, addSignatures, openSignatures } = useDocumentSigners();
  const [open, setOpen] = useState(false);
  const list = withSignatureIds(signatures);
  const add = (signers: string[]) => {
    addSignatures(address, signers);
    onAdded();
  };
  return (
    <div className="flex flex-col">
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="h-10 justify-start text-sm"
        disabled={readOnly}
        aria-expanded={open}
        title="La línea para firmar, el nombre, la cédula, la especialidad y el cargo, como en la carátula"
        data-content-creation-signature=""
        onClick={() => setOpen((current) => !current)}
      >
        <DisclosureChevron open={open} />
        <PenLine data-icon="inline-start" />
        Firma
      </Button>
      {open ? (
        <div className="ml-3 flex flex-col gap-0.5 border-l pl-2" data-signature-choices="">
          {list.map((signature, index) => (
            <Button key={signature.id} type="button" size="sm" variant="ghost" className="h-auto flex-col items-start gap-0 whitespace-normal py-1.5 text-left text-sm" onClick={() => add([signature.id])}>
              <span>{nameOf(signature, index)}</span>
              <span className="text-xs text-muted-foreground">{signature.cedula.trim() ? `Cédula ${signature.cedula.trim()}` : "Sin cédula"}</span>
            </Button>
          ))}
          {list.length > 1 ? (
            <Button type="button" size="sm" variant="ghost" className="justify-start text-sm" onClick={() => add(list.map((signature) => signature.id))}>
              Todas, cada una por separado
            </Button>
          ) : null}
          {list.length === 0 ? (
            <Button type="button" size="sm" variant="ghost" className="justify-start text-sm" onClick={() => add([ALL_SIGNATURES])}>
              Las firmas de la carátula
            </Button>
          ) : null}
          <Button type="button" size="sm" variant="link" className="h-auto justify-start whitespace-normal py-1 text-left text-xs" onClick={openSignatures}>
            Agregar o corregir valuadores en la carátula
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/** A signature in the editor: whose it is, with what it prints under the line. */
export function SignatureConceptField({ concept, readOnly, onChange }: { concept: Concept; readOnly: boolean; onChange: (patch: Partial<Concept>) => void }) {
  const { signatures, separate, openSignatures } = useDocumentSigners();
  const list = withSignatureIds(signatures);
  const joint = isJointSignature(concept);
  const signer = joint ? ALL_SIGNATURES : signatureSignerOf(concept) ?? "";
  const printed = printedSignatures(concept, signatures);
  const missing = !joint && !list.some((signature) => signature.id === signer);
  return (
    <div className="grid min-w-0 gap-2 rounded-md border bg-background p-2 text-sm" data-signature-field="">
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-1.5 font-semibold"><PenLine className="size-3.5" aria-hidden="true" /> Firma</span>
        <NativeSelect
          aria-label="Quién firma"
          size="sm"
          className="w-full min-w-0 flex-1 basis-40"
          disabled={readOnly}
          value={missing ? "" : signer}
          onChange={(event) => {
            const { calculationKey, value } = signatureConcept(concept.id, event.target.value, signatures);
            onChange({ calculationKey, value });
          }}
        >
          {missing ? <NativeSelectOption value="" disabled>Elige quién firma</NativeSelectOption> : null}
          {list.map((signature, index) => <NativeSelectOption key={signature.id} value={signature.id}>{nameOf(signature, index)}</NativeSelectOption>)}
          <NativeSelectOption value={ALL_SIGNATURES}>Todas las firmas de la carátula</NativeSelectOption>
        </NativeSelect>
        {joint && list.length > 1 && !readOnly ? (
          <Button type="button" size="xs" variant="outline" title="Un concepto por valuador, para moverlos o eliminarlos por separado" onClick={() => separate(concept.id)}>
            <SquareSplitHorizontal data-icon="inline-start" />
            Separar firmas
          </Button>
        ) : null}
      </div>
      {missing ? (
        <p className="text-xs text-highlight-strong" role="status">Este valuador ya no está en las firmas de la carátula: elige otro o agrégalo. Mientras tanto no se imprime.</p>
      ) : (
        <div className="flex flex-wrap justify-center gap-4 text-center text-xs">
          {(printed.length ? printed : [emptySignature()]).map((signature, index) => (
            <div key={index} className="w-max min-w-32 max-w-full pt-5" data-signature-preview="">
              <div className="border-t border-foreground/50 pt-1">
                {printedSignatureLines(signature).map((line) => (
                  <p key={line.key} className={cn(line.kind !== "name" && "text-muted-foreground", line.kind === "role" && "uppercase", line.bold ? "font-semibold" : "font-normal")}>{line.text}</p>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
      {readOnly ? null : (
        <Button type="button" size="xs" variant="link" className="h-auto w-fit p-0 text-xs" title="Nombre, cédula, especialidad y cargo se corrigen en «Firmas», en la carátula" onClick={openSignatures}>Corregir en la carátula</Button>
      )}
    </div>
  );
}
