/**
 * Video 9.1 (00:00–07:05): «Dictamen valuatorio» as the first block of the
 * carátula, its name in the band of every page, «Estilo del título» of a
 * block, and a shorter configuration. What a document of before does not say
 * prints as it always did.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import { MACHINERY_PROPERTY_TYPE } from "../src/features/valuations/calculation/machinery-types";
import { replaceGeneratedBlocks } from "../src/features/valuations/calculation/market-document";
import { CaratulaBlockHeading, CaratulaConclusionModule, CaratulaCoverModule } from "../src/features/valuations/components/caratula-preview-modules";
import { documentBlockFlowItems } from "../src/features/valuations/components/document-block-renderer";
import { DocumentPreviewHeader } from "../src/features/valuations/components/document-preview-header";
import { computeDocumentLayoutKey } from "../src/features/valuations/components/document-preview-page";
import { DocumentThemeProvider, type DocumentThemeVariant } from "../src/features/valuations/components/document-theme";
import { CaratulaHeaderSettings } from "../src/features/valuations/components/editor/caratula-editor";
import { CoverImageRow, documentTitleOf } from "../src/features/valuations/components/editor/cover-block-editor";
import { blockTitleStyleChoice } from "../src/features/valuations/components/editor/structure-transfer-actions";
import { PagePresentationProvider } from "../src/features/valuations/components/page-presentation-context";
import { PrintVersionProvider } from "../src/features/valuations/components/print-version-context";
import { buildSectionsPayload } from "../src/features/valuations/components/workspace/model/save-payload";
import { ValuationEditorPanel } from "../src/features/valuations/components/workspace/valuation-editor-panel";
import { blockMetadataFromContent, conceptMetadataFromContent, hydrateBlockMetadata, hydrateConceptMetadata, hydrateSectionMetadata } from "../src/features/valuations/metadata";
import type { AppSection, Block, CaratulaFormData, Concept, Letterhead, PrincipalCoverImage, ValuationMeta } from "../src/features/valuations/model";
import { createInitialSections } from "../src/features/valuations/sections";
import { hasUntitledConcepts } from "../src/features/valuations/services/caratula-blocks";
import { COMPANY_HEADER_BLOCK_ID, createCompanyHeaderBlock, ensureCompanyHeaderFields, updateCompanyHeaderFields, withHeaderFieldsLinked, withLinkedHeaderFields } from "../src/features/valuations/services/caratula-company-header";
import { clientFactsOf } from "../src/features/valuations/services/client-facts";
import { linkableConcepts } from "../src/features/valuations/services/concept-link-suggestions";
import { asCoverLine, coverLinesBlock, printedCoverLines, removedCoverImage, shownCoverImage } from "../src/features/valuations/services/cover-lines";
import { buildDocumentTemplate, stripClientDataFromSections } from "../src/features/valuations/services/document-template";
import { buildFormulaIndex } from "../src/features/valuations/services/formula-references";
import { DEFAULT_PAGE_PRESENTATION, DOCUMENT_TITLE_MAX, documentPagePresentation, type PagePresentation } from "../src/features/valuations/services/page-presentation";
import { duplicateBlock } from "../src/features/valuations/services/structure-transfer";
import { templateTexts } from "../src/features/valuations/services/template-texts";
import { upperCaseTyped } from "../src/features/valuations/components/editor/upper-case-field";
import { saveFullValuationSchema } from "../src/features/valuations/validations/valuation-api.schemas";
// Must load after the components so client-only libraries still see no DOM at import time.
import "./support/ssr-portal-shim";

const concept = (id: string, label: string, value: string, extra: Partial<Concept> = {}): Concept => ({ id, label, value, enabled: true, ...extra });

const block = (extra: Partial<Block> = {}): Block => ({
  id: "bloque", title: "TERRENO", sectionLabel: "III", enabled: true, required: false,
  concepts: [concept("a", "Niveles", "4")], apartados: [], tables: [], images: [], ...extra,
});

const section = (id: string, extra: Partial<AppSection> = {}): AppSection =>
  ({ id, label: id, title: id, sourceFile: "", enabled: true, required: false, blocks: [], ...extra });

const caratula = { folio: "INV-0001", tituloInmueble: "Casa Los Pinos", fechaAvaluo: "2026-12-01", mesesVigencia: 6, fechaVigencia: "", telefonoEmpresa: "", correoEmpresa: "", direccionEmpresa: "", camposEncabezado: [], firmas: [], valorTotal: "", valorConLetra: "" } as unknown as CaratulaFormData;
const meta = { folio: "INV-0001", client: "", postalCode: "44100", location: "Calle Ficticia 123", valuationKind: "venta", propertyKind: "casa" } as unknown as ValuationMeta;
const letterhead: Letterhead = { name: "Despacho Inventado", legalName: null, rfc: null, address: null, phone: null, email: null, logoUrl: null };

const printed = (node: React.ReactNode, presentation: PagePresentation = DEFAULT_PAGE_PRESENTATION, variant: DocumentThemeVariant = "standard", printVersion = 2) =>
  renderToStaticMarkup(
    <PagePresentationProvider presentation={presentation}>
      <PrintVersionProvider version={printVersion}>
        <DocumentThemeProvider variant={variant}>{node}</DocumentThemeProvider>
      </PrintVersionProvider>
    </PagePresentationProvider>,
  );

/* ------------------------------------------------------------------ */
/*  The name of the document                                           */
/* ------------------------------------------------------------------ */

