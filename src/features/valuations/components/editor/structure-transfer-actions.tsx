"use client";

import { matchesSearch } from "@/features/valuations/services/link-relations";
import { createContext, useContext, useState, type ReactNode } from "react";
import { ClipboardPaste, Copy, CopyPlus, Ellipsis, Table2, Eye, EyeOff, FolderInput, MoveRight, SeparatorHorizontal, Type } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import type { Apartado, AppSection, Block } from "@/features/valuations/model";
import {
  apartadoDestinations,
  blockCopyLockReason,
  blockDestinationSections,
  blockMoveLockReason,
  conceptDestinations,
  contentDestinations,
  contentItemDestinations,
  contentItemDuplicateLockReason,
  contentItemLockReason,
  imageDestinations,
  structureLockReason,
  transferPositions,
  type ContainerAddress,
  type ContentItem,
  type ContentRef,
  type TransferDestination,
  type TransferPosition,
} from "@/features/valuations/services/structure-transfer";
import { BLOCK_TITLE_STYLES, BLOCK_TITLE_STYLE_LABELS, type BlockTitleStyle } from "@/features/valuations/services/block-title";
import { sectionDisplayName } from "../workspace/model/section-numbering";
import { useStructureTransfer } from "../workspace/structure-transfer-context";

export type PickerOption = { key: string; group: string; label: string; detail?: string; onPick: () => void };

const destinationKey = (address: ContainerAddress) => `${address.sectionId}/${address.blockId}/${address.apartadoId ?? ""}`;

/** A list of places to choose one from, grouped by section, with a filter for long documents. */
export function DestinationPicker({
  open,
  onOpenChange,
  title,
  description,
  options,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  options: PickerOption[];
}) {
  const [filter, setFilter] = useState("");
  const shown = options.filter((option) => matchesSearch(`${option.group} ${option.label} ${option.detail ?? ""}`, filter));
  const groups = [...new Set(shown.map((option) => option.group))];
  return (
    <Dialog open={open} onOpenChange={(next) => { onOpenChange(next); if (!next) setFilter(""); }}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {options.length > 8 ? (
          <Input aria-label="Buscar destino" placeholder="Buscar sección, bloque o apartado" value={filter} onChange={(event) => setFilter(event.target.value)} />
        ) : null}
        <div className="grid max-h-[50vh] gap-3 overflow-y-auto" data-destination-picker>
          {groups.length ? groups.map((group) => (
            <div key={group} className="grid gap-1">
              <p className="text-xs font-medium uppercase text-muted-foreground">{group}</p>
              {shown.filter((option) => option.group === group).map((option) => (
                <Button
                  key={option.key}
                  type="button"
                  variant="outline"
                  className="h-auto justify-start whitespace-normal py-2 text-left"
                  onClick={() => { option.onPick(); onOpenChange(false); setFilter(""); }}
                >
                  <span className="flex flex-col items-start">
                    <span>{option.label}</span>
                    {option.detail ? <span className="text-xs text-muted-foreground">{option.detail}</span> : null}
                  </span>
                </Button>
              ))}
            </div>
          )) : <p className="text-sm text-muted-foreground">No hay otro lugar donde ponerlo.</p>}
        </div>
      </DialogContent>
    </Dialog>
  );
}

const destinationLabel = (destination: TransferDestination) =>
  destination.apartadoTitle ? `${destination.blockTitle} › ${destination.apartadoTitle}` : destination.blockTitle;

const containerOptions = (destinations: TransferDestination[], onPick: (destination: TransferDestination) => void): PickerOption[] =>
  destinations.map((destination) => ({
    key: destinationKey(destination.address),
    group: destination.sectionTitle,
    label: destination.here ? `${destinationLabel(destination)} (aquí)` : destinationLabel(destination),
    detail: destination.here
      ? "Donde está ahora: elige su nuevo lugar"
      : destination.apartadoTitle ? "Subbloque" : "Bloque",
    onPick: () => onPick(destination),
  }));

