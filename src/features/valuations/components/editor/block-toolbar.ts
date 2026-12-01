/**
 * The toolbar of a Block, the same in every section of the editor: the same
 * controls, in the same order, whatever the Block holds or who writes it.
 * A control that cannot apply to a Block is shown disabled and says why,
 * instead of being left out (observations of 2 Nov 2026: "los controles no
 * son iguales entre pestañas").
 *
 * Pure: no React, no side effects.
 */

/** The controls, in the order the toolbar prints them after the drag handle and the title. */
export const BLOCK_TOOLBAR_CONTROLS = [
  "transfer",
  "move",
  "visibility",
  "pageBreak",
  "alignment",
  "add",
  "subblock",
  "delete",
] as const;

export type BlockToolbarControl = (typeof BLOCK_TOOLBAR_CONTROLS)[number];

/** Why the control is shown disabled; absent when it works. */
export type BlockToolbarControlState = { enabled: boolean; reason?: string };

export type BlockToolbarState = Record<BlockToolbarControl, BlockToolbarControlState>;

export type BlockToolbarKind =
  /** A Block of the appraiser's own, in any section but the carátula. */
  | "content"
  /**
   * A Block of the carátula: the template's ("Datos del bien", the assumptions,
   * the conclusion) and the appraiser's, all with the same controls (video 5.5).
   */
  | "caratula-block"
  /** A Block the calculation writes: its figures are edited in the calculation panel. */
  | "generated";

/**
 * Why a block the calculation writes is not copied, duplicated or moved to another section. Its tables are edited
 * in the block itself, and the tables and subbloques the appraiser adds to it stay when it is recalculated.
 */
export const GENERATED_BLOCK_REASON =
  "Lo escribe el cálculo: no se copia ni se mueve a otra sección. Sus tablas se editan aquí mismo, y las tablas y subbloques que le agregues se conservan al recalcular.";
export const GENERATED_BLOCK_TITLE_REASON = "El título lo pone el cálculo.";
export const GENERATED_BLOCK_DELETE_REASON = "Lo escribe el cálculo: el cálculo lo volvería a crear. Si no debe imprimirse, ocúltalo.";
export const CARATULA_PAGE_BREAK_REASON = "La carátula se imprime en su propia página: sus bloques no tienen salto de página.";
/** The only conclusion of the carátula prints the commercial value the calculation writes, with its words. */
export const CARATULA_CONCLUSION_DELETE_REASON =
  "Este bloque imprime el valor comercial y la cifra en letras que escribe el cálculo: no se elimina. Puedes moverlo, copiarlo o duplicarlo.";
/**
 * Why "Seleccionar conceptos" is disabled in the carátula's assumptions and
 * conclusion: their texts are written in their own field, and the concepts of
 * each subbloque are chosen in that subbloque.
 */
export const CARATULA_LONG_TEXT_SELECTION_REASON =
  "El texto de este bloque se escribe en su recuadro. Los conceptos de cada subbloque se eligen con «Seleccionar conceptos» del subbloque.";
/** Why a block the dictamen does not have yet is not moved nor added to: it is captured, named and hidden meanwhile. */
export const PENDING_BLOCK_REASON = "Se activa cuando el cálculo tenga resultado y el dictamen imprima este bloque.";
export const READ_ONLY_REASON = "El avalúo es de solo lectura.";

const enabled = (): BlockToolbarControlState => ({ enabled: true });
const locked = (reason: string): BlockToolbarControlState => ({ enabled: false, reason });

/**
 * The state of every control of a Block's toolbar. `transferLock` is why the
 * Block cannot be copied, duplicated or moved to another section, when it
 * cannot (see structureLockReason); `deleteLock` is why it cannot be deleted
 * (the only conclusion of the carátula).
 */
export function blockToolbarState(input: {
  kind: BlockToolbarKind;
  readOnly?: boolean;
  transferLock?: string | null;
  deleteLock?: string | null;
  /** A block of a calculation the dictamen does not have yet. */
  pending?: boolean;
}): BlockToolbarState {
  const { kind, readOnly = false, transferLock = null, deleteLock = null, pending = false } = input;
  const transfer = transferLock ? locked(transferLock) : enabled();
  const state: BlockToolbarState = (() => {
    switch (kind) {
      case "content":
        return {
          transfer,
          move: enabled(),
          visibility: enabled(),
          pageBreak: enabled(),
          alignment: enabled(),
          add: enabled(),
          subblock: enabled(),
          delete: enabled(),
        };
      case "caratula-block":
        return {
          transfer,
          move: enabled(),
          visibility: enabled(),
          pageBreak: locked(CARATULA_PAGE_BREAK_REASON),
          alignment: enabled(),
          add: enabled(),
          subblock: enabled(),
          delete: deleteLock ? locked(deleteLock) : enabled(),
        };
      case "generated":
        return {
          transfer: locked(transferLock ?? GENERATED_BLOCK_REASON),
          move: pending ? locked(PENDING_BLOCK_REASON) : enabled(),
          visibility: enabled(),
          pageBreak: enabled(),
          alignment: enabled(),
          // A table of the appraiser's own beside the calculation's (24 nov 2026: «no me deja agregar otra tabla»); it prints and is kept when the calculation writes the block again.
          add: pending ? locked(PENDING_BLOCK_REASON) : enabled(),
          // And subbloques of his own, with their concepts and tables (video 8.14, 09:05: «no puedo agregar subbloque»), kept the same way.
          subblock: pending ? locked(PENDING_BLOCK_REASON) : enabled(),
          delete: locked(GENERATED_BLOCK_DELETE_REASON),
        };
    }
  })();
  if (!readOnly) return state;
  return Object.fromEntries(
    BLOCK_TOOLBAR_CONTROLS.map((control) => [control, state[control].enabled ? locked(READ_ONLY_REASON) : state[control]]),
  ) as BlockToolbarState;
}

/** Why the concepts' controls of a subbloque the calculation writes are disabled. */
export const GENERATED_APARTADO_CONCEPTS_REASON = "Este subbloque lleva tablas del cálculo: no tiene conceptos que acomodar.";

/** The reasons of the controls that are disabled, by control; an enabled control has none. */
export function blockToolbarLocks(state: BlockToolbarState): Partial<Record<BlockToolbarControl, string>> {
  return Object.fromEntries(
    BLOCK_TOOLBAR_CONTROLS.filter((control) => !state[control].enabled).map((control) => [control, state[control].reason ?? ""]),
  );
}

/** The controls of a toolbar state, in the order they are printed. */
export function blockToolbarControls(state: BlockToolbarState): BlockToolbarControl[] {
  return BLOCK_TOOLBAR_CONTROLS.filter((control) => control in state);
}

/* ------------------------------------------------------------------ */
/*  Labels of the editor's structure                                   */
/* ------------------------------------------------------------------ */

/**
 * One word for each level of the document, in every section: a tab is a
 * "sección", what it holds are "bloques" and inside them "subbloques". The
 * button that adds a Block says so ("+ Sección" used to create a Block).
 */
export const BLOCK_TERM = "bloque";
export const ADD_BLOCK_LABEL = "Bloque";
export const SUBBLOCK_TERM = "subbloque";
export const ADD_SUBBLOCK_LABEL = "Subbloque";