const band = (presentation: PagePresentation, propertyKind: string) =>
  /data-title-band="[a-z]+"[^>]*>([^<]*)</.exec(printed(<DocumentPreviewHeader caratula={caratula} letterhead={letterhead} propertyKind={propertyKind} />, presentation))![1];

test("the band prints the name the appraiser gave the document; without one, the one of the kind of property", () => {
  assert.equal(band(DEFAULT_PAGE_PRESENTATION, "casa"), "DICTAMEN VALUATORIO");
  assert.equal(band(DEFAULT_PAGE_PRESENTATION, MACHINERY_PROPERTY_TYPE), "DICTAMEN VALUATORIO DE MAQUINARIA Y EQUIPO");
  const named = documentPagePresentation([section("caratula", { documentTitle: "AVALÚO COMERCIAL" })]);
  assert.equal(band(named, "casa"), "AVALÚO COMERCIAL");
  assert.equal(band(named, MACHINERY_PROPERTY_TYPE), "AVALÚO COMERCIAL");
  assert.equal(band({ ...named, titleBand: "outline" }, "casa"), "AVALÚO COMERCIAL");
  // Only the carátula's counts, and a blank one is none.
  assert.equal(documentPagePresentation([section("caratula", { documentTitle: "   " }), section("terreno", { documentTitle: "OTRO" })]).documentTitle, undefined);
});

test("the name of the document is saved with the carátula, read back and limited", () => {
  const [saved] = buildSectionsPayload([section("caratula", { documentTitle: "  AVALÚO   COMERCIAL " })]);
  assert.equal(saved.documentTitle, "AVALÚO COMERCIAL");
  assert.equal(hydrateSectionMetadata(JSON.parse(JSON.stringify(saved))).documentTitle, "AVALÚO COMERCIAL");
  assert.equal("documentTitle" in buildSectionsPayload([section("caratula")])[0], false, "a document without one is saved as before");
  assert.equal(hydrateSectionMetadata({ documentTitle: 7 }).documentTitle, undefined);
  assert.equal(hydrateSectionMetadata({ documentTitle: "A".repeat(400) }).documentTitle!.length, DOCUMENT_TITLE_MAX);
  const body = (documentTitle: string) => saveFullValuationSchema.safeParse({ sections: [{ id: "caratula", documentTitle }] }).success;
  assert.equal(body("AVALÚO"), true);
  assert.equal(body("A".repeat(DOCUMENT_TITLE_MAX + 1)), false);
});

test("left empty or as the automatic one, the name is not stored", () => {
  assert.equal(documentTitleOf("AVALÚO", "DICTAMEN VALUATORIO"), "AVALÚO");
  assert.equal(documentTitleOf("", "DICTAMEN VALUATORIO"), undefined);
  assert.equal(documentTitleOf("  ", "DICTAMEN VALUATORIO"), undefined);
  assert.equal(documentTitleOf("DICTAMEN VALUATORIO", "DICTAMEN VALUATORIO"), undefined);
});