/**
 * "Mover a…" in two steps: the Block or Apartado, then the place inside it
 * (video 5.6, 31:58: everything used to go to the end, under the Apartados).
 * When the destination holds nothing to choose around, the move happens at once.
 */
function useMoveWithPosition({ moving, onMove }: {
  moving: { conceptIds?: readonly string[]; apartadoId?: string; item?: ContentItem; refs?: readonly ContentRef[] };
  onMove: (destination: TransferDestination, position: TransferPosition | undefined) => void;
}) {
  const transfer = useStructureTransfer();
  const [chosen, setChosen] = useState<TransferDestination | null>(null);
  const positions = chosen && transfer ? transferPositions(transfer.sections, chosen.address, moving) : [];
  const pick = (destination: TransferDestination) => {
    const options = transfer ? transferPositions(transfer.sections, destination.address, moving) : [];
    if (options.length <= 1) {
      onMove(destination, destination.here ? { placement: "end" } : undefined);
      return;
    }
    // The first picker closes as it calls this: open the second one after it.
    setTimeout(() => setChosen(destination), 0);
  };
  const positionPicker = (
    <DestinationPicker
      open={chosen !== null}
      onOpenChange={(open) => { if (!open) setChosen(null); }}
      title="¿En qué lugar?"
      description="Elige antes de qué concepto o subbloque va. «Al final» lo pone después de todo lo que tiene."
      options={chosen ? positions.map((option) => ({
        key: option.key,
        group: destinationLabel(chosen),
        label: option.label,
        onPick: () => onMove(chosen, option.position),
      })) : []}
    />
  );
  return { pick, positionPicker };
}

/** "Mover a…" of one concept, as an item of its ⋮ menu. */
export function MoveConceptMenuItem({ source, conceptId, disabled = false }: { source: ContainerAddress; conceptId: string; disabled?: boolean }) {
  const transfer = useStructureTransfer();
  const [open, setOpen] = useState(false);
  const lock = !transfer ? "No se puede mover desde aquí." : transfer.readOnly ? "El avalúo es de solo lectura." : null;
  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="justify-start"
        aria-label="Mover concepto a otro bloque"
        title={lock ?? "Mover el concepto a otro bloque o subbloque, o a otro lugar del suyo"}
        disabled={disabled || Boolean(lock)}
        onClick={() => setOpen(true)}
      >
        <FolderInput data-icon="inline-start" />
        Mover a…
      </Button>
      <MoveConceptPicker source={source} conceptId={conceptId} open={open} onOpenChange={setOpen} />
    </>
  );
}

