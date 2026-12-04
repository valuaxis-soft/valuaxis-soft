import { MAX_LOGIN_FAILURES_PER_IP } from "@/features/auth/constants/auth.constants";

/**
 * Fixed-window rate limiter kept in process memory.
 *
 * Production runs a single app container, so one process sees every request.
 * Counters reset when the container restarts; if the app ever runs on more than
 * one instance this must move to a shared store (Postgres or Redis).
 */
export type RateLimitResult = { allowed: true } | { allowed: false; retryAfterSeconds: number };

type Bucket = { count: number; resetAt: number };

const MAX_TRACKED_KEYS = 10_000;

export function createRateLimiter(options: { limit: number; windowMs: number }) {
  const buckets = new Map<string, Bucket>();

  function purgeExpired(now: number) {
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= now) buckets.delete(key);
    }
  }

  return {
    /** Counts one attempt for the key and says whether it is still within the limit. */
    consume(key: string, now = Date.now()): RateLimitResult {
      if (buckets.size > MAX_TRACKED_KEYS) purgeExpired(now);
      const bucket = buckets.get(key);
      if (!bucket || bucket.resetAt <= now) {
        buckets.set(key, { count: 1, resetAt: now + options.windowMs });
        return { allowed: true };
      }
      bucket.count += 1;
      if (bucket.count > options.limit) {
        return { allowed: false, retryAfterSeconds: Math.ceil((bucket.resetAt - now) / 1000) };
      }
      return { allowed: true };
    },
    /** True when the key is over the limit, without counting an attempt. */
    isBlocked(key: string, now = Date.now()) {
      const bucket = buckets.get(key);
      return Boolean(bucket && bucket.resetAt > now && bucket.count >= options.limit);
    },
    reset(key: string) {
      buckets.delete(key);
    },
  };
}

const MINUTE = 60_000;

/** Limits per flow. Keys combine the flow with the client IP, or with the user or email. */
export const rateLimits = {
  login: createRateLimiter({ limit: 10, windowMs: 15 * MINUTE }),
  /** Failed passwords per account and IP: only the attacking IP gets locked out of the account. */
  loginFailuresByAccountIp: createRateLimiter({ limit: MAX_LOGIN_FAILURES_PER_IP, windowMs: 15 * MINUTE }),
  passwordResetByIp: createRateLimiter({ limit: 10, windowMs: 60 * MINUTE }),
  passwordResetByEmail: createRateLimiter({ limit: 3, windowMs: 60 * MINUTE }),
  /** «Reenviar» and «cambiar mi correo» of the verification screen: each one sends an email. */
  verificationByIp: createRateLimiter({ limit: 10, windowMs: 60 * MINUTE }),
  verificationByEmail: createRateLimiter({ limit: 3, windowMs: 60 * MINUTE }),
  register: createRateLimiter({ limit: 5, windowMs: 60 * MINUTE }),
  oauthStart: createRateLimiter({ limit: 20, windowMs: 10 * MINUTE }),
  upload: createRateLimiter({ limit: 60, windowMs: 10 * MINUTE }),
  /** Searches of comparables: each one asks every source, some of them external services. */
  comparableSearch: createRateLimiter({ limit: 30, windowMs: MINUTE }),
  /** Radius searches of the map of comparables: each one is a PostGIS query over the firm's base. */
  comparableRadius: createRateLimiter({ limit: 60, windowMs: MINUTE }),
  /** Suggestions of the comparable form (places and characteristics of the firm): one query over the firm's base each time the form opens. */
  comparableSuggestions: createRateLimiter({ limit: 60, windowMs: MINUTE }),
  /** Valuations offered by «Buscar o ir a…» while typing: one query of the list each pause. */
  valuationSearch: createRateLimiter({ limit: 120, windowMs: MINUTE }),
  /** Address searches of the croquis panel: each one is a billed Geocoding API call. */
  geocode: createRateLimiter({ limit: 30, windowMs: MINUTE }),
  /** Streets around the pin (etapa 2): each miss of the cache is a call to a public OpenStreetMap mirror. */
  streets: createRateLimiter({ limit: 20, windowMs: MINUTE }),
  /** Streets of what the croquis generator's map shows: one query of our copy each time the map leaves the box it loaded. */
  streetsView: createRateLimiter({ limit: 60, windowMs: MINUTE }),
  /** Areas of a croquis' base map asked to the public Overpass mirrors while our copy is empty: the whole server, not per person. */
  overpassAreas: createRateLimiter({ limit: 20, windowMs: MINUTE }),
  /** AI assistance: every call is billed by the provider. One person, and the whole firm in a day. */
  aiByUser: createRateLimiter({ limit: 20, windowMs: 10 * MINUTE }),
  aiByOrganization: createRateLimiter({ limit: 200, windowMs: 24 * 60 * MINUTE }),
  /** «Buscar con IA»: each search is several billed web searches and a long answer. One person, and the whole firm in a day. */
  aiWebSearchByUser: createRateLimiter({ limit: 6, windowMs: 10 * MINUTE }),
  aiWebSearchByOrganization: createRateLimiter({ limit: 60, windowMs: 24 * 60 * MINUTE }),
  /** Codes of the phone verification: each one is a billed SMS or WhatsApp message. One person, and one number. */
  phoneCodeByUser: createRateLimiter({ limit: 5, windowMs: 60 * MINUTE }),
  phoneCodeByPhone: createRateLimiter({ limit: 5, windowMs: 60 * MINUTE }),
  /** Codes typed: guessing a code must not be possible, whatever Twilio allows. */
  phoneCheckByUser: createRateLimiter({ limit: 10, windowMs: 15 * MINUTE }),
  phoneCheckByPhone: createRateLimiter({ limit: 10, windowMs: 15 * MINUTE }),
  /** Writing the blog (/publicaciones): saves, states and covers of one publisher. */
  blogWrite: createRateLimiter({ limit: 60, windowMs: MINUTE }),
  /** «Generar borradores» of the blog: each batch is billed web searches and long drafts. */
  blogAiDrafts: createRateLimiter({ limit: 3, windowMs: 60 * MINUTE }),
  /** «Resolver como LINGO» of the goal programming of «Método»: each one solves a linear program on the server. */
  goalProgram: createRateLimiter({ limit: 30, windowMs: MINUTE }),
  /** The search of the public blog: a query over the text of every post, by anyone. */
  blogSearch: createRateLimiter({ limit: 30, windowMs: MINUTE }),
};

/**
 * Client IP as seen behind Nginx Proxy Manager, which sets X-Real-IP and
 * appends to X-Forwarded-For. Falls back to a shared key when neither exists.
 */
export function clientIp(headers: Pick<Headers, "get">): string {
  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || "unknown";
}
