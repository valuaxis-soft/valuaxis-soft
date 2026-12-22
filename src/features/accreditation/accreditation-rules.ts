/**
 * Pure rules of the professional accreditation (docs/ACREDITACION.md): the
 * states, the SEP verification URL a constancia's QR carries, how a name read
 * from the SEP is compared with the user's, and what an upload ends in.
 */

export const ACCREDITATION_STATUSES = ["NO_ACREDITADO", "EN_REVISION", "ACREDITADO", "RECHAZADO"] as const;
export type AccreditationStatus = (typeof ACCREDITATION_STATUSES)[number];

export function toAccreditationStatus(value: string | null | undefined): AccreditationStatus {
  return (ACCREDITATION_STATUSES as readonly string[]).includes(value ?? "") ? (value as AccreditationStatus) : "NO_ACREDITADO";
}

/* ------------------------------------------------------------------ */
/*  The URL in the QR                                                  */
/* ------------------------------------------------------------------ */

export const SEP_VERIFICATION_HOST = "cedulaprofesional.sep.gob.mx";
export const SEP_VERIFICATION_PATH = "/cedula-profesional/validar-folio";

/** CURP: 4 letters, birth date, sex (H, M or X), state, 3 consonants, homonymy digit or letter and check digit. */
const CURP_PATTERN = /^[A-Z][AEIOUX][A-Z]{2}\d{6}[HMX][A-Z]{2}[B-DF-HJ-NP-TV-Z]{3}[A-Z\d]\d$/;
/** The constancia's folio: digits only (the SEP's own form pads it to 9). */
const FOLIO_PATTERN = /^\d{6,12}$/;

export type SepVerificationLink = {
  /** Rebuilt from the parts checked here, never the scanned text as is. */
  url: string;
  curp: string;
  folio: string;
};

export type SepLinkResult = { ok: true; link: SepVerificationLink } | { ok: false; reason: string };

/**
 * Accepts only `https://cedulaprofesional.sep.gob.mx/cedula-profesional/validar-folio?curp=…&id=…`:
 * https, that exact host (no look-alikes such as `cedulaprofesional.sep.gob.mx.evil.com`), no
 * port or credentials, that exact path, one CURP and one numeric folio.
 */
export function parseSepVerificationUrl(text: string): SepLinkResult {
  const raw = text.trim();
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { ok: false, reason: "El código QR no contiene una dirección web." };
  }
  if (url.protocol !== "https:") return { ok: false, reason: "La dirección del código QR no es segura (https)." };
  if (url.hostname !== SEP_VERIFICATION_HOST || url.port !== "" || url.username !== "" || url.password !== "") {
    return { ok: false, reason: `El código QR no lleva a ${SEP_VERIFICATION_HOST}: no es de una constancia de la SEP.` };
  }
  if (url.pathname !== SEP_VERIFICATION_PATH) {
    return { ok: false, reason: "El código QR no es el de validación de la Constancia de Situación Profesional." };
  }
  const curps = url.searchParams.getAll("curp");
  const folios = url.searchParams.getAll("id");
  if (curps.length !== 1 || folios.length !== 1) {
    return { ok: false, reason: "El código QR no trae una CURP y un folio." };
  }
  const curp = curps[0].trim().toUpperCase();
  const folio = folios[0].trim();
  if (!CURP_PATTERN.test(curp)) return { ok: false, reason: "La CURP del código QR no es válida." };
  if (!FOLIO_PATTERN.test(folio)) return { ok: false, reason: "El folio del código QR no es válido." };
  const canonical = new URL(`https://${SEP_VERIFICATION_HOST}${SEP_VERIFICATION_PATH}`);
  canonical.searchParams.set("curp", curp);
  canonical.searchParams.set("id", folio);
  return { ok: true, link: { url: canonical.toString(), curp, folio } };
}

/** The first SEP link among the texts read from an upload, or why none is one. */
export function findSepVerificationLink(texts: string[]): SepLinkResult {
  if (!texts.length) {
    return {
      ok: false,
      reason: "No encontramos un código QR legible. Sube una foto nítida y completa del código QR de tu constancia, o el PDF original.",
    };
  }
  let firstFailure: SepLinkResult | null = null;
  for (const text of texts) {
    const result = parseSepVerificationUrl(text);
    if (result.ok) return result;
    firstFailure ??= result;
  }
  return firstFailure!;
}

/* ------------------------------------------------------------------ */
/*  Names                                                              */
/* ------------------------------------------------------------------ */

