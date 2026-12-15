/**
 * The letters of a formula pasted from Word or Excel (14 Dec 2026): the table
 * «CÁLCULO DEL VALOR ACTUAL» of a machinery valuation printed «(☒)» and
 * «☒(☒,☒)» in its headers. Word writes an equation with the «Mathematical
 * Alphanumeric Symbols» (𝜏 is U+1D70F, not τ), which the fonts of the server
 * had only in part. The document now carries a font with that whole block,
 * and what is typed or pasted in the editor enters as the plain letter.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { brotliDecompressSync } from "node:zlib";

import { parseTabularText } from "../src/features/valuations/services/cell-selection";
import { pastedRows } from "../src/features/valuations/services/concept-paste";
import { DOCUMENT_TYPEFACES } from "../src/features/valuations/services/document-typography";
import { foldPastedSymbols, foldedField } from "../src/features/valuations/services/pasted-symbols";

const SYMBOLS_FAMILY = "'Symbols STIX Two'";

test("the headers of the report enter as the plain Greek letters", () => {
  assert.equal(foldPastedSymbols("(𝜏)"), "(τ)");
  assert.equal(foldPastedSymbols("𝜑(𝜇,𝜏)"), "φ(μ,τ)");
  assert.equal(foldPastedSymbols("𝐷 (𝜇, 𝜏)"), "D (μ, τ)");
  // Every dress of the block: bold, italic, bold italic, sans-serif, double-struck and the digits.
  assert.equal(foldPastedSymbols("𝛕𝜏𝝉𝞃𝞽 𝐀𝐴𝑨𝖠𝔸 𝟏𝟚𝟯 𝛁𝜕"), "τττττ AAAAA 123 ∇∂");
  // The variants of a letter (𝜙, 𝜗) read as the letter itself, as Unicode folds them.
  assert.equal(foldPastedSymbols("𝜙 𝜑 𝜗 𝜃"), "φ φ θ θ");
});

test("a text in the Symbol font enters as the letters and signs it shows in Word", () => {
  // U+F000 plus the place of the glyph in the font: «m» is μ, «t» is τ, «f» is φ.
  assert.equal(foldPastedSymbols("D (, )"), "D (μ, τ)");
  assert.equal(foldPastedSymbols("    "), "φ ϕ Δ Σ π");
  assert.equal(foldPastedSymbols("     "), "± ≤ ≥ ≈ √ ×");
  // A place with no sign of its own (a piece of a bracket) stays as it came.
  assert.equal(foldPastedSymbols(""), "");
});

test("nothing else of the text changes", () => {
  const text = "Sup. 120 m² y 30 m³ · ½ ™ ﬁ ℃ № ① x₁ ‰ ° ± ≤ ≥ ≈ √ Σ σ Δ π ∑ × ÷ → μ τ φ ϕ <b>VA</b>\n\tñ Á";
  assert.equal(foldPastedSymbols(text), text);
  assert.notEqual(text.normalize("NFKC"), text);
  assert.equal(foldedField(text, 3), null);
});

test("a field keeps its caret after the same letter", () => {
  // «𝜑(𝜇» with the caret after 𝜇: five places of the text before, three after.
  assert.deepEqual(foldedField("𝜑(𝜇,𝜏)", 5), { value: "φ(μ,τ)", caret: 3 });
  assert.deepEqual(foldedField("𝜏", null), { value: "τ", caret: null });
});

test("a range pasted from a spreadsheet enters folded, in tables and in concepts", () => {
  assert.deepEqual(parseTabularText("Cr\t(𝜇)\t(𝜏)\n1\t10\t10"), [["Cr", "(μ)", "(τ)"], ["1", "10", "10"]]);
  assert.deepEqual(pastedRows("Coeficiente 𝜑(𝜇,𝜏)\t0.9955\nEdad 𝑡\t13.937"), [["Coeficiente φ(μ,τ)", "0.9955"], ["Edad t", "13.937"]]);
});

/** The characters a WOFF2 font draws: its `cmap` is stored as it is, only compressed with the rest. */
function charactersOf(path: string): Set<number> {
  const file = readFileSync(path);
  assert.equal(file.toString("latin1", 0, 4), "wOF2");
  const tables = file.readUInt16BE(12);
  const KNOWN = ["cmap", "head", "hhea", "hmtx", "maxp", "name", "OS/2", "post", "cvt ", "fpgm", "glyf", "loca", "prep", "CFF ", "VORG", "EBDT", "EBLC", "gasp", "hdmx", "kern", "LTSH", "PCLT", "VDMX", "vhea", "vmtx", "BASE", "GDEF", "GPOS", "GSUB"];
  let at = 48;
  const base128 = () => {
    let value = 0;
    for (;;) {
      const byte = file[at++];
      value = (value << 7) | (byte & 0x7f);
      if (!(byte & 0x80)) return value;
    }
  };
  let offset = 0;
  let cmapAt = -1;
  for (let index = 0; index < tables; index += 1) {
    const flags = file[at++];
    const known = flags & 0x3f;
    const tag = known === 63 ? file.toString("latin1", at, (at += 4)) : KNOWN[known] ?? `#${known}`;
    const original = base128();
    // glyf and loca are stored transformed unless they say otherwise (version 3); every other table, when they say so.
    const transformed = tag === "glyf" || tag === "loca" ? flags >> 6 !== 3 : flags >> 6 !== 0;
    const stored = transformed ? base128() : original;
    if (tag === "cmap") cmapAt = offset;
    offset += stored;
  }
  assert.ok(cmapAt >= 0, "the font has a cmap");
  const data = brotliDecompressSync(file.subarray(at, at + file.readUInt32BE(20)));
  const cmap = data.subarray(cmapAt);
  const characters = new Set<number>();
  for (let index = 0; index < cmap.readUInt16BE(2); index += 1) {
    const sub = cmap.subarray(cmap.readUInt32BE(8 + index * 8));
    if (sub.readUInt16BE(0) !== 12) continue;
    for (let group = 0; group < sub.readUInt32BE(12); group += 1) {
      const first = sub.readUInt32BE(16 + group * 12);
      const last = sub.readUInt32BE(20 + group * 12);
      for (let code = first; code <= last; code += 1) characters.add(code);
    }
  }
  return characters;
}

