/**
 * Fills the blanks («______») of the lawyer's documents with the provider's
 * data and writes the files that `pnpm legal:publish` takes. It never touches
 * the database nor docs/legal: it only writes copies, where nothing but the
 * blanks changes.
 *
 *   pnpm legal:fill --datos <datos.json> [<documento>…] [--salida <carpeta>]
 *
 * <datos.json>: the provider's data, kept outside the repository, e.g.
 * {"domicilio": "…", "sitio": "…", "correoAtencion": null, …} (the keys are
 * those of LEGAL_BLANK_FIELDS, legal-blanks.ts; null or absent keeps the blank).
 *
 * Without documents, all of them. The folder defaults to tmp/legal (ignored by
 * git). For each document it says which data it filled and which are still
 * missing: a file with blanks is still refused by legal:publish.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { LEGAL_BLANK_FIELDS, fillLegalBlanks, parseLegalBlankValues } from "../../src/features/legal/legal-blanks";
import { LEGAL_DOCUMENT_KEYS, isLegalDocumentKey } from "../../src/features/legal/legal-documents";

const USAGE = `Uso: pnpm legal:fill --datos <datos.json> [<documento>…] [--salida <carpeta>]\n     documento: ${LEGAL_DOCUMENT_KEYS.join(" | ")}`;

async function main() {
  const args = process.argv.slice(2);
  let output = "tmp/legal";
  let dataFile = "";
  const documents: string[] = [];
  for (let index = 0; index < args.length; index += 1) {
    if (args[index] === "--salida") output = args[++index] ?? "";
    else if (args[index] === "--datos") dataFile = args[++index] ?? "";
    else documents.push(args[index]);
  }
  const keys = documents.length ? documents : [...LEGAL_DOCUMENT_KEYS];
  if (!output || !dataFile || keys.some((key) => !isLegalDocumentKey(key))) {
    console.error(USAGE);
    process.exitCode = 1;
    return;
  }
  const values = parseLegalBlankValues(await readFile(dataFile, "utf8"));
  await mkdir(output, { recursive: true });
  const pending = new Set<string>();
  for (const key of keys) {
    const fill = fillLegalBlanks(await readFile(path.join("docs/legal", `${key}.md`), "utf8"), values);
    const file = path.join(output, `${key}.md`);
    await writeFile(file, fill.text);
    const names = (fields: string[]) => fields.map((field) => LEGAL_BLANK_FIELDS[field as keyof typeof LEGAL_BLANK_FIELDS]).join(", ");
    console.log(`\n${key} → ${file}`);
    console.log(fill.filled.length ? `  llenados: ${names(fill.filled)}` : "  sin espacios llenados");
    if (fill.missing.length) console.log(`  faltan: ${names(fill.missing)}`);
    for (const words of fill.unknown) console.log(`  espacio sin identificar después de «…${words}»`);
    fill.missing.forEach((field) => pending.add(field));
    if (fill.unknown.length) pending.add("unknown");
  }
  console.log(pending.size
    ? `\nTodavía hay espacios en blanco: legal:publish no los publica hasta llenarlos (agrega los datos a ${dataFile}).`
    : "\nSin espacios en blanco: revisa cada archivo y publícalo con pnpm legal:publish <documento> <archivo>.");
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
