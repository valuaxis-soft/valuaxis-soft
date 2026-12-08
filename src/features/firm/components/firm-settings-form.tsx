"use client";

import { ImageUp, Loader2, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { SignaturesEditor } from "@/features/valuations/components/editor/signatures-editor";
import {
  MAX_VALIDITY_MONTHS,
  MIN_VALIDITY_MONTHS,
  signatureListError,
  type ValuationSignature,
} from "@/features/valuations/services/valuation-signatures";
import { api, SessionExpiredError } from "@/lib/api-client";
import { formatValuationFolio, looksLikeRfc, normalizeFolioPrefix } from "../firm-rules";
import { CustomUnitsCard } from "./custom-units-card";
import type { FirmSettingsDto } from "../firm.service";

type FormState = {
  legalName: string;
  rfc: string;
  address: string;
  phone: string;
  email: string;
  signers: ValuationSignature[];
  validityMonths: string;
  folioPrefix: string;
};

const toForm = (settings: FirmSettingsDto): FormState => ({
  legalName: settings.legalName ?? "",
  rfc: settings.rfc ?? "",
  address: settings.address ?? "",
  phone: settings.phone ?? "",
  email: settings.email ?? "",
  signers: settings.signers,
  validityMonths: String(settings.validityMonths),
  folioPrefix: settings.folioPrefix,
});

/**
 * Whether the form holds changes not saved yet (video 9.7, 02:00: the data
 * typed at the top were not saved and nothing said so; the button is at the
 * end of the page, under other cards with their own «Guardar»).
 */
export function firmFormChanged(form: FormState, settings: FirmSettingsDto): boolean {
  return JSON.stringify(form) !== JSON.stringify(toForm(settings));
}

const errorMessage = (error: unknown, fallback: string) =>
  error instanceof SessionExpiredError ? "Tu sesión expiró. Vuelve a iniciar sesión." : error instanceof Error ? error.message : fallback;

/** Datos del despacho: letterhead, logo and the defaults of new valuations. */
export function FirmSettingsForm() {
  const [settings, setSettings] = useState<FirmSettingsDto | null>(null);
  const [form, setForm] = useState<FormState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"save" | "logo" | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const changed = Boolean(settings && form && firmFormChanged(form, settings));

  // Leaving with changes not saved asks first, as the editor does.
  useEffect(() => {
    if (!changed) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [changed]);

  useEffect(() => {
    let active = true;
    api.firm.get()
      .then((next) => { if (active) { setSettings(next); setForm(toForm(next)); } })
      .catch((error: unknown) => { if (active) setLoadError(errorMessage(error, "No se pudieron cargar los datos del despacho.")); });
    return () => { active = false; };
  }, []);

  if (loadError) return <p className="rounded-lg border border-destructive/40 p-4 text-sm text-destructive">{loadError}</p>;
  if (!settings || !form) {
    return (
      <div className="flex items-center gap-2 rounded-lg border p-4 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" /> Cargando los datos del despacho…
      </div>
    );
  }

  const set = (key: Exclude<keyof FormState, "signers">) => (event: { target: { value: string } }) =>
    setForm((current) => (current ? { ...current, [key]: event.target.value } : current));

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const signersError = signatureListError(form.signers);
    if (signersError) {
      toast.error(signersError);
      return;
    }
    setBusy("save");
    try {
      const next = await api.firm.save({
        legalName: form.legalName,
        rfc: form.rfc,
        address: form.address,
        phone: form.phone,
        email: form.email,
        signers: form.signers,
        validityMonths: Number(form.validityMonths),
        // The comparables' validity is saved with the review checklist (Revisión de comparables, below).
        folioPrefix: form.folioPrefix,
      });
      setSettings(next);
      setForm(toForm(next));
      toast.success("Datos del despacho guardados.");
      // The pages kept by the browser (an open valuation's header) read them again.
      router.refresh();
    } catch (error) {
      toast.error(errorMessage(error, "No se pudieron guardar los datos."));
    } finally {
      setBusy(null);
    }
  };

  const uploadLogo = async (file: File | undefined) => {
    if (!file) return;
    setBusy("logo");
    try {
      const { logoUrl } = await api.firm.uploadLogo(file);
      setSettings({ ...settings, logoUrl });
      toast.success("Logotipo actualizado.");
    } catch (error) {
      toast.error(errorMessage(error, "No se pudo subir el logotipo."));
    } finally {
      setBusy(null);
      if (fileInput.current) fileInput.current.value = "";
    }
  };

  const removeLogo = async () => {
    setBusy("logo");
    try {
      await api.firm.deleteLogo();
      setSettings({ ...settings, logoUrl: null });
      toast.success("Logotipo quitado.");
    } catch (error) {
      toast.error(errorMessage(error, "No se pudo quitar el logotipo."));
    } finally {
      setBusy(null);
    }
  };

  const prefixPreview = normalizeFolioPrefix(form.folioPrefix) || "VLO";

  return (
    <form onSubmit={save} className="grid gap-6">
      <Card>
        <CardHeader>
          <CardTitle>Membrete</CardTitle>
          <CardDescription>
            Aparece en el encabezado de cada página del dictamen. Si un avalúo tiene su propia imagen o datos en la carátula, esos
            tienen prioridad.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex h-24 w-48 items-center justify-center overflow-hidden rounded-md border bg-white">
              {settings.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={settings.logoUrl} alt="Logotipo del despacho" className="max-h-full max-w-full object-contain" />
              ) : (
                <span className="text-xs text-muted-foreground">Sin logotipo</span>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <input
                ref={fileInput}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(event) => void uploadLogo(event.target.files?.[0])}
              />
              <Button type="button" variant="outline" disabled={busy !== null} onClick={() => fileInput.current?.click()}>
                {busy === "logo" ? <Loader2 className="size-4 animate-spin" /> : <ImageUp className="size-4" />}
                {settings.logoUrl ? "Cambiar logotipo" : "Subir logotipo"}
              </Button>
              {settings.logoUrl ? (
                <Button type="button" variant="ghost" disabled={busy !== null} onClick={() => void removeLogo()}>
                  <Trash2 className="size-4" /> Quitar
                </Button>
              ) : null}
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            El nombre del membrete es el del equipo, <span className="font-medium text-foreground">{settings.name}</span>; se cambia en Equipo.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="firm-legal-name">Razón social</FieldLabel>
              <Input id="firm-legal-name" value={form.legalName} maxLength={220} onChange={set("legalName")} />
            </Field>
            <Field>
              <FieldLabel htmlFor="firm-rfc">RFC <span className="font-normal text-muted-foreground">(opcional)</span></FieldLabel>
              <Input id="firm-rfc" value={form.rfc} maxLength={20} autoComplete="off" onChange={set("rfc")} className="uppercase" />
              <FieldDescription data-firm-rfc-note="">
                {form.rfc.trim() && !looksLikeRfc(form.rfc)
                  ? "No tiene la forma de un RFC (3 o 4 letras, 6 números y 3 de homoclave); se guarda como lo escribiste."
                  : "En cada avalúo eliges si se imprime en el encabezado."}
              </FieldDescription>
            </Field>
            <Field className="sm:col-span-2">
              <FieldLabel htmlFor="firm-address">Dirección</FieldLabel>
              <Textarea id="firm-address" rows={2} value={form.address} maxLength={500} onChange={set("address")} />
            </Field>
            <Field>
              <FieldLabel htmlFor="firm-phone">Teléfono</FieldLabel>
              <Input id="firm-phone" type="tel" value={form.phone} maxLength={30} onChange={set("phone")} />
            </Field>
            <Field>
              <FieldLabel htmlFor="firm-email">Correo</FieldLabel>
              <Input id="firm-email" type="email" value={form.email} maxLength={180} onChange={set("email")} />
            </Field>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Avalúos nuevos</CardTitle>
          <CardDescription>Con qué datos nace cada avalúo. En cada uno se pueden cambiar desde la carátula.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <SignaturesEditor
              title="Firmas de los avalúos nuevos"
              description="Quienes firman normalmente. Si no agregas ninguna, las firmas se capturan en la carátula de cada avalúo."
              idPrefix="firm-signer"
              signatures={form.signers}
              readOnly={busy !== null}
              onChange={(signers) => setForm((current) => (current ? { ...current, signers } : current))}
            />
          </div>
          <Field>
            <FieldLabel htmlFor="firm-validity">Vigencia (meses)</FieldLabel>
            <Input id="firm-validity" type="number" min={MIN_VALIDITY_MONTHS} max={MAX_VALIDITY_MONTHS} step={1} value={form.validityMonths} onChange={set("validityMonths")} />
            <FieldDescription>De 1 a 12 meses completos, contados desde la fecha del avalúo. En cada avalúo se puede cambiar.</FieldDescription>
          </Field>
          <Field>
            <FieldLabel htmlFor="firm-prefix">Prefijo del folio</FieldLabel>
            <Input id="firm-prefix" value={form.folioPrefix} maxLength={10} className="uppercase" onChange={set("folioPrefix")} />
            <FieldDescription>
              Los folios se verán como {formatValuationFolio(prefixPreview, 1)}. Un prefijo nuevo empieza en 0001; uno que ya usaste sigue su consecutivo.
            </FieldDescription>
          </Field>
        </CardContent>
      </Card>

      <CustomUnitsCard />

      {/* While something is not saved the bar stays in sight at the foot of the screen, wherever the page is. */}
      <div
        className={changed ? "sticky bottom-3 z-20 flex flex-wrap items-center justify-end gap-3 rounded-lg border bg-background/95 p-3 shadow-lift backdrop-blur" : "flex justify-end"}
        data-firm-save-bar={changed ? "pendiente" : "guardado"}
      >
        {changed ? <p className="mr-auto text-sm font-medium text-highlight-strong" role="status">Hay cambios sin guardar en los datos del despacho.</p> : null}
        <Button type="submit" disabled={busy !== null}>
          {busy === "save" ? <Loader2 className="size-4 animate-spin" /> : null}
          Guardar datos del despacho
        </Button>
      </div>
    </form>
  );
}
