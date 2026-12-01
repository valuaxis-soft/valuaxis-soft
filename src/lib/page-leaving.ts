/**
 * Whether the page is going away (a reload, the tab closing): what is sent
 * then must outlive it (`keepalive`), or the browser drops it. FAL-36: the
 * last field of a calculation typed before F5 was lost.
 */
let leaving = false;

export const setPageLeaving = (value: boolean) => {
  leaving = value;
};

/** The browsers keep up to 64 KB on their way out. */
const KEEPALIVE_MAX_BYTES = 60_000;

/** Whether a request sent now should outlive the page. */
export const keepsAlive = (body: unknown) =>
  leaving && (body === undefined || body === null || (typeof body === "string" && new TextEncoder().encode(body).length <= KEEPALIVE_MAX_BYTES));

/** The app reloads the page itself, with the draft kept: the browser does not ask about the changes. */
let onPurpose = false;

export const setPageLeavingOnPurpose = (value: boolean) => {
  onPurpose = value;
};

export const isPageLeavingOnPurpose = () => onPurpose;
