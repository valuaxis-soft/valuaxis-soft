"use client";

import { ImageIcon } from "lucide-react";

import { cn } from "@/lib/utils";


import type { Block, CaratulaFormData, PrincipalCoverImage } from "../model";
import type { ValuationMeta } from "../model";
import { DocumentFormula } from "./document-formula";
import { DocumentConceptValue } from "./document-concept-value";
import { ImageCaptionLine } from "./document-image";
import { printedImageCaptions } from "@/features/valuations/services/image-captions";
import { conceptSpacingStyle } from "./document-paragraph";
import { formatConceptTitleWithColon } from "@/features/valuations/services/concept-title";
import { printedCoverLines, shownCoverImage } from "@/features/valuations/services/cover-lines";
import { isConclusionNarrativeConcept } from "@/features/valuations/services/caratula-blocks";
import { printedSignatureLines, type PrintedSignatureLine, type ValuationSignature } from "@/features/valuations/services/valuation-signatures";
import { UNAVAILABLE_IMAGE_TEXT } from "@/features/valuations/services/missing-images";
import { formatNumericValue } from "@/features/valuations/services/concept-value-format";
import { coverImageLayout, normalizeCoverImageSize } from "@/features/valuations/services/cover-image-focus";
import { appraisedGoodWording } from "@/features/valuations/services/appraised-good-wording";
import { titlePrints, type BlockTitleStyle } from "@/features/valuations/services/block-title";
import { ISSUED_AI_TOOLS_LEGEND } from "@/features/valuations/services/ai-tools-legend";
import { printsWith } from "@/features/valuations/services/print-version";
import { useDocumentTheme } from "./document-theme";
import { usePagePresentation } from "./page-presentation-context";
import { usePrintVersion } from "./print-version-context";

// Module 1: Cover (title, location, principal image)
export function CaratulaCoverModule({
  caratula,
  meta,
  principalImage: storedImage,
  headerBlock,
}: {
  caratula: CaratulaFormData;
  meta: ValuationMeta;
  principalImage: PrincipalCoverImage | null;
  /** The company header block: it keeps the appraiser's own lines under the location. */
  headerBlock?: Block;
}) {
  const lines = printedCoverLines(headerBlock);
  const principalImage = shownCoverImage(storedImage, headerBlock?.coverImageRemoved);
  // Taken out by the appraiser it leaves no frame; one he has not given yet prints as pending.
  const takenOut = !principalImage && Boolean(headerBlock?.coverImageRemoved);
  const captions = { captions: takenOut ? [] : headerBlock?.coverImageCaptions ?? [] };
  const wording = appraisedGoodWording(meta.propertyKind);
  const size = normalizeCoverImageSize(caratula.tamanoImagenPrincipal);
  const coverLayout = coverImageLayout(caratula.enfoqueImagenPrincipal, size);
  // The title prints as the appraiser wrote it (video 9.7, 00:11); one concluded before, in capitals.
  const asWritten = printsWith(usePrintVersion(), 5);
  return (
    <>
      <section className="text-center">
        <h1 className={cn("text-base font-black leading-tight text-slate-700", !asWritten && "uppercase")} data-cover-title>
          {caratula.tituloInmueble || wording.pendingTitle}
        </h1>
        <p className="text-sm font-semibold leading-tight text-slate-600">{meta.location || "Ubicación pendiente"}</p>
        {lines.map((row) => (
          <div className="flex flex-wrap justify-center gap-x-6" key={row[0].id} data-cover-line>
            {row.map((concept) => (concept.formulaDisplay ? (
              <div className="w-full min-w-0" key={concept.id} style={conceptSpacingStyle(concept)}><DocumentFormula source={concept.value} display={concept.formulaDisplay} /></div>
            ) : (
              <p className="min-w-0 whitespace-pre-wrap break-words text-[11px] leading-snug text-slate-700" key={concept.id} style={conceptSpacingStyle(concept)}>
                {concept.type !== "paragraph" && concept.label.trim() ? <strong>{formatConceptTitleWithColon(concept.label)} </strong> : null}
                <DocumentConceptValue concept={concept} />
              </p>
            )))}
          </div>
        ))}
      </section>

      {printedImageCaptions(captions, "top").map((caption) => <ImageCaptionLine as="p" caption={caption} key={caption.id} />)}
      {takenOut ? null : principalImage?.url ? (
        // The box follows the image: white, with nothing showing around it, and
        // as tall as the image, so a smaller image lets the page below move up.
        <figure
          className="mx-auto mt-0.5 overflow-hidden bg-white"
          style={coverLayout.box}
          data-cover-image-fit={size.fit}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            className="mx-auto block"
            // The cover box crops the image, or shows it whole; the appraiser chooses the part in view and its size.
            style={coverLayout.image}
            src={principalImage.url}
            alt={wording.coverImageAlt}
          />
        </figure>
      ) : (
        <figure className="mt-0.5 overflow-hidden bg-slate-100 [-webkit-print-color-adjust:exact] [print-color-adjust:exact]">
          <div className="flex h-[294px] flex-col items-center justify-center gap-2 text-slate-400">
            <ImageIcon className="size-10" />
            <span className="text-xs font-medium uppercase tracking-wide">{principalImage ? UNAVAILABLE_IMAGE_TEXT : "Imagen principal pendiente"}</span>
          </div>
        </figure>
      )}
      {printedImageCaptions(captions, "bottom").map((caption) => <ImageCaptionLine as="p" caption={caption} key={caption.id} below />)}
    </>
  );
}