/* ------------------------------------------------------------------ */
/*  «Estilo del título»                                                */
/* ------------------------------------------------------------------ */

const titleOf = (item: Block, presentation?: PagePresentation) => printed(documentBlockFlowItems(item)[0].node, presentation);

test("a block that chose no style prints its title exactly as the document says", () => {
  assert.match(titleOf(block()), /^<h2 class="mb-1 bg-\[var\(--caratula-dark-blue,#00285A\)\][^"]*">III\. TERRENO<\/h2>$/);
  assert.match(titleOf(block(), { ...DEFAULT_PAGE_PRESENTATION, titleBars: "outline" }), /^<h2 class="mb-1 border [^"]*bg-white[^"]*">III\. TERRENO<\/h2>$/);
});

test("the style of a block wins over the document's, in any section", () => {
  assert.match(titleOf(block({ titleStyle: "subblock" })), /<h2 class="relative[^"]*after:border-b-2[^"]*" data-title-style="subblock">III\. TERRENO/);
  assert.match(titleOf(block({ titleStyle: "filled" }), { ...DEFAULT_PAGE_PRESENTATION, titleBars: "outline" }), /bg-\[var\(--caratula-dark-blue,#00285A\)\][^"]*" data-title-style="filled"/);
  assert.match(titleOf(block({ titleStyle: "outline" })), /border [^"]*bg-white[^"]*" data-title-style="outline"/);
  // «Imprimir título» off still prints none.
  assert.equal(documentBlockFlowItems(block({ titleStyle: "filled", titleHidden: true })).some((item) => item.id.endsWith(":title")), false);
});

test("the blocks of the carátula take the style too, and «CONCLUSIÓN» by itself keeps the subbloque's", () => {
  const heading = (titleStyle?: Block["titleStyle"], presentation?: PagePresentation) => printed(<CaratulaBlockHeading title="DATOS DEL BIEN" titleStyle={titleStyle} />, presentation, "caratula");
  assert.match(heading(), /<h2[^>]*data-title-style="filled"/);
  assert.match(heading("outline"), /<h2[^>]*data-title-style="outline"/);
  assert.match(heading("subblock"), /<h3[^>]*data-title-style="subblock"/);
  assert.match(heading("filled", { ...DEFAULT_PAGE_PRESENTATION, titleBars: "outline" }), /data-title-style="filled"/);

  const conclusion = (titleStyle?: Block["titleStyle"], printVersion = 2) => printed(
    <CaratulaConclusionModule blocks={[block({ title: "CONCLUSION", concepts: [], titleStyle })]} caratula={caratula} meta={meta} />, DEFAULT_PAGE_PRESENTATION, "caratula", printVersion,
  );
  assert.match(conclusion(), /<h3[^>]*data-title-style="subblock"[^>]*>CONCLUSIÓN/);
  assert.match(conclusion(undefined, 1), /<h2[^>]*data-title-style="filled"[^>]*>CONCLUSIÓN/, "one concluded before keeps its bar");
  assert.match(conclusion("filled"), /<h2[^>]*data-title-style="filled"[^>]*>CONCLUSIÓN/);
  assert.match(conclusion("outline"), /<h2[^>]*data-title-style="outline"[^>]*>CONCLUSIÓN/);
});

test("the style is saved with the block, survives a recalculation and a copy, and re-paginates", () => {
  assert.equal(hydrateBlockMetadata({ kind: "block", payload: blockMetadataFromContent({ titleStyle: "outline" }) }).titleStyle, "outline");
  assert.equal("titleStyle" in blockMetadataFromContent({}), false);
  assert.equal(hydrateBlockMetadata({ kind: "block", payload: { titleStyle: "dotted" } }).titleStyle, undefined);
  assert.equal(saveFullValuationSchema.safeParse({ sections: [{ id: "datos", blocks: [{ id: "b", titleStyle: "dotted" }] }] }).success, false);

  const generated = block({ id: "motor-costos-a", titleStyle: "subblock" });
  const recalculated = replaceGeneratedBlocks(section("costos", { blocks: [generated] }), (item) => item.id.startsWith("motor-costos"), [block({ id: "motor-costos-a", concepts: [concept("a", "Niveles", "5")] })]);
  assert.equal(recalculated.blocks[0].titleStyle, "subblock");

  const duplicated = duplicateBlock([section("datos", { blocks: [block({ titleStyle: "filled" })] })], "datos", "bloque");
  assert.deepEqual(duplicated.sections[0].blocks.map((item) => item.titleStyle), ["filled", "filled"]);

  assert.notEqual(computeDocumentLayoutKey(section("datos", { blocks: [block()] })), computeDocumentLayoutKey(section("datos", { blocks: [block({ titleStyle: "subblock" })] })));
});

test("«Automático» takes the style away instead of storing one", () => {
  const patches: unknown[] = [];
  const choice = blockTitleStyleChoice({ titleStyle: "filled" }, (patch) => patches.push(patch));
  assert.deepEqual(choice.options, ["auto", "subblock", "filled", "outline"]);
  assert.equal(choice.value, "filled");
  assert.equal(blockTitleStyleChoice({}, () => undefined).value, "auto");
  choice.onChange("auto");
  choice.onChange("subblock");
  assert.deepEqual(patches, [{ titleStyle: undefined }, { titleStyle: "subblock" }]);
});

/* ------------------------------------------------------------------ */
/*  The appraiser's own lines of the cover                             */
/* ------------------------------------------------------------------ */

const header = (concepts: Concept[] = []): Block => ({ ...createCompanyHeaderBlock(), concepts: [...createCompanyHeaderBlock().concepts.map((item) => ({ ...item, value: "Dato de la empresa" })), ...concepts] });
const cover = (headerBlock?: Block) => printed(<CaratulaCoverModule caratula={caratula} meta={meta} principalImage={null} headerBlock={headerBlock} />, DEFAULT_PAGE_PRESENTATION, "caratula");

test("the cover prints the appraiser's own concepts under the location, and nothing else of the header block", () => {
  const before = cover();
  // Whatever a header block of before carries is not a line of the cover.
  assert.equal(cover(header([concept("viejo", "Nombre de la empresa", "No se imprime")])), before);
  const html = cover(header([
    concept("uno", "Municipio", "Ciudad Ejemplo", { coverLine: true }),
    concept("vacio", "Nuevo concepto", "", { coverLine: true }),
    concept("parrafo", "", "Texto libre", { coverLine: true, type: "paragraph" }),
  ]));
  assert.ok(html.indexOf("Calle Ficticia 123") < html.indexOf("Municipio"));
  assert.match(html, /<strong>Municipio: ?<\/strong>/);
  assert.match(html, /Texto libre/);
  assert.doesNotMatch(html, /Nuevo concepto|Dato de la empresa/);
  assert.equal((html.match(/data-cover-line/g) ?? []).length, 2);
});

test("the lines print in the order and the rows they are arranged in", () => {
  const block = header([concept("uno", "Uno", "1", { coverLine: true }), concept("dos", "Dos", "2", { coverLine: true }), concept("tres", "Tres", "3", { coverLine: true })]);
  const column = (id: string) => ({ id: `c-${id}`, items: [{ type: "concept" as const, id }] });
  const arranged: Block = { ...block, contentLayout: { version: 2, rows: [{ id: "r1", columns: [column("tres"), column("uno")] }, { id: "r2", columns: [column("dos")] }] } };
  assert.deepEqual(printedCoverLines(arranged).map((row) => row.map((item) => item.id)), [["tres", "uno"], ["dos"]]);
  assert.deepEqual(coverLinesBlock(arranged).concepts.map((item) => item.id), ["uno", "dos", "tres"]);
  assert.deepEqual(printedCoverLines(undefined), []);
});

test("a concept becomes a line of the cover only in the header block, and the mark is saved", () => {
  assert.equal(asCoverLine(COMPANY_HEADER_BLOCK_ID, concept("a", "A", "")).coverLine, true);
  assert.equal("coverLine" in asCoverLine("otro", concept("a", "A", "")), false);
  assert.equal(hydrateConceptMetadata(JSON.parse(JSON.stringify(conceptMetadataFromContent({ coverLine: true })))).coverLine, true);
  assert.equal("coverLine" in conceptMetadataFromContent({}), false);
});

test("a template takes the name of the document, the styles and the lines, without their data", () => {
  const sections = ensureCompanyHeaderFields(createInitialSections()).map((item) => item.id !== "caratula" ? item : {
    ...item,
    documentTitle: "AVALÚO COMERCIAL",
    blocks: item.blocks.map((entry) => entry.id === COMPANY_HEADER_BLOCK_ID
      ? { ...entry, concepts: [...entry.concepts, concept("linea", "Municipio", "Ciudad Ejemplo", { coverLine: true })] }
      : { ...entry, titleStyle: "outline" as const }),
  });
  const kept = buildDocumentTemplate(sections, { includeData: false, includeImages: false }).sections.find((item) => item.id === "caratula")!;
  assert.equal(kept.documentTitle, "AVALÚO COMERCIAL");
  assert.ok(kept.blocks.filter((item) => item.id !== COMPANY_HEADER_BLOCK_ID).every((item) => item.titleStyle === "outline"));
  const line = kept.blocks.find((item) => item.id === COMPANY_HEADER_BLOCK_ID)!.concepts.find((item) => item.id === "linea")!;
  assert.deepEqual([line.label, line.value, line.coverLine], ["Municipio", "", true]);
});

/* ------------------------------------------------------------------ */
/*  The editor                                                         */
/* ------------------------------------------------------------------ */

const noop = () => undefined;

/** The panel of the carátula; the callbacks it is not given are not called while it is only rendered. */
const editor = (item: AppSection) => {
  const given: Partial<Parameters<typeof ValuationEditorPanel>[0]> = {
    section: item,
    allSections: [item],
    readOnly: false,
    caratula,
    meta,
    principalCoverImage: { id: "img", filename: "fachada.png", url: "/fachada.png" } as Parameters<typeof ValuationEditorPanel>[0]["principalCoverImage"],
    principalCoverImageAvailable: true,
    onUpdateCaratula: noop,
    onUpdateMeta: noop,
    onPrincipalCoverImageUpload: noop,
  };
  return renderToStaticMarkup(<ValuationEditorPanel {...(given as Parameters<typeof ValuationEditorPanel>[0])} />);
};

const templateCaratula = (extra: Partial<AppSection> = {}) => ({ ...ensureCompanyHeaderFields(createInitialSections()).find((item) => item.id === "caratula")!, ...extra });

test("«Dictamen valuatorio» opens the blocks of the carátula with the title, the location, the postal code and the image in one row", () => {
  const html = editor(templateCaratula());
  const start = html.indexOf(`data-block-id="${COMPANY_HEADER_BLOCK_ID}"`);
  assert.ok(start > html.indexOf("Bloques de la carátula"), "inside the list of blocks");
  assert.ok(start < html.indexOf("DATOS DEL BIEN"), "before the others");
  assert.match(html.slice(start), /value="DICTAMEN VALUATORIO"/);
  for (const label of ["Título del bien", "Ubicación del bien", "Código postal"]) {
    assert.ok(html.indexOf(`data-cover-field="${label}"`) > start, label);
    assert.equal(html.split(`data-cover-field="${label}"`).length, 2, `${label} once`);
  }
  assert.ok(html.indexOf("data-cover-image") > start);
  assert.match(html, /fachada\.png/);
  assert.doesNotMatch(html, /caratula-imagen-horizontal|caratula-imagen-tamano/, "no sliders laid out");
  assert.match(editor(templateCaratula({ documentTitle: "AVALÚO COMERCIAL" })), /value="AVALÚO COMERCIAL"/);
});

test("what is appraised and the header of the pages are configuration, above the blocks", () => {
  const html = editor(templateCaratula());
  const config = html.indexOf("Configuración del avalúo");
  const blocks = html.indexOf("Bloques de la carátula");
  for (const text of ["Clase de avalúo", "¿Qué se está valuando?", "Tipo de avalúo", "Tipo de operación", "Encabezado del documento", "Colores del dictamen"]) {
    const at = html.indexOf(text, config);
    assert.ok(at > config && at < blocks, text);
  }
  assert.match(html, /data-config-fold="encabezado"[\s\S]*?aria-expanded="false"/);
});

test("the errors of the folded header are told on it", () => {
  const settings = (patch: Partial<CaratulaFormData>) => renderToStaticMarkup(
    <CaratulaHeaderSettings caratula={{ ...caratula, ...patch }} meta={meta} onUpdate={noop} readOnly={false} headerImage={null} headerImageUploading={false} />,
  );
  assert.doesNotMatch(settings({}), /data-config-problems/);
  assert.match(settings({}), /Folio INV-0001 · [^<]*2026 · Vigencia 6 meses/);
  assert.match(settings({ telefonoEmpresa: "123", correoEmpresa: "x" }), /role="alert" data-config-problems="encabezado"[\s\S]*Teléfono: Ingresa 10 dígitos[\s\S]*Correo: Ingresa un correo válido/);
});

/* ------------------------------------------------------------------ */
/*  Independent review of the block (1 Dec 2026)                       */
/* ------------------------------------------------------------------ */

const caratulaOf = (extra: Partial<AppSection>, headerConcepts: Concept[] = []): AppSection[] => ensureCompanyHeaderFields(createInitialSections()).map((item) => item.id !== "caratula" ? item : {
  ...item,
  ...extra,
  blocks: item.blocks.map((entry) => entry.id !== COMPANY_HEADER_BLOCK_ID ? entry : {
    ...entry,
    concepts: [...entry.concepts.map((own) => headerConcepts.find((given) => given.id === own.id) ?? own), ...headerConcepts.filter((given) => !entry.concepts.some((own) => own.id === given.id))],
  }),
});

test("N2: a name that tells the client, the address, the folio or an amount does not travel with a template; a generic one does", () => {
  const facts = clientFactsOf({ names: ["Juana Ruiz Pérez"], locations: ["Calle Ficticia 123, Col. Los Pinos"], folios: ["INV-0001"] }, []);
  const travels = (documentTitle: string, includeData = false, ownTexts = false) => buildDocumentTemplate(
    caratulaOf({ documentTitle }, [concept("caratula-titulo-inmueble", "Título del inmueble", "Casa Bugambilias")]),
    { includeData, includeImages: false, ownTexts, personalNames: ["Juana Ruiz Pérez"], clientFacts: facts },
  ).sections.find((item) => item.id === "caratula")!.documentTitle;
  for (const generic of ["AVALÚO COMERCIAL", "DICTAMEN DE VALOR", "AVALÚO DE CASA HABITACIÓN"]) assert.equal(travels(generic), generic);
  for (const client of ["AVALÚO DE JUANA RUIZ PEREZ", "AVALÚO FAMILIA RUIZ", "AVALÚO CALLE FICTICIA 123", "AVALÚO INV-0001", "AVALÚO POR $2,200,000", "AVALÚO 33 1234 5678", "AVALÚO BUGAMBILIAS"]) {
    assert.equal(travels(client), undefined, client);
    assert.equal(travels(client, true), undefined, `${client}, con datos`);
  }
  // In the template's own editor the name is the template's.
  assert.equal(travels("AVALÚO FAMILIA RUIZ", false, true), "AVALÚO FAMILIA RUIZ");
  // A template that kept one is cleaned when a valuation starts from it.
  const stored = caratulaOf({ documentTitle: "AVALÚO BUGAMBILIAS" }, [concept("caratula-titulo-inmueble", "Título del inmueble", "Casa Bugambilias")]);
  const started = (sections: AppSection[]) => stripClientDataFromSections(sections, { includeImages: true }).find((item) => item.id === "caratula")!.documentTitle;
  assert.equal(started(stored), undefined);
  assert.equal(started(caratulaOf({ documentTitle: "AVALÚO COMERCIAL" })), "AVALÚO COMERCIAL");
});

test("N3: a long word of the appraiser's breaks inside the band; the automatic name prints as before", () => {
  const html = (presentation: PagePresentation) => printed(<DocumentPreviewHeader caratula={caratula} letterhead={letterhead} propertyKind="casa" />, presentation);
  for (const titleBand of ["filled", "outline"] as const) {
    assert.match(html({ ...DEFAULT_PAGE_PRESENTATION, titleBand, documentTitle: "X".repeat(100) }), /data-title-band="[a-z]+" style="overflow-wrap:anywhere"/);
    assert.doesNotMatch(html({ ...DEFAULT_PAGE_PRESENTATION, titleBand }), /overflow-wrap/);
  }
});

test("N4: the concepts of the block are named by it wherever they are searched, not «DATOS DE EMPRESA VALUADORA»", () => {
  const line = concept("linea", "Municipio", "Ciudad Ejemplo", { coverLine: true });
  const long = concept("parrafo", "", "Texto propio del valuador", { coverLine: true, type: "paragraph" });
  for (const [documentTitle, name] of [[undefined, "Dictamen valuatorio"], ["AVALÚO COMERCIAL", "AVALÚO COMERCIAL"]] as const) {
    const sections = caratulaOf({ documentTitle }, [line, long]);
    assert.ok(linkableConcepts(sections).find((item) => item.concept.id === "linea")!.location.endsWith(`› ${name}`));
    assert.equal(buildFormulaIndex(sections).conceptById.get("linea")!.place.block, name);
    assert.ok(templateTexts(sections, { names: [], places: [], folios: [] }).find((text) => text.conceptId === "parrafo")!.place.endsWith(`› ${name}`));
    assert.ok(!linkableConcepts(sections).some((item) => item.location.includes("DATOS DE EMPRESA")));
    assert.ok(!buildFormulaIndex(sections).concepts.some((item) => item.place.block.includes("DATOS DE EMPRESA")));
  }
});

test("E2: a paragraph, which has no title, does not stop the save of the carátula; a concept without one does", () => {
  const paragraph = concept("p", "", "Texto", { type: "paragraph" });
  assert.equal(hasUntitledConcepts([{ concepts: [paragraph], apartados: [] }]), false);
  assert.equal(hasUntitledConcepts([{ concepts: [], apartados: [{ id: "s", title: "S", enabled: true, concepts: [paragraph], tables: [], images: [] }] }]), false);
  assert.equal(hasUntitledConcepts([{ concepts: [concept("t", " ", "x")], apartados: [] }]), true);
});

test("E3: the title of the property and a concept linked to it are one datum, wherever it is written", () => {
  const own = concept("caratula-titulo-inmueble", "Título del inmueble", "Casa", { valueKey: "v", labelKey: "l" });
  const base = caratulaOf({}, [own]).map((item) => item.id !== "datos" ? item : { ...item, blocks: [{ ...item.blocks[0], concepts: [concept("enlazado", "Bien", "Casa", { valueKey: "v", labelKey: "m" })] }] });
  const previous = { caratula: { ...caratula, tituloInmueble: "Casa" }, sections: base };
  const typed = { caratula: { ...previous.caratula, tituloInmueble: "Casa Los Pinos" }, sections: updateCompanyHeaderFields(base, { tituloInmueble: "Casa Los Pinos" }) };
  const linked = withHeaderFieldsLinked(previous, typed).find((item) => item.id === "datos")!.blocks[0].concepts[0];
  assert.equal(linked.value, "Casa Los Pinos", "from the block to the concept");

  const write = (value: string) => base.map((item) => ({ ...item, blocks: item.blocks.map((entry) => ({ ...entry, concepts: entry.concepts.map((one) => (one.valueKey === "v" ? { ...one, value } : one)) })) }));
  assert.equal(withLinkedHeaderFields(previous, { caratula: previous.caratula, sections: write("Casa Nueva") }).tituloInmueble, "Casa Nueva", "from the concept to the block");
  assert.equal(withLinkedHeaderFields(previous, previous), previous.caratula);
  // Nothing linked, nothing follows.
  assert.equal(withHeaderFieldsLinked(previous, { ...previous, sections: base }), base);
});

test("E4: a letter typed in the middle of a title keeps the caret there", () => {
  const state = { value: "", start: 0, end: 0 };
  const field = {
    get value() { return state.value; },
    set value(next: string) { state.value = next; state.start = next.length; state.end = next.length; },
    get selectionStart() { return state.start; },
    get selectionEnd() { return state.end; },
    selectionDirection: "none",
    setSelectionRange(start: number, end: number) { state.start = start; state.end = end; },
    ownerDocument: { activeElement: null as unknown },
  };
  field.ownerDocument.activeElement = field;
  field.value = "DATxOS";
  field.setSelectionRange(4, 4);
  assert.equal(upperCaseTyped({ currentTarget: field, nativeEvent: {} } as never), "DATXOS");
  assert.deepEqual([state.value, state.start, state.end], ["DATXOS", 4, 4]);
});

test("the principal image is taken out without losing its file, and its captions print", () => {
  const image = { id: "0d7c7a11-9e57-4f3d-8a57-3c6c1b7f0a02", filename: "fachada.png", mimeType: "image/png", size: 1, url: "/fachada.png" } as PrincipalCoverImage;
  const printedCover = (extra: Partial<Block>, shown: PrincipalCoverImage | null = image) => printed(
    <CaratulaCoverModule caratula={caratula} meta={meta} principalImage={shown} headerBlock={{ ...header(), ...extra }} />, DEFAULT_PAGE_PRESENTATION, "caratula");
  assert.match(printedCover({}), /src="\/fachada\.png"/);
  assert.doesNotMatch(printedCover({ coverImageRemoved: image.id }), /<figure|fachada|pendiente/);
  assert.match(printedCover({ coverImageRemoved: "0d7c7a11-9e57-4f3d-8a57-3c6c1b7f0a99" }), /fachada/, "another file shows by itself");
  assert.match(printedCover({}, null), /Imagen principal pendiente/, "one not given yet is still pending");
  const captions = [{ id: "c", text: "Fachada de prueba", position: "bottom" as const, align: "center" as const }];
  assert.ok(printedCover({ coverImageCaptions: captions }).indexOf("Fachada de prueba") > printedCover({ coverImageCaptions: captions }).indexOf("fachada.png"));
  assert.doesNotMatch(printedCover({ coverImageCaptions: captions, coverImageRemoved: image.id }), /Fachada de prueba/);

  const read = hydrateBlockMetadata(JSON.parse(JSON.stringify(blockMetadataFromContent({ coverImageRemoved: image.id, coverImageCaptions: captions }))));
  assert.equal(read.coverImageRemoved, image.id);
  assert.deepEqual(read.coverImageCaptions, captions);
  assert.equal(hydrateBlockMetadata({ coverImageRemoved: "../x" }).coverImageRemoved, undefined);

  const sections = caratulaOf({}).map((item) => item.id !== "caratula" ? item : { ...item, blocks: item.blocks.map((entry) => entry.id === COMPANY_HEADER_BLOCK_ID ? { ...entry, coverImageRemoved: image.id, coverImageCaptions: captions } : entry) });
  assert.equal(removedCoverImage(sections), image.id);
  assert.equal(shownCoverImage(image, image.id), null);
  // What was said of that valuation's image is not the template's.
  const kept = buildDocumentTemplate(sections, { includeData: true, includeImages: true }).sections;
  assert.equal(removedCoverImage(kept), undefined);
  assert.equal(JSON.stringify(kept).includes("Fachada de prueba"), false);
});

test("in a template's editor the image does not ask to save a valuation", () => {
  const html = (template: boolean) => renderToStaticMarkup(
    <CoverImageRow caratula={caratula} image={null} captions={[]} template={template} readOnly={false} uploadAvailable={false} uploading={false} onUpdate={noop} onRemove={noop} onCaptionsChange={noop} />,
  );
  assert.match(html(false), /Guarda primero el avalúo/);
  assert.doesNotMatch(html(true), /Guarda primero el avalúo/);
  assert.match(html(true), /Se pone en cada avalúo/);
});
