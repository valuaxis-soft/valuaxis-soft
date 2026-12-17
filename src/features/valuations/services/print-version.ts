/**
 * The print rules a dictamen follows. A concluded valuation never changes,
 * whatever the update (Álvaro): it prints with the rules it was concluded
 * with. Concluding stamps the current version in the version's
 * `JConfiguracionCalculo`; one concluded before the stamp existed is 0. A
 * draft always prints with the current rules.
 *
 * Rule: any later change to what a concluded dictamen prints (a renderer, a
 * read in the repository, a template a saved valuation reads) adds a numbered
 * entry below, raises CURRENT_PRINT_VERSION and is gated with
 * `printsWith(version, n)`, keeping the old output for older versions.
 *
 * 1. Dictamen review of 14 Nov 2026: the construction section prints the
 *    concepts and images of its blocks, in the document's type (B-01, B-13),
 *    and long titles read whole instead of cut by their column (B-14).
 * 2. Videos 8.16 and 8.17 (30 Nov 2026), one rule for the whole round:
 *    - «CONCLUSIÓN» of the carátula prints as a subbloque's title; the legend
 *      of software and AI tools prints in the declarations and limiting
 *      conditions, not on the carátula; the resumen de valores prints each
 *      value on one line, larger, with its chart beside it.
 *    - A section that continues the one before starts right under it though
 *      its first block asks for a new page (a section between them that
 *      prints nothing has no page of its own), and a table that goes on to
 *      another page repeats the title it is under («Continuación: …»).
 *    - What the calculation prints tight may end inside the margin over the
 *      page's foot rather than go to the next page for a few points.
 *    - The long, narrow tables of the alternative methods print in two halves
 *      side by side (table-halves.ts).
 *    - The calculation memory goes in two columns, with margins of its own;
 *      one issued before keeps its text and its layout
 *      (issued-calculation-memory-document.tsx).
 * 3. Videos 9.2 and 9.3 (1 Dec 2026), one rule for the whole round:
 *    - The boxes over and under a table print as the editor arranges them:
 *      one to three in a line, as wide as each other, with a thicker frame
 *      and the format of each row; the closing tables of the income approach
 *      print as boxes (calculation/conclusion-boxes.ts).
 *    - A frame closes the rows of every table, not its title nor its headers.
 *    - A formula whose every cell and concept is empty prints nothing, not a
 *      zero nor «CERO PESOS», in a concept and in a cell of a table
 *      (valuation-formulas.ts, getCellDisplayValue).
 *    - A box with no row with a name or a figure prints nothing, not an empty
 *      frame (printedBoxLines).
 *    - The calculation memory says when the valuation was started and when it
 *      was concluded, and by whom.
 * 4. QA of videos 9.2 and 9.3 (2 Dec 2026): the boxes of a line of two or
 *    three are as wide as what each holds, sharing the line by it, and one
 *    that does not fit beside the others goes to the next line, so a long
 *    label («Superficie rentable del sujeto (m²):») reads on one line
 *    (document-table.tsx, ConclusionBoxes).
 * 5. Week 9 (videos 9.4–9.12, 3 Dec 2026), one rule for the whole round:
 *    Calculations:
 *    - The boxes are only framed: no line between their rows nor beside the
 *      column of the «x» (video 9.11, 19:37); a box alone in its line takes
 *      the width its rows need, so «Cifra en letras» reads on one line
 *      (video 9.11, 03:01).
 *    - The boxes print the frame chosen (none too), their width fitted to
 *      what they hold and a relief when asked (video 9.11, 03:15 and 19:43);
 *      on «Automático» they take the document's «Marco de las tablas» once
 *      it has one (video 9.10, 01:02), and a box with a long value sizes its
 *      figures' column by it, so the amount in words is not wrapped by the
 *      short figures (QA of 4 Dec 2026).
 *    - A table that leaves its frame on «Automático» takes the document's
 *      («Marco de las tablas», Formato del documento), with no frame unless
 *      the appraiser chooses one (videos 9.9, 16:19, and 9.10, 00:27).
 *    - A cell in bold is measured in bold when the table's columns share the
 *      page, so its longest word is not broken in two («Retroexcavador/a»,
 *      video 9.15, 01:32; table-print-fit.ts).
 *    - The title of a box prints with the format chosen for it (bold or not,
 *      italics, underline, shade, size), and a row of a box with its size
 *      (video 9.15, 02:37 and 03:31); before, every title printed bold and
 *      every row at the table's letter. The unit, decimals, «En letra» and
 *      rounding of a row's figure (video 9.15, 04:26–06:06) only exist once
 *      chosen, so a dictamen concluded before has none of them.
 *    Concepts:
 *    - A concept in pesos («MXN») prints its unit: «$4,660,990.00 MXN»
 *      (video 9.8, 04:18); «MXN M.N.» prints as before.
 *    - A concept with a frame or a background keeps its text off the frame
 *      (video 9.7, 05:23).
 *    - A paragraph takes the «Sangría» of its cell (video 9.9, 02:49).
 *    - «Espacio antes» or «después» of a concept in a row of columns moves
 *      only its column, with «Quitar huecos por columna» off too (video 9.8,
 *      00:48; QA 4 Dec 2026): from the first row with such room, that column
 *      flows by itself and the others keep their rows (column-flow.ts).
 *    - The room between the pieces of a section (blocks, subbloques and
 *      images) is half of what it was (video 9.6, 26:26).
 *    Editor (carátula, signatures and free text):
 *    - A free text that starts with a lone «.» or «,» followed by spaces
 *      (written only to keep them) prints that mark blank, so the shaded
 *      labels show no stray dot (paragraph-spacer.ts).
 *    - The lines under a signature: the cédula with its colon and the name
 *      the appraiser gave it («Cédula federal: 123»), his own data, his
 *      order and his bold lines; each signature as wide as its longest line,
 *      up to the page, so the specialty reads on one line
 *      (caratula-preview-modules.tsx, SignatureLines).
 *    - The carátula's title of the property prints as the appraiser wrote
 *      it, not forced into capitals; the captions of the images and the
 *      titles of the tables print the bold, italics and underline he gave
 *      them (caratula-preview-modules.tsx, image-captions).
 *    Dictamen (page numbers, conclusion and annexes):
 *    - The carátula and the annexes print no page number unless the
 *      document chooses otherwise, and the numbers go where it chose
 *      (page-numbering.ts); before, every page printed «Página n de m» on
 *      the right.
 *    - The parts of the conclusion (chart, concept, subtitle, value) go
 *      8px apart instead of 16px, so it fits on one page
 *      (report-preview.tsx, tightConclusion).
 *    - Each comparable's ficha in the photo annex prints in a frame of its
 *      own, all its data under the photo (location, price, surface, unit
 *      value, source, date and observations, labels in bold), at the size
 *      chosen («Completa» fills its cell; it printed at 70 %), one, two or
 *      three a row, whole or filling its frame (photo-layout.ts,
 *      document-image.tsx).
 *    - A lone image whose file does not load keeps its frame and says so,
 *      instead of a bare line under its title (document-image.tsx).
 *    - An image of the template with no file (its example slot) prints
 *      nothing; it printed a dotted frame with «No se proporcionó»
 *      (document-image.tsx).
 * 6. Videos 9.16 and 9.17 and the audios of 4–5 Dec 2026 (6 Dec 2026), one
 *    rule for the whole round:
 *    Editor:
 *    - A «Moneda» concept that never chose its unit prints «$1,000.00 M.N.»,
 *      the legal mark, instead of «MXN» (R2; withPrintedCurrency).
 *    - The annexes without a number still count in the total of «Página n de
 *      m» (R4 and video 9.16, 10:02; page-numbering.ts, annexesInTotal).
 *    - The calculation memory ends with the «Apuntes» of each section, the
 *      images the appraiser keeps of where he took his data (video 9.16,
 *      16:14; calculation-memory-document.tsx).
 *    Calculations:
 *    - The label of a concept in a narrow column (one of three) takes at most
 *      half of it, whatever its guide, so its value is not pushed past the
 *      page's edge (video 9.16, 01:34; concept-presentation.ts,
 *      labelGuideColumns).
 *    - «Con sombra» of the boxes prints a darker shadow, the palette's rule
 *      mixed with the ink, so a box shaded in the strong colour shows it too
 *      (video 9.17, 09:03; document-palette.ts, BOX_SHADOW_COLOR).
 *    - The calculation memory of a machinery valuation gives each attachment
 *      its «Gastos» and «Vida útil remanente» steps, and its FEd reads
 *      «vur / vidaUtil» (video 9.17, 00:00, the figures typed over); one
 *      concluded before keeps the steps, their numbers and the FEd
 *      «(vidaUtil − edad) / vidaUtil» it was issued with (engine/machinery.ts,
 *      `issuedAttachmentSteps`; QA of 6 Dec 2026). The figures are the same.
 *    Not gated, because a dictamen concluded before cannot hold what they
 *    read: a formula saved with only its legend prints the legend (video
 *    9.16, 07:41; «Guardar fórmula» needed a formula before), and a figure of
 *    the calculation typed over prints as typed (layout `cellValues`, new).
 *    The machinery pages (cost figures the capture already gives, the FEd of
 *    the factor annex, the value concluded with any of the resumen's values)
 *    are written into the document by the calculation sync, which never
 *    touches a concluded valuation, so they need no gate either (video 9.17);
 *    so too «Valor de cotización en MXN» with the indexation on, which prints
 *    the quotation times the exchange rate and no longer the indexed V.R.N.,
 *    with a note that the V.R.N. unitario comes from the indexation, and the
 *    label of the second row of «V.R.N. instalado del bien» (QA of 6 Dec
 *    2026; machinery-document.ts).
 * 7. Videos 10.2 and 10.3 (8 Dec 2026). One version for the whole round:
 *    Video 10.2, the «Recuadros de valores»:
 *    - No rule under the title of a box, only its frame (01:55: «no tengo una
 *      configuración de las líneas para los recuadros, y aquí aparece esta
 *      línea»).
 *    - In a line of two or three boxes each one sits where it was placed
 *      (left, center or right) and is as wide as what it holds when chosen
 *      for it; one not placed sits by its order, the first at the left and
 *      the last at the right (10:07: «si quiero un dato a la izquierda y un
 *      dato a la derecha, ajustado al contenido, debería dejarme»). Before,
 *      «Ajustar al contenido» packed them all to the left
 *      (conclusion-boxes.ts, placeBoxes).
 *    - A box prints the frame chosen for it alone (18:44), over the one of
 *      every box of the table. A dictamen concluded before cannot hold one.
 *    Video 10.3, hectares: surfaces (m², ha, km²) and unit
 *    values per surface ($/m², $/ha) carry their unit through the formulas
 *    of concepts and cells (valuation-formulas.ts, table-formula-engine.ts,
 *    `units`): «=Superficie» of 3,857.50 m² shown in hectares is 0.38575 ha
 *    (it printed 3,857.5 ha), m² times $/ha is computed in hectares, an
 *    amount over a surface is a unit value per it. Before, every figure was
 *    a bare number. The ficha of a land comparable in the calculation memory
 *    adds its surface in hectares and its $/ha (comparable-card-view.tsx).
 *    The formats «$/m²», «$/ha» and «ha (00-00-00.00)» are new, so a
 *    dictamen concluded before cannot hold them and they need no gate.
 *    Side by side, things print as the editor shows them:
 *    - The boxes of a line are measured with each label on one line, as
 *      they print, and a line prints whole, as the editor shows it, never
 *      moved down by the page (video 10.2, 11:21: «según están en el mismo
 *      nivel… y me aparecen diferente»; conclusion-boxes.ts,
 *      `oneLineLabels`). A line of boxes «Ajustar al contenido» keeps the
 *      side it was put on (left, centre or right).
 *    - The table of «Medidas y colindancias» prints in its place, beside
 *      another table too, with «Linderos y colindancias según» under it;
 *      before, it printed first and the rest of the subbloque after it
 *      (video 10.2, 15:21; terreno-preview-modules.tsx).
 * 8. The legal documents of 9 Dec 2026 (Terms 4.2 and 10, AI annex 6):
 *    - The notice of an unaccredited issuer reads «Aviso: Documento sin
 *      validez oficial.» and the new text («…no se ha acreditado ante la
 *      plataforma una cédula profesional de especialidad, maestría o doctorado
 *      en valuación…»); before, «AVISO: DOCUMENTO SIN VALIDEZ OFICIAL» and «…una
 *      cédula profesional o registro oficial vigente…» (accreditation-notice.ts).
 *    - The optional legend of software and AI tools says what the AI was used
 *      for: «…incluida inteligencia artificial para localizar comparables…»
 *      (ai-tools-legend.ts).
 * 9. Audio of 15 Dec 2026: the title of a box of options, the ones marked
 *    with an «x» («Homologación de acuerdo a:» over the homologation of a
 *    land market, for sale or for rent), prints on the line of its first
 *    option, at its left, so the box takes two lines, as the box beside it,
 *    instead of three («que no queden tres renglones, sino que queden en
 *    dos»; document-table.tsx, ConclusionBox). Before, on a line of its own.
 * 10. Answer of 15 Dec 2026 («En blanco, como las demás por favor, en la
 *     tabla de medidas y colindancias»): a cell of «Medidas y colindancias»
 *     with nothing written prints blank, as the cells of every other table;
 *     before, «No se proporcionó» (terreno-preview-modules.tsx, BoundaryTable).
 * 11. Audio of 15 Dec 2026 («las crucitas quedan por detrás del texto… que no
 *     queden por detrás de "Homologación de acuerdo a", sino atrás de Lote
 *     Tipo y Lote Sujeto»): in a box of options with its title on the line of
 *     the first one (entry 9), the «x» of each option prints beside its
 *     label, after the title, which takes the room left; before, at the left
 *     of the title (document-table.tsx, ConclusionBox). A box of options
 *     without a title already printed it beside the label.
 * 12. Video of 15 Dec 2026 («Alineación izquierda no hizo nada»): in a line
 *     of boxes put in the centre or at the right, a box placed at the left
 *     goes to the left and leaves the others on the line's side; before, it
 *     stayed packed with them (conclusion-boxes.ts, placeBoxes, `ownLeft`).
 *     Not gated, because a dictamen concluded before cannot hold them: the
 *     frame, width and relief of each group of boxes (`boxes.groups`; one
 *     without them reads the table's, as always) and «Alineación del texto»
 *     of a box (`looks[id].text`).
 * 13. Video of 15 Dec 2026 («las quise acomodar una debajo de la otra y no se
 *     acomodaron»): the subject's photographs print the rows of the editor,
 *     a photo alone in its row alone, at its width, and the ones sharing a
 *     row side by side. Before, the dictamen grouped every two rows of one
 *     photo into a row of two, whatever the editor showed; the editor now
 *     shows them two a row from the start (photo-layout.ts,
 *     `arrangedPhotoBlock`). The fichas of the comparables print as before.
 * 14. Test of 16 Dec 2026 («ANEXO 2. MAPA COMPARABLES» printed only its
 *     title, no map generated; the machinery «Anexo fotográfico» without
 *     photos): an annex (by its role, or the subject's photographs and the
 *     map of comparables wherever they are) with nothing in it but titles (no concept
 *     written, no image with its file, no table that prints) has no page and
 *     takes no number, so the next one takes its number (hidden-content.ts,
 *     `isEmptyAnnex`; printable-sections.ts; section-numbering.ts,
 *     `emptyAnnexesOut`). Before, it printed its title alone on a page.
 * 15. Review of 16 Dec 2026, the calculation memory: a market lists the
 *     median of its homologated values as a step, after the mean (the
 *     dictamen prints both and the adopted value's ±30 % reads both; before,
 *     only the mean), and the market of a machinery valuation lists its
 *     offers in a table («Ofertas del mercado»: what each is, its price, its
 *     source, its link and the number of its card), as the memoria técnica
 *     lists the comparables of a real estate market (calculation-memory.ts).
 *     The dictamen does not change.
 * 16. QA of 16 Dec 2026 («Marco de las tablas» lost on reload): the
 *     document's «Marco de las tablas» (Formato del documento) is read back
 *     from what is saved, so the dictamen prints it as the editor shows it
 *     (entry 5). Before, the stored choice was dropped when the sections were
 *     read (initial-hydration.ts), and every dictamen printed «Sin marco».
 * 17. Request of 16 Dec 2026 («que por default salga el bien que están
 *     valuando, por ejemplo, valor comercial del automóvil»): a machinery
 *     dictamen whose concluded value keeps the name the system gave it
 *     («Valor comercial de la maquinaria», the base template's) prints it
 *     after what is valued, «Valor comercial del automóvil»; a name the
 *     appraiser wrote prints as written (valuation.repository.ts,
 *     withMachineryConcludedLabels).
 */
export const CURRENT_PRINT_VERSION = 17;

const PRINT_VERSION_KEY = "dictamenPrintVersion";

const record = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

/** Whether a dictamen with print rules `version` prints what entry `rule` added. */
export const printsWith = (version: number, rule: number) => version >= rule;

/** The print rules of a version: the current ones while it is a draft, the stamped ones once concluded. */
export function printVersionOf(config: unknown, concluded: boolean): number {
  if (!concluded) return CURRENT_PRINT_VERSION;
  const stamped = record(config)[PRINT_VERSION_KEY];
  return typeof stamped === "number" && Number.isInteger(stamped) ? stamped : 0;
}

/** The version's configuration with the current print rules stamped, the rest kept. */
export function withPrintVersion(config: unknown): Record<string, unknown> {
  return { ...record(config), [PRINT_VERSION_KEY]: CURRENT_PRINT_VERSION };
}
