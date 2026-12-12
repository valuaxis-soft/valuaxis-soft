/**
 * A failure the caller can explain to the user: its message is safe to return.
 * Any other error from this service is internal and must not reach the client.
 */
export class ValuationWorkflowError extends Error {
  /** A page in the app where the user can fix the failure (e.g. buy credits), offered next to the message. */
  readonly link: string | null;
  /** A code the client acts on (e.g. EXPIRED_TRIAL_CHARGE, to ask for confirmation), with what it needs. */
  readonly code: string | null;
  readonly details: Record<string, string | number | boolean | null> | null;

  constructor(
    message: string,
    readonly status: 400 | 404 | 409 | 413 | 500 | 502 | 503,
    options: { link?: string; code?: string; details?: Record<string, string | number | boolean | null> } = {},
  ) {
    super(message);
    this.name = "ValuationWorkflowError";
    this.link = options.link ?? null;
    this.code = options.code ?? null;
    this.details = options.details ?? null;
  }
}
