"use client";

import { ArrowDown, ArrowUp, CircleDot, Eye, EyeOff, ListOrdered, Loader2, Plus, Trash2 } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { ValuationStatusBadge } from "@/features/dashboard/components/valuation-status-badge";
import { STATUS_COLOR_CLASSES } from "@/features/dashboard/valuation-status";
import { api, SessionExpiredError } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import type { ValuationDisplayDto } from "../valuation-display.service";
import { DEFAULT_IDENTITY, IDENTITY_PARTS, IDENTITY_PART_LABELS, valuationIdentity, type IdentityPart } from "../valuation-identity";
import {
  MAX_OWN_STATUSES, OPEN_STAGES, STATUS_COLORS, STATUS_COLOR_LABELS, STATUS_NAME_MAX, baseStatusDefaults, defaultStatusCatalog, newStatusKey, statusesSchema, toStatusInputs,
  type BaseStatusKey, type OpenStage, type StatusColor, type StatusItemInput,
} from "../valuation-statuses";

const errorMessage = (error: unknown, fallback: string) =>
  error instanceof SessionExpiredError ? "Tu sesión expiró. Vuelve a iniciar sesión." : error instanceof Error ? error.message : fallback;

/** Invented, for the preview. */
const SAMPLES = [
  { folio: "VLO-0012", title: "Casa Los Fresnos", client: "Constructora del Valle", location: "Av. de los Fresnos 120, Col. El Mirador, Zapopan, Jalisco" },
  { folio: "VLO-0011", title: "Terreno camino al lago", client: "María Robles", location: "Camino al Lago s/n, Zapopan, Jalisco" },
  { folio: "VLO-0010", title: "Bodega 4", client: "Logística del Centro", location: "Calle 8 núm. 40, Zona Industrial, León, Guanajuato" },
];

const moved = <T,>(list: T[], index: number, step: -1 | 1): T[] => {
  const next = [...list];
  const [item] = next.splice(index, 1);
  next.splice(index + step, 0, item);
  return next;
};

/** Despacho → «Cómo se identifica cada avalúo» and «Estados de tus avalúos». */
export function ValuationDisplayCards() {
  const [display, setDisplay] = useState<ValuationDisplayDto | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    api.firm.valuationDisplay()
      .then((next) => { if (active) setDisplay(next); })
      .catch((error: unknown) => { if (active) setLoadError(errorMessage(error, "No se pudo cargar cómo se ven tus avalúos.")); });
    return () => { active = false; };
  }, []);

  if (loadError) return <p className="rounded-lg border border-destructive/40 p-4 text-sm text-destructive">{loadError}</p>;
  if (!display) {
    return (
      <div className="flex items-center gap-2 rounded-lg border p-4 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" /> Cargando cómo se ven tus avalúos…
      </div>
    );
  }
  return (
    <>
      <IdentityCard initial={display.parts} />
      <StatusesCard initial={toStatusInputs(display.statuses)} />
    </>
  );
}