/** Particles that some records write and others leave out. */
const NAME_PARTICLES = new Set(["DE", "DEL", "LA", "LAS", "LOS", "Y", "VAN", "VON", "DA", "DI"]);

/** Upper case, no accents, letters only, without particles: "José de la Peña" → ["JOSE", "PENA"]. */
export function normalizeNameTokens(name: string): string[] {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z\s]/g, " ")
    .split(/\s+/)
    .filter((token) => token.length > 0 && !NAME_PARTICLES.has(token));
}

/**
 * Whether the name the SEP shows is reasonably the user's: same words in any
 * order, accents and particles aside, allowing one word more on either side
 * (a second given name or a second surname left out), with at least two words
 * in common.
 */
export function namesMatch(userName: string, sepName: string): boolean {
  const user = normalizeNameTokens(userName);
  const sep = normalizeNameTokens(sepName);
  if (user.length < 2 || sep.length < 2) return false;
  const [shorter, longer] = user.length <= sep.length ? [user, sep] : [sep, user];
  if (longer.length - shorter.length > 1) return false;
  const pool = [...longer];
  for (const token of shorter) {
    const index = pool.indexOf(token);
    if (index < 0) return false;
    pool.splice(index, 1);
  }
  return true;
}

/* ------------------------------------------------------------------ */
/*  Outcome of an upload                                               */
/* ------------------------------------------------------------------ */

/** What the automatic check against the SEP could read. */
export type SepCheck =
  | { kind: "unavailable"; reason: string }
  | {
      kind: "read";
      validCedula: boolean;
      cedulaNumber: string | null;
      name: string | null;
      /** The grade the SEP shows, when it can be read; without it the grade is confirmed by hand. */
      grade?: AcademicGrade | null;
    };

export type AutomaticResult = "NO_DISPONIBLE" | "COINCIDE" | "NO_COINCIDE" | "CEDULA_NO_VALIDA";

export type AccreditationDecision = {
  status: Extract<AccreditationStatus, "ACREDITADO" | "EN_REVISION">;
  automatic: AutomaticResult;
  /** Why it went to review, for the administrator and the user. */
  reason: string | null;
  /** The grade that accredited it, stored with the accreditation. */
  grade: AcademicGrade | null;
};

/**
 * An upload accredits on its own only when the SEP could be read, the cédula
 * is valid, the name matches the user's and the user was never revoked.
 * Anything else goes to manual review. A constancia another account holds
 * never gets here (CONSTANCIA_HOLDING_STATES).
 */
/**
 * A constancia, and the cédula and CURP it carries, is recognized for one
 * account only: the first that uploaded it, while its request stands (in
 * review or accredited). Another account that uploads the same CURP, folio or
 * cédula is refused (Álvaro, 5 Dec 2026). A request that was rejected or
 * revoked lets it go, so the real holder can still upload it.
 */
export const CONSTANCIA_HOLDING_STATES = ["EN_REVISION", "ACREDITADO"] as const satisfies readonly AccreditationStatus[];

export const CONSTANCIA_TAKEN_MESSAGE =
  "Esta constancia ya está registrada en otra cuenta de Valuaxis Soft. Una constancia y su cédula solo se reconocen para una cuenta: la primera que la subió. Si eres su titular y no reconoces esa cuenta, escríbenos.";

export function decideAccreditation(input: {
  userName: string;
  check: SepCheck;
  previouslyRevoked: boolean;
}): AccreditationDecision {
  const { check } = input;
  const automatic: AutomaticResult =
    check.kind === "unavailable"
      ? "NO_DISPONIBLE"
      : !check.validCedula
        ? "CEDULA_NO_VALIDA"
        : check.name && namesMatch(input.userName, check.name)
          ? "COINCIDE"
          : "NO_COINCIDE";

  const review = (reason: string): AccreditationDecision => ({ status: "EN_REVISION", automatic, reason, grade: null });
  if (input.previouslyRevoked) return review("La acreditación de esta cuenta fue revocada antes; la revisa un administrador.");
  switch (automatic) {
    case "COINCIDE": {
      // The notice is removed only by a specialty, master's or doctorate in valuation (WA-03).
      const grade = check.kind === "read" ? check.grade ?? null : null;
      if (!grade) return review("Falta confirmar el grado: solo una especialidad, maestría o doctorado en valuación quitan la leyenda.");
      const problem = gradeProblem(grade);
      return problem ? review(problem) : { status: "ACREDITADO", automatic, reason: null, grade };
    }
    case "NO_DISPONIBLE":
      return review("La validación automática con la SEP no está disponible.");
    case "CEDULA_NO_VALIDA":
      return review("La SEP no muestra la cédula como válida.");
    case "NO_COINCIDE":
      return review("El nombre que muestra la SEP no coincide con el de la cuenta.");
  }
}