/** «Títulos de las secciones»: the bar of the strong colour, or its letters on white inside a thin frame. */
const CARATULA_HEADING_CLASS = {
  filled: "border border-[var(--caratula-dark-blue,#00285A)] bg-[var(--caratula-dark-blue,#00285A)] text-[color:var(--doc-on-strong,#fff)] [-webkit-print-color-adjust:exact] [print-color-adjust:exact]",
  outline: "border border-[var(--caratula-dark-blue,#00285A)] bg-white text-[color:var(--caratula-dark-blue,#00285A)]",
} as const;

/**
 * The title of a block of the carátula: its own blocks, the assumptions and the
 * conclusion print it alike (videos 5.2 and 5.6: "DATOS DEL BIEN" was missing),
 * as the titles of every other section: the bar of the strong colour, or its
 * letters inside a thin frame when «Títulos de las secciones» says so (24 Nov
 * 2026: «CONCLUSIÓN» printed hollow while every other title was filled). An
 * empty title, or one with «Imprimir título» off, prints nothing. A block with
 * its own «Estilo del título» prints it in that style.
 */
export function CaratulaBlockHeading({ title, hidden = false, titleStyle }: { title: string; hidden?: boolean; titleStyle?: BlockTitleStyle }) {
  const { titleBars: documentStyle } = usePagePresentation();
  const theme = useDocumentTheme();
  if (!titlePrints({ title, titleHidden: hidden })) return null;
  if (titleStyle === "subblock") return <h3 className={theme.apartadoTitle} data-title-style="subblock" data-caratula-block-title>{title}</h3>;
  const titleBars = titleStyle ?? documentStyle;
  return (
    <h2 className={`px-2 py-0.5 text-center text-[12px] font-black uppercase leading-tight ${CARATULA_HEADING_CLASS[titleBars]}`} data-title-style={titleBars} data-caratula-block-title>
      {title}
    </h2>
  );
}

/**
 * «CONCLUSIÓN» as the carátula's Excel prints it (video 8.16, 00:00–00:35):
 * a subbloque's title, as «CARACTERÍSTICAS» and «DATOS DEL AVALÚO» there,
 * letters with their rule and no fill. A carátula concluded before keeps its
 * bar, and the appraiser may choose another style (video 9.1, 06:24).
 */
function CaratulaConclusionHeading({ title, hidden, titleStyle }: { title: string; hidden?: boolean; titleStyle?: BlockTitleStyle }) {
  const automatic = printsWith(usePrintVersion(), 2) ? "subblock" : undefined;
  return <CaratulaBlockHeading title={title} hidden={hidden} titleStyle={titleStyle ?? automatic} />;
}

/**
 * The concluded value in its box, as the carátula prints it and the
 * conclusion repeats it (24 Nov 2026: «replicarlo en la conclusión»): its
 * title, the amount large and the amount in words under it, on the tint of
 * the palette inside the strong colour's frame.
 */
