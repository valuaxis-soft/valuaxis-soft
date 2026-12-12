import { legalDocumentHref } from "./legal-documents";

/**
 * The legal links of every footer, public and private (matrix, permanent
 * links; Terms 1.5): the Terms with their License, the commercial policies,
 * the AI annex, the integral privacy notice, the dissociated-information
 * policy and «Avisos de terceros». Each opens the version in force.
 */
export const LEGAL_FOOTER_LINKS = [
  { href: legalDocumentHref("terminos"), label: "Términos y condiciones" },
  { href: legalDocumentHref("licencia"), label: "Licencia de uso" },
  { href: legalDocumentHref("politicas-comerciales"), label: "Políticas comerciales" },
  { href: legalDocumentHref("anexo-ia"), label: "Anexo de IA" },
  { href: legalDocumentHref("privacidad-integral"), label: "Aviso de privacidad" },
  { href: legalDocumentHref("informacion-disociada"), label: "Información disociada" },
  { href: "/legal/avisos-de-terceros", label: "Avisos de terceros" },
] as const;
