import { z } from "zod";

const envObject = z.object({
  DATABASE_URL: z.string().min(1),

  APP_URL: z.string().optional(),

  EMAIL_PROVIDER: z.enum(["development", "ses", "resend"]).optional(),
  /** Not read by the code; kept because an old production.env defines it. The sender is EMAIL_FROM_ADDRESS. */
  EMAIL_FROM: z.string().optional(),
  /** Sender of every email, for any provider; falls back to SES_FROM_EMAIL / SES_FROM_NAME. */
  EMAIL_FROM_ADDRESS: z.string().optional(),
  EMAIL_FROM_NAME: z.string().optional(),
  /** Where replies to system emails go (the dictamen replies go to the firm). Optional. */
  EMAIL_REPLY_TO: z.string().optional(),
  /** Server-only key of Resend; required with EMAIL_PROVIDER=resend. */
  RESEND_API_KEY: z.string().optional(),
  AWS_SES_REGION: z.string().optional(),
  AWS_SES_ACCESS_KEY_ID: z.string().optional(),
  AWS_SES_SECRET_ACCESS_KEY: z.string().optional(),
  SES_FROM_EMAIL: z.string().optional(),
  SES_FROM_NAME: z.string().optional(),

  STORAGE_DRIVER: z.enum(["local", "s3"]).default("local"),
  AWS_S3_BUCKET: z.string().optional(),
  AWS_S3_REGION: z.string().optional(),
  AWS_S3_ENDPOINT: z.string().url().optional().or(z.literal("")),
  AWS_S3_ACCESS_KEY_ID: z.string().optional(),
  AWS_S3_SECRET_ACCESS_KEY: z.string().optional(),

  /** Compatibilidad temporal durante la migración a credenciales por servicio. */
  AWS_REGION: z.string().optional(),
  AWS_ACCESS_KEY_ID: z.string().optional(),
  AWS_SECRET_ACCESS_KEY: z.string().optional(),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  GOOGLE_REDIRECT_URI: z.string().optional(),
  /**
   * Browser key for Google Maps (Maps JavaScript API), read at runtime. Optional: without it the
   * croquis panel says maps are not configured and the demonstration draws its own map.
   * Restricted by referrer; see docs/OPERACION.md, section 7.
   */
  GOOGLE_MAPS_API_KEY: z.string().optional(),
  /**
   * Key the server uses for the Maps Static and Geocoding APIs (the croquis images and the address
   * search). A referrer-restricted key does not work from the server, so this one is restricted by
   * IP or not at all. Optional: without it the server uses GOOGLE_MAPS_API_KEY.
   */
  GOOGLE_MAPS_SERVER_KEY: z.string().optional(),
  /**
   * Campaign measurement (integral privacy notice, 9.1), read at runtime: Meta's pixel id (digits) and
   * Google's tag ids (G-…, AW-…, GT-…; comma-separated for more than one). Optional: without both there
   * is no cookie banner and no tag. With them, nothing loads until the visitor accepts. docs/OPERACION.md.
   */
  META_PIXEL_ID: z.string().regex(/^\d{6,20}$/, "META_PIXEL_ID es el número del píxel de Meta").optional().or(z.literal("")),
  GOOGLE_TAG_ID: z
    .string()
    .regex(/^\s*(?:G|AW|GT|DC)-[A-Z0-9]{4,20}\s*(?:,\s*(?:G|AW|GT|DC)-[A-Z0-9]{4,20}\s*)*$/, "GOOGLE_TAG_ID es una o varias etiquetas de Google (G-…, AW-…) separadas por comas")
    .optional()
    .or(z.literal("")),
  NEXT_PUBLIC_APP_URL: z.string().optional(),
  UPLOAD_DIR: z.string().default("public/uploads"),
  MAX_UPLOAD_SIZE_MB: z.coerce.number().positive().default(10),
  TEST_EMAIL_TO: z.string().optional(),
  /** Chromium that prints the dictamen to PDF; the image sets /usr/bin/chromium. */
  CHROMIUM_PATH: z.string().optional(),
  /** Where that Chromium reaches this app; defaults to http://127.0.0.1:$PORT. */
  INTERNAL_APP_URL: z.string().url().optional().or(z.literal("")),
  /** Stripe is optional: without the secret key the app runs with payments not enabled. */
  STRIPE_SECRET_KEY: z.string().optional(),
  /** Signing secret of the webhook endpoint; without it the webhook rejects everything. */
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
  /** Valuaxis' own customer portal configuration (bpc_...), printed by pnpm stripe:sync. */
  STRIPE_PORTAL_CONFIGURATION: z.string().optional(),
  /**
   * Facturapi secret key (sk_live_… or sk_test_…): CFDI invoices of the package purchases.
   * Optional: without it nothing is invoiced and the page says so (docs/COBRO.md).
   */
  FACTURAPI_KEY: z.string().optional(),
  /** Tests and local checks only: a fake Facturapi. Empty uses https://www.facturapi.io/v2. */
  FACTURAPI_BASE_URL: z.string().url().optional().or(z.literal("")),
  /** c_ClaveProdServ of the invoice concept; empty uses 81112106. To be confirmed by the accountant. */
  INVOICE_PRODUCT_KEY: z.string().regex(/^\d{8}$/).optional().or(z.literal("")),
  /** c_ClaveUnidad of the invoice concept; empty uses E48 (Unidad de servicio). */
  INVOICE_UNIT_KEY: z.string().regex(/^[A-Z0-9]{2,3}$/).optional().or(z.literal("")),
  /** The AI assistance is optional: without the key its buttons do not render and its routes answer "no habilitado". */
  ANTHROPIC_API_KEY: z.string().optional(),
  /** Model overrides; empty uses the defaults of src/infrastructure/ai/anthropic-gateway.ts. */
  AI_EXTRACTION_MODEL: z.string().optional(),
  AI_DRAFTING_MODEL: z.string().optional(),
  /**
   * «Buscar con IA» in the search of comparables: "true" turns it on. Each search runs the provider's
   * web search and costs far more than the other assisted features, so it is off unless asked for.
   */
  AI_COMPARABLE_SEARCH_ENABLED: z.string().optional(),
  AI_SEARCH_MODEL: z.string().optional(),
  /**
   * Key of the HMAC that stores the CURP of an accreditation (docs/ACREDITACION.md).
   * Optional; without it the CURP is kept as a plain SHA-256, weaker. Never change it once set.
   */
  ACCREDITATION_HASH_SECRET: z.string().min(32).optional().or(z.literal("")),
  /**
   * Emails of the platform operators, comma-separated, case-insensitive: they open the registry of
   * every user (/operador/usuarios). Without it nobody is an operator. Read on each request by
   * src/features/operator/operator-access.ts; see docs/AUTHORIZATION.md.
   */
  /**
   * The support WhatsApp number the platform shows (Términos y condiciones 1.1 and 9.2), 10 digits
   * or with +52. Optional: empty, «Ayuda y soporte» and the footer show the email only.
   */
  SUPPORT_WHATSAPP: z
    .string()
    .optional()
    .refine((value) => !value?.trim() || /^\+?[\d\s()-]{10,20}$/.test(value.trim()), {
      message: "SUPPORT_WHATSAPP debe ser un teléfono a 10 dígitos o con lada internacional",
    }),
  OPERATOR_EMAILS: z
    .string()
    .optional()
    .refine((value) => !value?.trim() || value.split(",").every((email) => !email.trim() || /^[^\s@,]+@[^\s@,]+$/.test(email.trim())), {
      message: "OPERATOR_EMAILS debe ser una lista de correos separados por comas",
    }),
  /**
   * Emails of who writes the public blog (/publicaciones), comma-separated, case-insensitive. Apart
   * from OPERATOR_EMAILS: publishing opens nothing else, and an operator does not publish unless
   * listed here. Without it nobody publishes. Read by src/features/blog/blog-access.ts; docs/BLOG.md.
   */
  BLOG_PUBLISHER_EMAILS: z
    .string()
    .optional()
    .refine((value) => !value?.trim() || value.split(",").every((email) => !email.trim() || /^[^\s@,]+@[^\s@,]+$/.test(email.trim())), {
      message: "BLOG_PUBLISHER_EMAILS debe ser una lista de correos separados por comas",
    }),
  /**
   * Token of the Banco de México SIE API (64 characters; free, asked at banxico.org.mx/SieAPIRest/service/v1/token):
   * the exchange rate, rates and UDI of the blog's monitor and AI drafts (docs/BLOG.md). Optional: without it those series are skipped.
   */
  BANXICO_TOKEN: z.string().optional(),
  /** Token of INEGI's Banco de Indicadores API (free, asked at inegi.org.mx): INPC, IGAE and PIB. Optional, like BANXICO_TOKEN. */
  INEGI_TOKEN: z.string().optional(),
  /** Tests and local checks only: fakes of the Banxico and INEGI APIs and of the DOF summary feed. Empty uses the real ones. */
  BANXICO_API_BASE_URL: z.string().url().optional().or(z.literal("")),
  INEGI_API_BASE_URL: z.string().url().optional().or(z.literal("")),
  DOF_FEED_URL: z.string().url().optional().or(z.literal("")),
  /**
   * Phone verification with Twilio Verify (docs/OPERACION.md, section 15). Optional: without the
   * three values «Mi cuenta» says it is not enabled yet and nothing asks for the phone.
   */
  TWILIO_ACCOUNT_SID: z.string().optional(),
  TWILIO_AUTH_TOKEN: z.string().optional(),
  TWILIO_VERIFY_SERVICE_SID: z.string().optional(),
  /** Local trials only: a fake Verify API in place of Twilio's. Ignored in production. */
  TWILIO_API_BASE_URL: z.string().url().optional().or(z.literal("")),
  /** "true": creating a valuation requires a verified phone. Ignored while the Twilio keys are missing. */
  PHONE_VERIFICATION_REQUIRED: z.string().optional(),
  /**
   * "true" once the lawyer released the legal documents (docs/LEGAL.md): an account that has not
   * accepted the published versions that ask for it sees them before any private page. Off by
   * default: sign-up records the boxes either way, and drafts are never required.
   */
  LEGAL_ACCEPTANCE_REQUIRED: z.string().optional(),
  /**
   * "true" turns on the player inside «Tutoriales» (/tutoriales): «Ver aquí» frames the video from
   * youtube-nocookie.com, and only that page's CSP lets the frame in. Off by default: the page only links
   * to YouTube until the privacy notice names it (docs/LEGAL.md, «Tutoriales»).
   */
  TUTORIALS_EMBED_ENABLED: z.string().optional(),
  /**
   * Who takes a change of the valuation's format on opening (src/features/valuations/services/layout-refresh.ts):
   * "all" (default, the tuning phase) every valuation not concluded; "new" only those created since the
   * change shipped, the others with «Actualizar formato». Concluded valuations never change.
   */
  VALUATION_LAYOUT_REFRESH: z.enum(["all", "new"]).optional().or(z.literal("")),
  /**
   * "true" lets `pnpm accounts:inactivity --apply` email and disable the accounts without valuations for
   * three months (src/features/account/standing/inactivity.service.ts). Off: the script only counts.
   */
  ACCOUNT_INACTIVITY_ENABLED: z.string().optional(),
  /**
   * "true" lets `pnpm valuations:retention --apply` email thirty days before a concluded valuation's retention expires
   * and suppress it once expired, keeping its folio in the account's history
   * (src/features/valuations/retention/retention.service.ts). Off: it only counts.
   */
  VALUATION_RETENTION_ENABLED: z.string().optional(),
});

const envSchema = envObject.superRefine((value, context) => {
  if (value.EMAIL_PROVIDER === "resend" && !value.RESEND_API_KEY) {
    context.addIssue({ code: "custom", path: ["RESEND_API_KEY"], message: "EMAIL_PROVIDER=resend requiere RESEND_API_KEY" });
  }
});

export type Env = z.infer<typeof envSchema>;

/**
 * A running production server must not start with a broken configuration, so
 * invalid variables throw. `next build` imports modules without the runtime
 * environment, and local tooling may run without every variable, so those only
 * warn and fall back to the defaults.
 */
function loadEnv(): Env {
  const result = envSchema.safeParse(process.env);
  if (result.success) return result.data;

  const problems = result.error.flatten().fieldErrors;
  const isBuild = process.env.NEXT_PHASE === "phase-production-build";
  if (process.env.NODE_ENV === "production" && !isBuild) {
    throw new Error(`Invalid environment variables: ${JSON.stringify(problems)}`);
  }
  console.warn("Invalid environment variables:", problems);
  return envObject.partial({ DATABASE_URL: true }).parse({}) as Env;
}

export const env = loadEnv();
