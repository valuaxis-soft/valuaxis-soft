/**
 * The Diario Oficial de la Federación by its own RSS summary
 * (https://dof.gob.mx/website/sumarios/sumario_31dias.xml, the feed of its
 * «Filtros RSS» page; checked on 2 Dec 2026): the title (the issuing office),
 * the description (the name of the document), the link and the date of each
 * publication of the last days. Only the feed is read: the pages of the
 * documents are not opened (the DOF's robots.txt keeps them out of crawlers),
 * the post links them.
 */

const DOF_FEED = "https://dof.gob.mx/website/sumarios/sumario_31dias.xml";
const TIMEOUT_MS = 30_000;
/** The feed weighs about 4 MB: anything far bigger is not it. */
const MAX_BYTES = 20_000_000;

export type DofItem = {
  /** The DOF's own code of the document: the key that keeps it from being drafted twice. */
  code: string;
  office: string;
  title: string;
  url: string;
  /** yyyy-mm-dd. */
  date: string;
};

/**
 * Words of what matters to whoever values: real estate, construction,
 * prices and rates, the federal real estate, the rules of valuation.
 * Each one found weighs one; a document of an issuing office that always
 * matters (INDAABIN, SHF, Banxico, INEGI) weighs two more.
 */
const RELEVANT = [
  "avaluo", "valuacion", "valuador", "inmueble", "inmobiliari", "bienes nacionales", "patrimonio inmobiliario", "catastr", "predial",
  "vivienda", "infonavit", "fovissste", "hipotec", "construccion", "obra publica", "precios unitarios", "arrendamiento", "renta",
  "tipo de cambio", "unidad de inversion", "udi", "inflacion", "indice nacional de precios", "tasa de interes", "suelo", "desarrollo urbano",
  "ordenamiento territorial", "expropiacion", "ejid", "agrari", "maquinaria", "norma oficial mexicana", "nmx",
];
const KEY_OFFICES = ["indaabin", "instituto de administracion y avaluos", "sociedad hipotecaria federal", "banco de mexico", "instituto nacional de estadistica"];

const plain = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

export function dofRelevance(item: Pick<DofItem, "office" | "title">): number {
  const text = plain(`${item.office} ${item.title}`);
  const office = plain(item.office);
  return RELEVANT.filter((word) => new RegExp(String.raw`\b${word}`).test(text)).length + (KEY_OFFICES.some((name) => office.includes(name)) ? 2 : 0);
}

/**
 * The notices the DOF repeats every day or fortnight (the exchange rate, the
 * TIIE, the UDI, the CPP): the monitor already shows their figures.
 */
const ROUTINE = [
  "tipo de cambio para solventar", "tasas de interes interbancarias", "tasa de interes interbancaria", "valor de la unidad de inversion", "valores de la unidad de inversion",
  "costo de captacion", "costo porcentual promedio", "indice nacional de precios al consumidor", "equivalencia de las monedas",
];

const MARKS: Record<string, string> = { acute: "\u0301", grave: "\u0300", tilde: "\u0303", uml: "\u0308", circ: "\u0302" };
const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", iexcl: "¡", iquest: "¿", ordm: "º", ordf: "ª", deg: "°", laquo: "«", raquo: "»", ndash: "–", mdash: "—" };

/** «Colaboraci&oacute;n» → «Colaboración»: the feed escapes its accents as HTML. */
export function decodeEntities(text: string) {
  return text.replace(/&(#\d{1,6}|#x[\da-f]{1,6}|[a-z]+);/gi, (whole, name: string) => {
    if (name[0] === "#") {
      const code = name[1] === "x" || name[1] === "X" ? Number.parseInt(name.slice(2), 16) : Number(name.slice(1));
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : whole;
    }
    const accented = /^([a-z])(acute|grave|tilde|uml|circ)$/i.exec(name);
    if (accented) return `${accented[1]}${MARKS[accented[2].toLowerCase()]}`.normalize("NFC");
    return NAMED[name.toLowerCase()] ?? whole;
  });
}

const entity = (text: string) =>
  decodeEntities(text.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1"))
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const tag = (item: string, name: string) => entity(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(item)?.[1] ?? "");

/** The items of the feed; one without its link of dof.gob.mx, its code or its date is left out. */
export function parseDofFeed(xml: string): DofItem[] {
  const items: DofItem[] = [];
  for (const match of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const url = tag(match[1], "link");
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      continue;
    }
    if (parsed.protocol !== "https:" || !/(^|\.)dof\.gob\.mx$/.test(parsed.hostname)) continue;
    const code = parsed.searchParams.get("codigo");
    const date = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(tag(match[1], "valueDate") || parsed.searchParams.get("fecha") || "");
    const title = tag(match[1], "description");
    if (!code || !/^\d+$/.test(code) || !date || !title) continue;
    items.push({ code, office: tag(match[1], "title"), title: title.slice(0, 600), url: parsed.href, date: `${date[3]}-${date[2]}-${date[1]}` });
  }
  return items;
}

/** The relevant documents of the last `days`, the most relevant and newest first. */
export function relevantDofItems(items: readonly DofItem[], now: Date, days = 7): Array<DofItem & { relevance: number }> {
  const since = new Date(now.getTime() - days * 86_400_000).toISOString().slice(0, 10);
  const seen = new Set<string>();
  return [...items]
    .sort((a, b) => b.date.localeCompare(a.date))
    // Calls for tenders and judicial or private notices are not news for whoever values.
    .filter((item) => item.date >= since && !/^(convocatorias|avisos)\b/.test(plain(item.office)) && !ROUTINE.some((words) => plain(item.title).includes(words)))
    // The same document for several states or offices, once: the newest.
    .filter((item) => {
      const key = plain(item.title).slice(0, 120);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map((item) => ({ ...item, relevance: dofRelevance(item) }))
    .filter((item) => item.relevance >= 2)
    .sort((a, b) => b.relevance - a.relevance || b.date.localeCompare(a.date));
}

/** The feed, decoded from its ISO-8859-1. A failure is no documents: the batch goes on with the rest. */
export async function readDofFeed(): Promise<DofItem[]> {
  try {
    const response = await fetch(process.env.DOF_FEED_URL?.trim() || DOF_FEED, { signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length > MAX_BYTES) throw new Error("feed too large");
    const head = new TextDecoder("latin1").decode(bytes.slice(0, 200));
    const encoding = /encoding="utf-8"/i.test(head) ? "utf-8" : "latin1";
    return parseDofFeed(new TextDecoder(encoding).decode(bytes));
  } catch (error) {
    console.warn(`[BLOG_DOF] ${error instanceof Error ? error.message : "failure"}`);
    return [];
  }
}