function IdentityCard({ initial }: { initial: IdentityPart[] }) {
  const [saved, setSaved] = useState(initial);
  const [parts, setParts] = useState(initial);
  const [busy, setBusy] = useState(false);
  const changed = parts.join() !== saved.join();
  // The chosen ones in their order, then the rest.
  const rows = [...parts, ...IDENTITY_PARTS.filter((part) => !parts.includes(part))];

  const save = async () => {
    setBusy(true);
    try {
      const next = await api.firm.saveValuationIdentity(parts);
      setSaved(next.parts);
      setParts(next.parts);
      toast.success("Listo: así se identifican ahora tus avalúos.");
    } catch (error) {
      toast.error(errorMessage(error, "No se pudo guardar."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card data-valuation-identity-settings="">
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><ListOrdered className="size-5" /> Cómo se identifica cada avalúo</CardTitle>
        <CardDescription>
          Elige qué datos forman el nombre con que encuentras un avalúo en Inicio, en la lista, en el buscador, en el editor y en los avisos, y en qué orden.
          A un avalúo también le puedes poner un nombre propio. No cambia nada de lo que se imprime.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-5 lg:grid-cols-2">
        <ol className="grid content-start gap-2" aria-label="Datos del nombre">
          {rows.map((part) => {
            const index = parts.indexOf(part);
            const chosen = index >= 0;
            return (
              <li key={part} className={cn("flex items-center gap-2 rounded-md border p-2", chosen ? "bg-card" : "border-dashed bg-muted/30")} data-identity-part={part}>
                <label className="flex min-h-9 min-w-0 flex-1 items-center gap-2 text-sm">
                  <Checkbox
                    checked={chosen}
                    disabled={busy || (chosen && parts.length === 1)}
                    onCheckedChange={(checked) => setParts((current) => (checked === true ? [...current, part] : current.filter((item) => item !== part)))}
                  />
                  <span className={cn("truncate", chosen ? "font-medium" : "text-muted-foreground")}>{chosen ? `${index + 1}. ` : ""}{IDENTITY_PART_LABELS[part]}</span>
                </label>
                {chosen ? (
                  <>
                    <Button type="button" size="icon-sm" variant="outline" aria-label={`Subir ${IDENTITY_PART_LABELS[part]}`} title="Subir" disabled={busy || index === 0} onClick={() => setParts((current) => moved(current, index, -1))}><ArrowUp /></Button>
                    <Button type="button" size="icon-sm" variant="outline" aria-label={`Bajar ${IDENTITY_PART_LABELS[part]}`} title="Bajar" disabled={busy || index === parts.length - 1} onClick={() => setParts((current) => moved(current, index, 1))}><ArrowDown /></Button>
                  </>
                ) : null}
              </li>
            );
          })}
        </ol>
        <div className="grid content-start gap-2 rounded-xl border bg-muted/30 p-4" data-identity-preview="">
          <p className="text-xs font-medium text-muted-foreground">Vista previa (ejemplos)</p>
          <ul className="grid gap-2">
            {SAMPLES.map((sample) => {
              const identity = valuationIdentity(sample, parts);
              return (
                <li key={sample.folio} className="rounded-lg border bg-card px-3 py-2">
                  <p className="text-[15px] font-semibold [overflow-wrap:anywhere]">{identity.name}</p>
                  <p className="truncate text-xs text-muted-foreground">{identity.detail}</p>
                </li>
              );
            })}
          </ul>
        </div>
        <div className="flex flex-wrap gap-2 lg:col-span-2">
          <Button type="button" disabled={busy || !changed} onClick={() => void save()}>
            {busy ? <Loader2 className="animate-spin" data-icon="inline-start" /> : null}
            Guardar identificación
          </Button>
          <Button type="button" variant="ghost" disabled={busy || parts.join() === DEFAULT_IDENTITY.join()} onClick={() => setParts([...DEFAULT_IDENTITY])}>Restablecer</Button>
        </div>
      </CardContent>
    </Card>
  );
}

function ColorPicker({ value, disabled, label, onChange }: { value: StatusColor; disabled: boolean; label: string; onChange: (color: StatusColor) => void }) {
  return (
    <div className="flex flex-wrap gap-1" role="radiogroup" aria-label={`Color de ${label}`}>
      {STATUS_COLORS.map((color) => (
        <button
          key={color}
          type="button"
          role="radio"
          aria-checked={value === color}
          aria-label={STATUS_COLOR_LABELS[color]}
          title={STATUS_COLOR_LABELS[color]}
          disabled={disabled}
          onClick={() => onChange(color)}
          className={cn("grid size-6 place-items-center rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50", value === color ? "ring-2 ring-foreground ring-offset-1 ring-offset-card" : "hover:ring-2 hover:ring-border")}
        >
          <span className={cn("size-4 rounded-full", STATUS_COLOR_CLASSES[color].dot)} />
        </button>
      ))}
    </div>
  );
}

function StatusesCard({ initial }: { initial: StatusItemInput[] }) {
  const [saved, setSaved] = useState(JSON.stringify(initial));
  const [items, setItems] = useState(initial);
  const [busy, setBusy] = useState(false);
  const own = items.filter((item) => item.own).length;
  const changed = JSON.stringify(items) !== saved;
  const labelOf = (stage: BaseStatusKey) => items.find((item) => item.key === stage)?.label || baseStatusDefaults(stage).label;

  const patch = (key: string, change: { label?: string; color?: StatusColor; hidden?: boolean; stage?: OpenStage }) =>
    setItems((current) => current.map((item) => (item.key === key ? ({ ...item, ...change } as StatusItemInput) : item)));
  const add = () => setItems((current) => {
    // After «En edición», where most of the work is.
    const index = current.findIndex((item) => item.key === "en_edicion");
    const next = [...current];
    next.splice(index + 1, 0, { own: true, key: newStatusKey(), label: "", color: "azul", hidden: false, stage: "en_edicion" });
    return next;
  });

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const parsed = statusesSchema.safeParse({ statuses: items });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? "Revisa los estados.");
      return;
    }
    setBusy(true);
    try {
      const next = toStatusInputs((await api.firm.saveValuationStatuses(parsed.data.statuses)).statuses);
      setItems(next);
      setSaved(JSON.stringify(next));
      toast.success("Estados guardados.");
    } catch (error) {
      toast.error(errorMessage(error, "No se pudieron guardar los estados."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(event) => void save(event)} data-valuation-statuses-settings="">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><CircleDot className="size-5" /> Estados de tus avalúos</CardTitle>
          <CardDescription>
            Cambia el nombre, el color y el orden de los estados, oculta los que no usas y agrega los de tu despacho. Un estado propio vive dentro de una etapa que
            no está terminada y se elige en el editor o en el menú ··· de la lista; las etapas del sistema siguen cambiando al enviar a revisión y al concluir.
            Un estado oculto solo aparece si algún avalúo lo tiene.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <ol className="grid gap-2" aria-label="Estados">
            {items.map((item, index) => (
              <li key={item.key} className={cn("grid gap-2 rounded-md border bg-card p-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center", item.hidden && "bg-muted/40")} data-status-item={item.key} data-own={item.own || undefined}>
                <div className="grid gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <ValuationStatusBadge view={{ key: item.key, label: item.label || "Nuevo estado", pluralLabel: "", hint: "", color: item.color }} className={cn("max-w-44", item.hidden && "opacity-50")} />
                    <Input
                      aria-label={`Nombre del estado ${index + 1}`}
                      className="h-8 w-48 flex-1 sm:max-w-64"
                      value={item.label}
                      maxLength={STATUS_NAME_MAX}
                      placeholder="Por ejemplo: En visita"
                      disabled={busy}
                      autoComplete="off"
                      onChange={(event) => patch(item.key, { label: event.target.value })}
                    />
                    {item.own ? (
                      <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        Dentro de
                        <NativeSelect size="sm" aria-label={`Etapa de ${item.label || "el nuevo estado"}`} value={item.stage} disabled={busy} onChange={(event) => patch(item.key, { stage: event.target.value as OpenStage })}>
                          {OPEN_STAGES.map((stage) => <NativeSelectOption key={stage} value={stage}>{labelOf(stage)}</NativeSelectOption>)}
                        </NativeSelect>
                      </label>
                    ) : (
                      <span className="text-xs text-muted-foreground">Etapa del sistema{item.label === baseStatusDefaults(item.key).label ? "" : `: ${baseStatusDefaults(item.key).label}`}</span>
                    )}
                  </div>
                  <ColorPicker value={item.color} disabled={busy} label={item.label || "el nuevo estado"} onChange={(color) => patch(item.key, { color })} />
                </div>
                <div className="flex gap-1">
                  <Button type="button" size="icon-sm" variant="outline" aria-label={`Subir ${item.label}`} title="Subir" disabled={busy || index === 0} onClick={() => setItems((current) => moved(current, index, -1))}><ArrowUp /></Button>
                  <Button type="button" size="icon-sm" variant="outline" aria-label={`Bajar ${item.label}`} title="Bajar" disabled={busy || index === items.length - 1} onClick={() => setItems((current) => moved(current, index, 1))}><ArrowDown /></Button>
                  <Button type="button" size="icon-sm" variant="outline" aria-pressed={item.hidden} aria-label={item.hidden ? `Mostrar ${item.label}` : `Ocultar ${item.label}`} title={item.hidden ? "Mostrar" : "Ocultar"} disabled={busy} onClick={() => patch(item.key, { hidden: !item.hidden })}>
                    {item.hidden ? <EyeOff /> : <Eye />}
                  </Button>
                  {item.own ? (
                    <Button type="button" size="icon-sm" variant="outline" className="text-destructive hover:text-destructive" aria-label={`Quitar ${item.label || "el nuevo estado"}`} title="Quitar: los avalúos que lo tengan quedan en su etapa" disabled={busy}
                      onClick={() => {
                        const before = items;
                        setItems((current) => current.filter((other) => other.key !== item.key));
                        toast(`Se quitó «${item.label || "el nuevo estado"}».`, { description: "Los avalúos que lo tengan quedan en su etapa. Falta guardar.", action: { label: "Deshacer", onClick: () => setItems(before) } });
                      }}>
                      <Trash2 />
                    </Button>
                  ) : null}
                </div>
              </li>
            ))}
          </ol>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={busy || !changed}>
              {busy ? <Loader2 className="animate-spin" data-icon="inline-start" /> : null}
              Guardar estados
            </Button>
            <Button type="button" variant="outline" disabled={busy || own >= MAX_OWN_STATUSES} onClick={add}><Plus data-icon="inline-start" /> Agregar estado</Button>
            <Button type="button" variant="ghost" disabled={busy} onClick={() => setItems([...toStatusInputs(defaultStatusCatalog()), ...items.filter((item) => item.own)].sort((a, b) => order(a, items) - order(b, items)))}>Restablecer los del sistema</Button>
          </div>
        </CardContent>
      </Card>
    </form>
  );
}

const order = (item: StatusItemInput, items: StatusItemInput[]) => items.findIndex((other) => other.key === item.key);