/* ------------------------------------------------------------------ */
/*  The grade of the constancia (WA-03)                                */
/* ------------------------------------------------------------------ */

/** The level of studies a constancia shows; an engineering degree is a licenciatura. */
export const ACADEMIC_LEVELS = ["LICENCIATURA", "ESPECIALIDAD", "MAESTRIA", "DOCTORADO"] as const;
export type AcademicLevel = (typeof ACADEMIC_LEVELS)[number];
export const ACADEMIC_LEVEL_LABELS: Record<AcademicLevel, string> = {
  LICENCIATURA: "Licenciatura o ingeniería",
  ESPECIALIDAD: "Especialidad",
  MAESTRIA: "Maestría",
  DOCTORADO: "Doctorado",
};

/** The levels that, in valuation, take the notice away: a graduate program, never the bachelor's degree. */
const GRADUATE_LEVELS: ReadonlySet<AcademicLevel> = new Set(["ESPECIALIDAD", "MAESTRIA", "DOCTORADO"]);

const plainText = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** "maestría", "Maestria", "ingeniería" (→ LICENCIATURA)…; null when it is not a level. */
export function parseAcademicLevel(text: string | null | undefined): AcademicLevel | null {
  const value = plainText(text ?? "");
  if (/^(licenciatura|ingenieria|ingeniero|licenciado|lic)$/.test(value)) return "LICENCIATURA";
  if (/^(especialidad|especializacion)$/.test(value)) return "ESPECIALIDAD";
  if (/^(maestria|master)$/.test(value)) return "MAESTRIA";
  if (/^(doctorado|doctor)$/.test(value)) return "DOCTORADO";
  return null;
}

/**
 * A program in valuation of any kind (inmuebles, industrial, maquinaria y
 * equipo, agropecuaria…) says so in its name: «Maestría en Valuación…»,
 * «Especialidad en Valuación Inmobiliaria». A suggestion for the reviewer,
 * who confirms it.
 */
export const looksLikeValuationProgram = (program: string | null | undefined) => /valuaci[oó]n|valuador|avaluo|avalúo/.test(plainText(program ?? ""));

export type AcademicGrade = { level: AcademicLevel; valuationProgram: boolean; program: string | null };

/**
 * Why a grade does not take the notice away, in the words of the rule agreed
 * with the client (11 nov 2026); null when it does: a specialty, master's or
 * doctorate in valuation.
 */
export function gradeProblem(grade: Pick<AcademicGrade, "level" | "valuationProgram">): string | null {
  if (!GRADUATE_LEVELS.has(grade.level)) {
    return `La constancia es de ${ACADEMIC_LEVEL_LABELS[grade.level].toLowerCase()}: la leyenda solo se quita con una especialidad, maestría o doctorado en valuación.`;
  }
  if (!grade.valuationProgram) {
    return `La ${ACADEMIC_LEVEL_LABELS[grade.level].toLowerCase()} no es en valuación: la leyenda solo se quita con una especialidad, maestría o doctorado en valuación.`;
  }
  return null;
}

/** The grade recorded with an accreditation; null on an account accredited before the rule (level pending confirmation). */
export function storedGrade(row: { SNivelAcademico: string | null; BProgramaValuacion: boolean | null; SProgramaAcademico: string | null }): AcademicGrade | null {
  const level = (ACADEMIC_LEVELS as readonly string[]).includes(row.SNivelAcademico ?? "") ? (row.SNivelAcademico as AcademicLevel) : null;
  return level ? { level, valuationProgram: row.BProgramaValuacion === true, program: row.SProgramaAcademico } : null;
}

/* ------------------------------------------------------------------ */
/*  The operator's review (/operador/usuarios/<id>)                    */
/* ------------------------------------------------------------------ */

/** The usual reasons to reject a request, offered as quick picks; any other text is fine too. */
export const ACCREDITATION_REJECTION_REASONS = [
  "La constancia no corresponde al titular de la cuenta.",
  "No se pudo verificar la constancia en la SEP.",
  "La cédula no es de especialidad, maestría o doctorado en valuación.",
] as const;

/** What the person reads while the request is in review, and what the operator promises (Álvaro, 22 Dec 2026). */
export const ACCREDITATION_REVIEW_TIME = "La revisión normalmente toma unas horas y como máximo 24 horas hábiles.";
