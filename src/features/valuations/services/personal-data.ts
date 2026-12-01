/**
 * The personal data that never travel with «Importar» or a template «con
 * datos»: names of people, phones and emails (Álvaro, video 8.5, 1:16: «nombres
 * de personas, pues no, ni teléfonos de contacto, ni correos»). Everything
 * else (the address, the land use, the boundaries, the characteristics, the
 * tables) does.
 *
 * A concept is personal by its title (Solicitante, Propietario, Teléfono…);
 * in any other text, an email or a phone number written inside is taken out.
 *
 * Pure: no side effects.
 */

const normalized = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Words of a title that name a person or a way to reach one. */
const PERSONAL_TITLE = new RegExp(
  [
    "solicitante", "propietari[oa]s?", "cliente", "contacto", "telefonos?", "tel", "cel", "celular", "movil",
    "whatsapp", "correos?", "email", "e mail", "mail", "curp", "rfc", "representante", "apoderad[oa]", "atencion",
    "anunciante", "vendedor", "arrendatari[oa]", "inquilin[oa]", "ocupante", "acreditad[oa]", "deudor",
  ].map((word) => `(?:^| )${word}(?: |$)`).join("|"),
);

const NAME_TITLE = /(?:^| )(?:solicitante|propietari[oa]s?|cliente|representante|apoderad[oa]|atencion|vendedor|arrendatari[oa]|inquilin[oa]|ocupante|acreditad[oa]|deudor)(?: |$)/;

/** The concept holds a person's name, by its title (not a phone or an email, nor «Lugar y fecha de solicitud»). */
export function isPersonalNameTitle(title: string): boolean {
  const words = normalized(title);
  if (/(?:^| )(?:telefono|tel|cel|correo|email|mail|rfc|curp|domicilio|direccion|fecha)(?: |$)/.test(words)) return false;
  return NAME_TITLE.test(words) || words === "nombre" || words === "nombre completo";
}

/** The concept or column holds a person's name, phone or email, by its title. */
export function isPersonalDataTitle(title: string): boolean {
  const words = normalized(title);
  // «Nombre» alone is a person's; «Nombre del fraccionamiento» is not.
  return PERSONAL_TITLE.test(words) || words === "nombre" || words === "nombre completo";
}

const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/gu;
const comparable = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/**
 * The text without the names given (the applicant, the owner, the client):
 * written with or without accents or capitals. A single short word is left,
 * so a client called «Banco» does not take the word out of every text.
 */
export function withoutNames(text: string, names: readonly string[]): string {
  let next = text.normalize("NFC");
  for (const name of names.flatMap(nameForms)) {
    const pattern = phrasePattern(name);
    if (!pattern) continue;
    const plain = plainLetters(next);
    const letters = [...next];
    const matches = [...plain.matchAll(pattern)].reverse();
    for (const match of matches) {
      const start = [...plain.slice(0, match.index)].length;
      letters.splice(start, [...match[0]].length, NAME_LEFT_OUT);
    }
    next = letters.join("");
  }
  return next;
}

/** A name, and without the title before it («Arq. Ana Ruiz» → «Ana Ruiz»). */
function nameForms(name: string): string[] {
  const bare = name.trim().replace(/^(?:\p{L}{1,5}\.\s*)+/u, "");
  return bare && bare !== name.trim() ? [name, bare] : [name];
}

/** Each letter of the text as one letter to compare, so the positions are kept. */
const plainLetters = (text: string) => [...text].map((letter) => comparable(letter) || letter).map((letter) => (letter.length === 1 ? letter : letter[0])).join("");

/** Finds the phrase as whole words, whatever is written between them; null for one too short to be told. */
function phrasePattern(phrase: string): RegExp | null {
  const words = comparable(phrase).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  if (words.length < 2 && words.join("").length < 8) return null;
  return new RegExp(`(?<![\\p{L}\\p{N}])${words.join("[^\\p{L}\\p{N}]+")}(?![\\p{L}\\p{N}])`, "gu");
}

/** Whether the text says the phrase (a name, a street, a folio), with or without accents or capitals. */
export function mentions(text: string, phrase: string): boolean {
  return nameForms(phrase).some((form) => {
    const pattern = phrasePattern(form);
    return pattern ? pattern.test(plainLetters(text.normalize("NFC"))) : false;
  });
}

/** What stays where a person's name was. */
export const NAME_LEFT_OUT = "________";

/** A run of digits with the separators phones are written with: a phone when it holds 10 to 13 digits. */
const PHONE_CANDIDATE = /\+?\(?\d[\d\s().-]{8,}\d/g;

const isPhone = (candidate: string) => {
  const digits = candidate.replace(/\D/g, "").length;
  return digits >= 10 && digits <= 13;
};

/** The text without the emails and phone numbers written in it. */
export function withoutContactData(text: string): string {
  if (!text) return text;
  const cleaned = text.replace(EMAIL, "").replace(PHONE_CANDIDATE, (candidate) => (isPhone(candidate) ? "" : candidate));
  if (cleaned === text) return text;
  return cleaned.replace(/[ \t]{2,}/g, " ").replace(/\s+([,.;:])/g, "$1").trim();
}