/** The places one concept can go to, for its ⋮ menu and its right-click menu. */
export function MoveConceptPicker({ source, conceptId, open, onOpenChange }: {
  source: ContainerAddress;
  conceptId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const transfer = useStructureTransfer();
  const { pick, positionPicker } = useMoveWithPosition({
    moving: { conceptIds: [conceptId] },
    onMove: (destination, position) => { transfer?.moveConcepts(source, [conceptId], destination.address, position); },
  });
  const options = open && transfer ? containerOptions(conceptDestinations(transfer.sections, source), pick) : [];
  return (
    <>
      <DestinationPicker
        open={open}
        onOpenChange={onOpenChange}
        title="Mover el concepto"
        description="Elige el bloque o subbloque, de esta sección o de otra; después, el lugar dentro de él."
        options={options}
      />
      {positionPicker}
    </>
  );
}

const selectionNoun = (refs: readonly ContentRef[]) => {
  if (refs.every((ref) => ref.type === "concept")) return refs.length === 1 ? "el concepto" : `${refs.length} conceptos`;
  return refs.length === 1 ? (refs[0].type === "image" ? "la imagen" : "la tabla") : `${refs.length} elementos`;
};

/**
 * "Mover a…" or "Copiar a…" of what is chosen in a Block or Apartado:
 * concepts, images and tables together (video 9.9, 01:31), in the same order
 * and with those that share a row together.
 */
export function TransferSelectionButton({ mode, source, refs, onDone }: { mode: "move" | "copy"; source: ContainerAddress; refs: ContentRef[]; onDone: () => void }) {
  const transfer = useStructureTransfer();
  const [open, setOpen] = useState(false);
  const onlyConcepts = refs.every((ref) => ref.type === "concept");
  const { pick, positionPicker } = useMoveWithPosition({
    moving: mode === "move" ? { conceptIds: refs.flatMap((ref) => (ref.type === "concept" ? [ref.id] : [])), refs } : {},
    onMove: (destination, position) => {
      const conceptIds = refs.map((ref) => ref.id);
      const done = mode === "copy"
        ? transfer?.copyContent(source, refs, destination.address, position)
        : onlyConcepts ? transfer?.moveConcepts(source, conceptIds, destination.address, position) : transfer?.moveContent(source, refs, destination.address, position);
      if (done) onDone();
    },
  });
  if (!transfer) return null;
  const options = open ? containerOptions(contentDestinations(transfer.sections, source, refs), pick) : [];
  const noun = selectionNoun(refs);
  return (
    <>
      <Button
        type="button"
        size="xs"
        variant="outline"
        disabled={transfer.readOnly || !refs.length}
        title={mode === "copy" ? "Una copia de lo seleccionado en otro bloque o subbloque, de esta sección o de otra" : "Llevar lo seleccionado a otro bloque o subbloque, de esta sección o de otra"}
        data-selection-transfer={mode}
        onClick={() => setOpen(true)}
      >
        {mode === "copy" ? <Copy data-icon="inline-start" /> : <MoveRight data-icon="inline-start" />}
        {mode === "copy" ? "Copiar a…" : "Mover a…"}
      </Button>
      <DestinationPicker
        open={open}
        onOpenChange={setOpen}
        title={mode === "copy" ? `Copiar ${noun}` : `Mover ${noun}`}
        description="Elige el bloque o subbloque y después el lugar dentro de él. Van en el mismo orden y con los que comparten renglón juntos."
        options={options}
      />
      {positionPicker}
    </>
  );
}

const READ_ONLY_LOCK = "El avalúo es de solo lectura: no se copia ni se mueve.";

function TransferMenu({ label, lock, moveLock, onCopy, onDuplicate, onMove, moveLabel, children }: {
  label: string;
  /** Why it cannot be copied or duplicated (nor moved), or null. */
  lock: string | null;
  /** Why it cannot be moved when it can be copied; absent, `lock`. */
  moveLock?: string | null;
  onCopy: () => void;
  onDuplicate: () => void;
  onMove: () => void;
  moveLabel: string;
  /** More actions of the item, after the transfer ones. */
  children?: ReactNode;
}) {
  const movingLock = lock ?? moveLock ?? null;
  const reasons = [...new Set([lock, movingLock].filter((reason): reason is string => Boolean(reason)))];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button type="button" size="icon-sm" variant="outline" aria-label={`Copiar o mover ${label}`} title={lock ?? `Copiar, duplicar o mover ${label}`} data-structural-action="transfer">
            <Ellipsis />
          </Button>
        }
      />
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuItem disabled={Boolean(lock)} title={lock ?? undefined} onClick={onCopy}>
          <Copy />
          Copiar
        </DropdownMenuItem>
        <DropdownMenuItem disabled={Boolean(lock)} title={lock ?? undefined} onClick={onDuplicate}>
          <CopyPlus />
          Duplicar
        </DropdownMenuItem>
        <DropdownMenuItem disabled={Boolean(movingLock)} title={movingLock ?? undefined} onClick={onMove}>
          <FolderInput />
          {moveLabel}
        </DropdownMenuItem>
        {reasons.map((reason) => <p key={reason} className="px-1.5 py-1 text-xs text-muted-foreground">{reason}</p>)}
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * Copiar, Duplicar and "Mover a otra sección…" of a Block. Every Block shows
 * the menu; one that cannot be copied or moved (the carátula's, the ones the
 * calculation writes, a read-only valuation) shows its items disabled and why.
 */
/** «Imprimir título» of a block or a subbloque: on, the dictamen prints its title; off, only what it holds (video 7.1). */
export type PrintTitleChoice = { printed: boolean; onChange: (printed: boolean) => void };

function PrintTitleItem({ choice, disabled }: { choice: PrintTitleChoice; disabled: boolean }) {
  return (
    <DropdownMenuCheckboxItem
      checked={choice.printed}
      disabled={disabled}
      title="Si lo apagas, el título se queda en el editor y no se imprime en el dictamen."
      onClick={() => choice.onChange(!choice.printed)}
    >
      Imprimir título
    </DropdownMenuCheckboxItem>
  );
}

/**
 * «Estilo del título» of a block (video 9.1, 06:24): how the dictamen prints
 * its title. The same choice in its ⋯ and in the right-click menu of its title.
 */
export type TitleStyleChoice = {
  value: BlockTitleStyle | "auto";
  options: ReadonlyArray<BlockTitleStyle | "auto">;
  onChange: (value: BlockTitleStyle | "auto") => void;
};

/** The choice of a block: «Automático» is no style of its own, the document's. */
export function blockTitleStyleChoice(block: Pick<Block, "titleStyle">, onUpdateBlock: (patch: Pick<Block, "titleStyle">) => void): TitleStyleChoice {
  return {
    value: block.titleStyle ?? "auto",
    options: ["auto", ...BLOCK_TITLE_STYLES],
    onChange: (value) => onUpdateBlock({ titleStyle: value === "auto" ? undefined : value }),
  };
}

function TitleStyleMenu({ choice, disabled }: { choice: TitleStyleChoice; disabled: boolean }) {
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger disabled={disabled} data-title-style-menu="">
        <Type />
        Estilo del título
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent className="w-60">
        <DropdownMenuRadioGroup value={choice.value} onValueChange={(value) => choice.onChange(value as BlockTitleStyle | "auto")}>
          {choice.options.map((option) => (
            <DropdownMenuRadioItem key={option} value={option} closeOnClick data-title-style-option={option}>{BLOCK_TITLE_STYLE_LABELS[option]}</DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}

export function BlockTransferMenu({ section, block, label, lock, visibility, pageBreak, printTitle, titleStyle }: {
  section: AppSection;
  block: Block;
  label: string;
  /** Why the block can be neither copied nor moved, over what the section says. */
  lock?: string | null;
  /** "Ocultar en el dictamen", as the eye of the toolbar; null shows it disabled. */
  visibility?: { visible: boolean; onChange: (visible: boolean) => void } | null;
  /** "Salto de página antes", as the toolbar's page break; null shows it disabled. */
  pageBreak?: { before: boolean; onChange: (before: boolean) => void } | null;
  printTitle?: PrintTitleChoice;
  titleStyle?: TitleStyleChoice;
}) {
  const transfer = useStructureTransfer();
  const [moving, setMoving] = useState(false);
  if (!transfer) return null;
  const options: PickerOption[] = moving
    ? blockDestinationSections(transfer.sections, section.id, block).map((destination) => ({
        key: destination.id,
        group: "Secciones",
        label: sectionDisplayName(destination),
        onPick: () => transfer.moveBlock(section.id, block.id, destination.id),
      }))
    : [];
  const copyLock = transfer.readOnly ? READ_ONLY_LOCK : lock ?? blockCopyLockReason(section, block.id);
  const moveLock = transfer.readOnly ? READ_ONLY_LOCK : lock ?? blockMoveLockReason(section, block.id);
  const readOnlyHint = transfer.readOnly ? READ_ONLY_LOCK : undefined;
  return (
    <>
      <TransferMenu
        label={label}
        lock={copyLock}
        moveLock={moveLock}
        onCopy={() => transfer.copyBlock(block)}
        onDuplicate={() => transfer.duplicateBlock(section.id, block.id)}
        onMove={() => setMoving(true)}
        moveLabel="Mover a otra sección…"
      >
        {/* What else applies to every block, so the menu is never only disabled items. */}
        {visibility !== undefined || pageBreak !== undefined ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              disabled={!visibility || transfer.readOnly}
              title={readOnlyHint ?? (visibility ? undefined : "Este bloque siempre se imprime.")}
              onClick={() => visibility?.onChange(!visibility.visible)}
            >
              {visibility && !visibility.visible ? <Eye /> : <EyeOff />}
              {visibility && !visibility.visible ? "Mostrar en el dictamen" : "Ocultar en el dictamen"}
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={!pageBreak || transfer.readOnly}
              title={readOnlyHint ?? (pageBreak ? undefined : "Este bloque sigue al anterior.")}
              onClick={() => pageBreak?.onChange(!pageBreak.before)}
            >
              <SeparatorHorizontal />
              {pageBreak?.before ? "Quitar el salto de página antes" : "Salto de página antes"}
            </DropdownMenuItem>
          </>
        ) : null}
        {printTitle ? <PrintTitleItem choice={printTitle} disabled={transfer.readOnly} /> : null}
        {titleStyle ? <TitleStyleMenu choice={titleStyle} disabled={transfer.readOnly} /> : null}
      </TransferMenu>
      <DestinationPicker
        open={moving}
        onOpenChange={setMoving}
        title={`Mover ${label} a otra sección`}
        description="Va al final de la sección que elijas, con todo lo que tiene."
        options={options}
      />
    </>
  );
}

/**
 * «Imprimir como ficha técnica» of a subbloque: its concepts print one under
 * another in one column, its names lined up. It was a button of its own on
 * every subbloque that nobody used (video 9.17, 10:37: «nunca lo he
 * utilizado… plantear si realmente es necesario»); now it waits in the ⋯.
 */
export type TechnicalListChoice = { on: boolean; onChange: (on: boolean) => void; lock?: string };

function TechnicalListItem({ choice, disabled }: { choice: TechnicalListChoice; disabled: boolean }) {
  return (
    <DropdownMenuCheckboxItem
      checked={choice.on}
      disabled={disabled || Boolean(choice.lock)}
      title={choice.lock ?? "El dictamen imprime sus conceptos uno debajo de otro, con los nombres alineados (ficha técnica de una máquina o un vehículo). Aquí se ven igual."}
      data-technical-list-item=""
      onClick={() => choice.onChange(!choice.on)}
    >
      Imprimir como ficha técnica (una columna)
    </DropdownMenuCheckboxItem>
  );
}

/** Copiar, Duplicar and "Mover a…" of an Apartado. */
export function ApartadoTransferMenu({ section, block, apartado, label, printTitle, technicalList, lock }: {
  section: AppSection;
  block: Block;
  apartado: Apartado;
  label: string;
  printTitle?: PrintTitleChoice;
  technicalList?: TechnicalListChoice;
  /** Why this subbloque is not copied nor moved (the calculation writes it). */
  lock?: string;
}) {
  const transfer = useStructureTransfer();
  const [moving, setMoving] = useState(false);
  const source = { sectionId: section.id, blockId: block.id, apartadoId: apartado.id };
  const { pick, positionPicker } = useMoveWithPosition({
    moving: { apartadoId: apartado.id },
    onMove: (destination, position) => transfer?.moveApartado(source, destination.address, position),
  });
  if (!transfer) return null;
  const options = moving ? containerOptions(apartadoDestinations(transfer.sections, source, apartado), pick) : [];
  return (
    <>
      <TransferMenu
        label={label}
        lock={transfer.readOnly ? READ_ONLY_LOCK : lock ?? structureLockReason(section, block.id)}
        onCopy={() => transfer.copyApartado(apartado)}
        onDuplicate={() => transfer.duplicateApartado(section.id, block.id, apartado.id)}
        onMove={() => setMoving(true)}
        moveLabel="Mover a…"
      >
        {printTitle || technicalList ? <DropdownMenuSeparator /> : null}
        {printTitle ? <PrintTitleItem choice={printTitle} disabled={transfer.readOnly} /> : null}
        {technicalList ? <TechnicalListItem choice={technicalList} disabled={transfer.readOnly} /> : null}
      </TransferMenu>
      <DestinationPicker
        open={moving}
        onOpenChange={setMoving}
        title={`Mover ${label}`}
        description="Elige el bloque, en esta sección o en otra, y después el lugar dentro de él."
        options={options}
      />
      {positionPicker}
    </>
  );
}

/** "Pegar bloque" in a section's list of Blocks, once one was copied. */
export function PasteBlockButton({ section }: { section: AppSection }) {
  const transfer = useStructureTransfer();
  if (!transfer || transfer.readOnly || transfer.clipboard?.kind !== "block") return null;
  return (
    <Button type="button" size="sm" variant="outline" title={`Pegar una copia de ${transfer.clipboard.label}`} onClick={() => transfer.pasteBlock(section.id)}>
      <ClipboardPaste data-icon="inline-start" />
      Pegar bloque
    </Button>
  );
}

/** "Pegar subbloque" inside a Block, once one was copied. */
export function PasteApartadoButton({ section, block }: { section: AppSection; block: Block }) {
  const transfer = useStructureTransfer();
  if (!transfer || transfer.readOnly || transfer.clipboard?.kind !== "apartado" || structureLockReason(section, block.id)) return null;
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      title={`Pegar una copia de ${transfer.clipboard.label}`}
      onClick={() => transfer.pasteApartado({ sectionId: section.id, blockId: block.id })}
    >
      <ClipboardPaste data-icon="inline-start" />
      Pegar subbloque
    </Button>
  );
}

/** The Block or Apartado the table or image being edited is in: its «Duplicar» and «Mover a…» act there. */
const ContentItemSourceContext = createContext<ContainerAddress | null>(null);

export function ContentItemSource({ address, children }: { address: ContainerAddress | undefined; children: ReactNode }) {
  // Without one of its own, the one around it: the tables of a calculation's subbloque are in it (video 9.16, 19:46).
  const around = useContext(ContentItemSourceContext);
  return <ContentItemSourceContext.Provider value={address ?? around}>{children}</ContentItemSourceContext.Provider>;
}

const ITEM_NAMES = { table: "la tabla", image: "la imagen" } as const;

/**
 * «Duplicar», «Mover a…» and «Insertar tabla debajo» of a table or an image
 * (video 9.12, 06:52 and 07:03), as a concept has them in its ⋮ menu. Shown
 * only where the editor knows the Block or Apartado it is in.
 */
export function ContentItemTransferMenu({ item, size = "icon" }: { item: ContentItem; size?: "icon" | "icon-sm" }) {
  const transfer = useStructureTransfer();
  const source = useContext(ContentItemSourceContext);
  const [moving, setMoving] = useState(false);
  const { pick, positionPicker } = useMoveWithPosition({
    moving: { item },
    // An image moves by the rules of «Mover a…» of an image (video 9.6, 16:43): the calculation's fichas stay, Datos keeps its own.
    onMove: (destination, position) => {
      if (!source) return;
      if (item.type === "image") transfer?.moveImage(source, item.id, destination.address, position);
      else transfer?.moveItem(source, item, destination.address, position);
    },
  });
  if (!transfer || !source) return null;
  const lock = transfer.readOnly ? READ_ONLY_LOCK : contentItemLockReason(transfer.sections, source, item);
  // A table of the calculation is duplicated as one of his own (video 9.16, 19:46); it only does not move.
  const duplicateLock = transfer.readOnly ? READ_ONLY_LOCK : contentItemDuplicateLockReason(transfer.sections, source, item);
  const name = ITEM_NAMES[item.type];
  const destinations = item.type === "image" ? imageDestinations(transfer.sections, source, item.id) : contentItemDestinations(transfer.sections, source);
  const options = moving ? containerOptions(destinations, pick) : [];
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button type="button" size={size} variant="outline" aria-label={`Duplicar o mover ${name}`} title={lock ?? `Duplicar o mover ${name}, o insertar una tabla debajo`} data-content-item-menu={item.id}>
              <Ellipsis />
            </Button>
          }
        />
        <DropdownMenuContent align="end" className="w-60">
          <DropdownMenuItem disabled={Boolean(duplicateLock)} title={duplicateLock ?? undefined} onClick={() => transfer.duplicateItem(source, item)} data-content-item-duplicate={item.id}>
            <CopyPlus />
            Duplicar
          </DropdownMenuItem>
          <DropdownMenuItem disabled={Boolean(lock)} title={lock ?? undefined} onClick={() => setMoving(true)}>
            <FolderInput />
            Mover a…
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem disabled={transfer.readOnly} onClick={() => transfer.insertTableAfter(source, item)}>
            <Table2 />
            Insertar tabla debajo
          </DropdownMenuItem>
          {lock ? <p className="px-1.5 py-1 text-xs text-muted-foreground">{lock}</p> : null}
        </DropdownMenuContent>
      </DropdownMenu>
      <DestinationPicker
        open={moving}
        onOpenChange={setMoving}
        title={item.type === "table" ? "Mover la tabla" : "Mover la imagen"}
        description="Elige el bloque o subbloque, de esta sección o de otra; después, el lugar dentro de él."
        options={options}
      />
      {positionPicker}
    </>
  );
}