test("the document carries a font with every math letter, and only asks it for those", () => {
  const characters = charactersOf("src/app/fonts/stix-two-math-alphanumeric.woff2");
  const missing: string[] = [];
  for (let code = 0x1d400; code <= 0x1d7ff; code += 1) {
    // Assigned characters only: the block has a few places Unicode left empty.
    if (/\P{Cn}/u.test(String.fromCodePoint(code)) && !characters.has(code)) missing.push(code.toString(16));
  }
  assert.deepEqual(missing, []);
  for (const letter of "𝜏𝜑𝜇𝜙") assert.ok(characters.has(letter.codePointAt(0) ?? 0));
  // It never takes a character of the document's own letter: a concluded valuation prints the rest as before.
  assert.ok([...characters].every((code) => code >= 0x1d400 && code <= 0x1d7ff));
  assert.match(readFileSync("src/app/document-fonts.ts", "utf8"), /stix-two-math-alphanumeric\.woff2[\s\S]*'Symbols STIX Two'[\s\S]*U\+1D400-1D7FF/);
});

test("every letter of the document falls back on it before the system's fonts", () => {
  for (const typeface of DOCUMENT_TYPEFACES) assert.match(typeface.family, new RegExp(`, ${SYMBOLS_FAMILY}, (sans-)?serif$`), typeface.name);
  const css = readFileSync("src/app/globals.css", "utf8");
  assert.match(css, /--font-document: var\(--font-geist-sans\), Arial, 'Symbols STIX Two', sans-serif;/);
  assert.match(css, /--font-sans: var\(--font-plex-sans\), 'Symbols STIX Two', /);
});
