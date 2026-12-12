/**
 * Rules of the life of a valuation the client set (Álvaro, 23 nov 2026, with
 * his lawyer). They are business rules, not technical limits: each one is
 * named here so it is changed in one place.
 */

/**
 * A concluded valuation is closed for good (Terms 10.1, 9 Dec 2026): it is
 * not reopened, edited nor used for another property, its folio is not
 * reused, and nothing recalculates it when the software changes. There is no
 * «Reabrir» nor a version 2: the route and the service that did it are gone.
 * Valuations reopened before keep their versions and their history.
 */

/**
 * The printable documents (the dictamen's PDF, the calculation memory and the
 * .zip with both, by download, print or email) are obtained once the
 * valuation is concluded. Before, the appraiser reads the preview on screen.
 * Otherwise one paid valuation would print any number of dictámenes without
 * ever being concluded.
 */
export const DELIVERABLES_NEED_CONCLUSION = "El PDF, la memoria de cálculo y el .zip se obtienen al concluir el avalúo. Antes puedes revisar la vista previa en pantalla.";