/** «Insertar tabla debajo» of a concept's ⋮ menu: the new table goes right under its row, not at the end. */
export function InsertTableBelowMenuItem({ source, conceptId, disabled = false }: { source: ContainerAddress; conceptId: string; disabled?: boolean }) {
  const transfer = useStructureTransfer();
  if (!transfer) return null;
  return (
    <Button
      type="button"
      size="sm"
      variant="ghost"
      className="justify-start"
      title="Una tabla nueva justo debajo de este concepto, en vez de al final del bloque"
      disabled={disabled || transfer.readOnly}
      data-insert-table-below={conceptId}
      onClick={() => transfer.insertTableAfter(source, { type: "concept", id: conceptId })}
    >
      <Table2 data-icon="inline-start" />
      Insertar tabla debajo
    </Button>
  );
}

/**
 * What «Seleccionar conceptos» of a Block or Apartado does with images and
 * tables chosen with the concepts (video 9.9, 01:31): it offers them to
 * choose, and moves, copies, duplicates or deletes the whole choice in one
 * step. Spread on the ConceptSelectionScope of the container.
 */
export function useSelectionTransfer(source: ContainerAddress, container: Pick<Block | Apartado, "images" | "tables">) {
  const transfer = useStructureTransfer();
  return {
    images: container.images.map((image) => ({ id: image.id, title: image.title })),
    tables: container.tables.map((table) => ({ id: table.id, title: table.title })),
    renderMove: (refs: ContentRef[], done: () => void) => <TransferSelectionButton mode="move" source={source} refs={refs} onDone={done} />,
    renderCopy: (refs: ContentRef[], done: () => void) => <TransferSelectionButton mode="copy" source={source} refs={refs} onDone={done} />,
    onDuplicateItems: transfer ? (refs: ContentRef[]) => { transfer.duplicateContent(source, refs); } : undefined,
    onRemoveItems: transfer ? (refs: ContentRef[]) => { transfer.removeContent(source, refs); } : undefined,
  };
}
