"use client";

import { Loader2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { OWN_NAME_MAX } from "@/features/firm/valuation-identity";
import { api, SessionExpiredError } from "@/lib/api-client";

/** «Nombre para ubicarlo»: the name a valuation goes by in the firm's lists; left empty, it goes back to the firm's combination. */
export function ValuationNameDialog({ open, onOpenChange, valuationId, ownName, automaticName, onSaved }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  valuationId: string;
  ownName: string | null;
  /** What it goes by without a name of its own. */
  automaticName: string;
  onSaved: (ownName: string | null) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {/* Mounted on opening: it starts from the name it has. */}
        {open ? <NameForm valuationId={valuationId} ownName={ownName} automaticName={automaticName} onClose={() => onOpenChange(false)} onSaved={onSaved} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function NameForm({ valuationId, ownName, automaticName, onClose, onSaved }: { valuationId: string; ownName: string | null; automaticName: string; onClose: () => void; onSaved: (ownName: string | null) => void }) {
  const [name, setName] = useState(ownName ?? "");
  const [pending, setPending] = useState(false);

  const save = async (next: string) => {
    setPending(true);
    try {
      const saved = await api.valuations.setName(valuationId, next.trim() || null);
      onSaved(saved.ownName);
      onClose();
      toast.success(saved.ownName ? `Listo: lo encuentras como «${saved.ownName}».` : "Listo: vuelve a mostrarse como el resto.");
    } catch (error) {
      toast.error(error instanceof SessionExpiredError ? "Tu sesión expiró. Vuelve a iniciar sesión." : error instanceof Error ? error.message : "No se pudo guardar el nombre.");
    } finally {
      setPending(false);
    }
  };

  return (
    <form onSubmit={(event: FormEvent) => { event.preventDefault(); event.stopPropagation(); void save(name); }} className="grid gap-4">
      <DialogHeader>
        <DialogTitle>Nombre para ubicarlo</DialogTitle>
        <DialogDescription>Con este nombre lo ves en Inicio, en la lista, en el buscador y en los avisos. No se imprime en el avalúo.</DialogDescription>
      </DialogHeader>
      <Field>
        <FieldLabel htmlFor="valuation-own-name">Nombre</FieldLabel>
        <Input id="valuation-own-name" value={name} maxLength={OWN_NAME_MAX} autoComplete="off" autoFocus placeholder={automaticName} onChange={(event) => setName(event.target.value)} />
        <FieldDescription>Si lo dejas vacío se muestra como «{automaticName}», según lo que eligió tu despacho.</FieldDescription>
      </Field>
      <DialogFooter>
        {ownName ? <Button type="button" variant="ghost" className="sm:mr-auto" disabled={pending} onClick={() => void save("")}>Quitar nombre</Button> : null}
        <Button type="button" variant="outline" disabled={pending} onClick={onClose}>Cancelar</Button>
        <Button type="submit" disabled={pending}>
          {pending ? <Loader2 className="animate-spin" data-icon="inline-start" /> : null}
          Guardar nombre
        </Button>
      </DialogFooter>
    </form>
  );
}