export function ConcludedValueBox({ title, amount, words }: { title: string; amount: string; words: string }) {
  return (
    <div className="border-2 border-[var(--caratula-blue)] bg-[var(--doc-zebra-strong,#E2E8F0CC)] px-4 py-1.5 text-center [-webkit-print-color-adjust:exact] [print-color-adjust:exact]" data-concluded-value-box>
      <h3 className="text-sm font-black uppercase leading-tight text-[var(--caratula-blue)]" data-concluded-value-label>{title}</h3>
      <p className="pt-1 text-3xl font-medium leading-tight tabular-nums text-[var(--caratula-blue)]" data-concluded-value-amount>{amount}</p>
      {words ? <p className="pt-1 text-sm font-medium uppercase leading-tight text-slate-600" data-concluded-value-words>{words}</p> : null}
    </div>
  );
}

/** "CONCLUSION", as the template names it, prints with its accent. */
function conclusionTitle(title: string) {
  return title.trim().toUpperCase() === "CONCLUSION" ? "CONCLUSIÓN" : title;
}

// Module 2: Assumptions (long text blocks)
export function CaratulaAssumptionsModule({
  blocks,
}: {
  blocks: Block[];
}) {
  if (!blocks.length) return null;

  return (
    <>
      {blocks.map((block) => (
        <section className="mt-3" key={block.id}>
          <CaratulaBlockHeading title={block.title} hidden={block.titleHidden} titleStyle={block.titleStyle} />
          <div className="min-h-8 space-y-1 pt-1 text-justify text-[10.5px] leading-snug text-slate-700">
            {block.concepts.map((concept) => (
              <p className="whitespace-pre-wrap" key={concept.id}>
                <DocumentConceptValue concept={concept} fallback="—" />
              </p>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}

// Module 3: Conclusion (valor comercial, firma)
export function CaratulaConclusionModule({
  blocks,
  caratula,
  meta,
  showValue = true,
  valueTitle,
}: {
  blocks: Block[];
  caratula: CaratulaFormData;
  meta: ValuationMeta;
  /** False on a further conclusion block: the commercial value prints once, in the first. */
  showValue?: boolean;
  /** The title of the value's box written by hand; empty, the one of the kind of property. */
  valueTitle?: string;
}) {
  const narrativeConcepts = blocks
    .flatMap((block) => block.concepts)
    .filter(isConclusionNarrativeConcept);

  return (
    <section className="mt-4">
      {/* Without its block (the value printed at the end), it is still the conclusion. */}
      <CaratulaConclusionHeading title={conclusionTitle(blocks[0]?.title ?? "CONCLUSION")} hidden={blocks[0]?.titleHidden} titleStyle={blocks[0]?.titleStyle} />
      {narrativeConcepts.length ? (
        <div className="space-y-1 pt-1 text-justify text-[11px] leading-snug text-slate-700">
          {narrativeConcepts.map((concept) => (
            <p className="whitespace-pre-wrap" key={concept.id}>
              <DocumentConceptValue concept={concept} />
            </p>
          ))}
        </div>
      ) : null}
      {showValue ? (
        <div className="mt-1">
          <ConcludedValueBox
            title={valueTitle?.trim() || appraisedGoodWording(meta.propertyKind, meta.essence).commercialValueTitle}
            amount={caratula.valorTotal ? formatNumericValue(caratula.valorTotal, { valueFormat: "mxn-mn" }) : "Sin calcular"}
            words={caratula.valorConLetra || "Valor con letra pendiente"}
          />
        </div>
      ) : null}
    </section>
  );
}

/** The legend of software and AI tools as carátulas concluded before print rule 2 print it: quiet, before who signs. */
export function AiToolsLegend() {
  return (
    <p className="mt-2 text-center text-[10px] italic leading-snug text-slate-600" data-ai-tools-legend="">
      {ISSUED_AI_TOOLS_LEGEND}
    </p>
  );
}

/** The room over each signature's line, to sign by hand. */
const HAND_SIGNATURE_ROOM_PX = 36;

// Module 4: Signatures (one or many; the grid wraps three per row)
export function CaratulaSignaturesModule({ caratula }: { caratula: Pick<CaratulaFormData, "firmas"> }) {
  return <SignatureLines signatures={caratula.firmas} />;
}

/**
 * Each signature with room to sign, its line, the name, the cédula and the
 * role: the carátula's, and the conclusion's FIRMAS (V7.1-24).
 */
export function SignatureLines({ signatures: given, trailingRoom = true, own = false }: {
  signatures: readonly ValuationSignature[];
  /** A signature concept of one signer: it takes the width of its column. */
  own?: boolean;
  /** The room under the signatures; the conclusion's go without it: the gap to what follows is the flow's. */
  trailingRoom?: boolean;
}) {
  const signatures: readonly ValuationSignature[] = given.length ? given : [{ name: "", cedula: "", role: "", specialty: "" }];
  const current = printsWith(usePrintVersion(), 5);

  return (
    <section className={cn("flex flex-wrap justify-center gap-x-6", trailingRoom && "mb-2")} data-caratula-signatures>
      {signatures.map((signature, index) => current ? (
        // As wide as its longest line, up to the page (video 9.7, 03:36: the
        // specialty «de lado a lado»); those that do not fit go to the next row.
        <div className={cn("mt-2 w-max max-w-full break-inside-avoid text-center", own ? "min-w-[min(100%,240px)]" : "min-w-[max(30%,150px)]")} key={index} data-signature-block>
          <div style={{ height: HAND_SIGNATURE_ROOM_PX }} />
          <div className="border-t border-slate-500 pt-1.5">
            {printedSignatureLines(signature).map((line) => <SignatureLine line={line} key={line.key} />)}
          </div>
        </div>
      ) : (
        <div className={cn("mt-2 break-inside-avoid text-center", own ? "w-full max-w-[240px]" : "w-[30%] min-w-[150px]")} key={index}>
          {/* Room to sign by hand over the line. An image saved with the signature is not printed:
              a pasted signature has no legal validity. */}
          <div style={{ height: HAND_SIGNATURE_ROOM_PX }} />
          <div className="border-t border-slate-500 pt-1.5">
          {/* The name keeps one line, centred on the line even when it is wider than it (video 6.1). */}
          <div className="flex justify-center">
            <p className="whitespace-nowrap text-xs font-bold text-slate-700" data-signature-name>{signature.name || "Firma pendiente"}</p>
          </div>
          <p className="mt-0.5 break-words text-[10px] leading-tight text-slate-600">
            {signature.cedula ? `Cédula profesional ${signature.cedula}` : "Cédula profesional pendiente"}
          </p>
          {/* Matrix 1.7: name, cédula and specialty. */}
          {signature.specialty ? (
            <p className="mt-0.5 break-words text-[10px] leading-tight text-slate-600" data-signature-specialty>{signature.specialty}</p>
          ) : null}
          {signature.role ? (
            <p className="mt-0.5 break-words text-[9px] font-semibold uppercase tracking-wide text-slate-500">{signature.role}</p>
          ) : null}
          </div>
        </div>
      ))}
    </section>
  );
}

/**
 * A line under the signature (print rule 5): the name in one line, centred on
 * the line even when wider than it; the rest in his order, each in bold when
 * he chose it (video 9.6, 23:19), the role in small capitals as always.
 */
function SignatureLine({ line }: { line: PrintedSignatureLine }) {
  if (line.kind === "name") {
    return (
      <div className="flex justify-center">
        <p className={cn("whitespace-nowrap text-xs text-slate-700", line.bold ? "font-bold" : "font-normal")} data-signature-name data-signature-line="name">{line.text}</p>
      </div>
    );
  }
  const role = line.kind === "role";
  return (
    <p
      className={cn("mt-0.5 break-words", role ? "text-[9px] uppercase tracking-wide text-slate-500" : "text-[10px] leading-tight text-slate-600", line.bold ? "font-bold" : role ? "font-semibold" : "font-normal")}
      data-signature-line={line.key}
      data-signature-bold={line.bold ? "" : undefined}
      data-signature-specialty={line.kind === "specialty" ? true : undefined}
    >
      {line.text}
    </p>
  );
}
