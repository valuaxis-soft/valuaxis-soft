import { Arimo, Carlito, Gelasio, Jost, Open_Sans, Tinos } from "next/font/google";
import localFont from "next/font/local";

// The letters a dictamen may choose besides its own (services/document-typography.ts). All open
// (Arimo, Tinos, Carlito, Open Sans, Jost and Gelasio: SIL OFL), downloaded at build time and served
// from our own origin; not preloaded: a browser brings only the one a document uses.
// Next reads these calls at build time, so each option is written out.
const arimo = Arimo({ subsets: ["latin"], style: ["normal", "italic"], variable: "--font-arimo", preload: false });
const carlito = Carlito({ subsets: ["latin"], weight: ["400", "700"], style: ["normal", "italic"], variable: "--font-carlito", preload: false });
const gelasio = Gelasio({ subsets: ["latin"], style: ["normal", "italic"], variable: "--font-gelasio", preload: false });
const jost = Jost({ subsets: ["latin"], style: ["normal", "italic"], variable: "--font-jost", preload: false });
const openSans = Open_Sans({ subsets: ["latin"], style: ["normal", "italic"], variable: "--font-open-sans", preload: false });
const tinos = Tinos({ subsets: ["latin"], weight: ["400", "700"], style: ["normal", "italic"], variable: "--font-tinos", preload: false });
// The letter of the formulas («Agregar → Fórmula»): STIX Two Math (SIL OFL, fonts/stix-two-math-OFL.txt), a subset of
// 57 KB with its MATH table (without U+21D4, which breaks that table in a subset), which fractions, roots and the brackets that grow need on any machine, the server too.
const formulas = localFont({
  src: "./fonts/stix-two-math.woff2",
  variable: "--font-formulas",
  preload: false,
  adjustFontFallback: false,
  declarations: [{ prop: "font-family", value: "'Formulas STIX Two'" }],
});

export const DOCUMENT_FONT_VARIABLES = [arimo, carlito, gelasio, jost, openSans, tinos, formulas].map((font) => font.variable).join(" ");
