"use client";

import { FormEvent, useEffect, useId, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, CircleAlert, CircleCheck, CreditCard, Loader2, Plus } from "lucide-react";
import { toast } from "sonner";

import { ValuaxisLogo } from "@/components/brand/valuaxis-logo";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { cn } from "@/lib/utils";
import type { ValuationCreationCatalogs } from "@/features/valuations/services/valuation-catalogs.service";
import { PHONE_ACCOUNT_LINK } from "@/features/account/phone/phone-link";
import {
  NEW_OWN_CHOICE,
  appraisalKindChoices,
  appraisalKindOfChoice,
  isOwnKindKey,
  normalizePropertyKind,
} from "@/features/valuations/services/property-kinds";
import {
  APPRAISAL_CLASSES,
  APPRAISAL_CLASS_LABELS,
  classOfPropertyKind,
  defaultEssence,
  essenceChoices,
  propertyKindFor,
  type AppraisalClass,
} from "@/features/valuations/services/appraisal-subject";
import type { FirmLists } from "@/features/firm/firm-lists";
import { api } from "@/lib/api-client";
import { PAY_NOW_CODES, formatPrice, type PayNowTerms } from "@/features/billing/pay-now-rules";
import { DEFAULT_IDENTITY, OWN_NAME_MAX, valuationIdentity, type IdentityPart } from "@/features/firm/valuation-identity";
import { BASE_TEMPLATES, BASE_TEMPLATE_NOTICE, baseTemplateForClass, baseTemplateOf } from "@/features/valuations/services/base-templates";
import { ExtendableSelect } from "./extendable-select";

type CatalogMissing = {
  code: string;
  label: string;
};

type TemplateOption = ValuationCreationCatalogs["templates"][number];

/** Whether the option chosen of a catalog is «Otro»/«Otra»: then the form asks «¿Cuál?». */
export function choosesOwnKind(options: ReadonlyArray<{ id: number; key?: string }>, id: string) {
  return isOwnKindKey(options.find((option) => option.id.toString() === id)?.key);
}

/** «Una plantilla mía»: what «¿Con qué plantilla empiezas?» holds when a template of the firm's own is chosen. */
export const OWN_TEMPLATE_START = "own";

/** The choice of a base template of the Provider in «¿Con qué plantilla empiezas?». */
const baseStart = (key: string) => `base:${key}`;

/** The base template a start chooses, or null for one of the firm's own. */
export function baseTemplateOfStart(start: string) {
  return start.startsWith("base:") ? baseTemplateOf(start.slice("base:".length)) : null;
}

/** A base template chosen follows the «Clase de avalúo»: machinery's for machinery, the real estate one for the rest. */
export function startForClass(start: string, appraisalClass: AppraisalClass) {
  return baseTemplateOfStart(start) ? baseStart(baseTemplateForClass(appraisalClass)) : start;
}

/** The firm's template the "Plantillas" page sent (by its public id), when it is one of the offered documents. */
function preselectedTemplateId(templates: TemplateOption[], publicId: string | null) {
  return templates.find((template) => template.document && template.publicId === publicId)?.id.toString() ?? null;
}

/** The kind of valuation and, when it says, of property a firm's template is meant for, as the form's values. */
export function typesOfTemplate(templates: TemplateOption[], templateId: string): { appraisalTypeId?: string; propertyTypeId?: string } {
  const template = templates.find((item) => item.document && item.id.toString() === templateId);
  if (!template) return {};
  return {
    ...(template.appraisalTypeId ? { appraisalTypeId: String(template.appraisalTypeId) } : {}),
    ...(template.propertyTypeId ? { propertyTypeId: String(template.propertyTypeId) } : {}),
  };
}

/**
 * The class and essence a «Tipo de bien» of the catalog stands for (a firm's
 * template says which it is meant for): machinery, or the real estate essence
 * of that kind; «Otro» starts on the class's first essence.
 */
export function subjectOfPropertyType(catalog: ReadonlyArray<{ id: number; key?: string; label: string }>, propertyTypeId: string | undefined) {
  const key = normalizePropertyKind(catalog.find((option) => option.id.toString() === propertyTypeId)?.key);
  const appraisalClass = classOfPropertyKind(key);
  const essence = appraisalClass === "INMUEBLE"
    ? essenceChoices("INMUEBLE", []).find((choice) => choice.value !== NEW_OWN_CHOICE && propertyKindFor("INMUEBLE", choice.value) === key)?.value
    : undefined;
  return { appraisalClass, essence: essence ?? defaultEssence(appraisalClass) };
}

/** The «Tipo de bien» of the catalog a class and essence stand for, by its id; the first one when the catalog lacks it. */
export function propertyTypeIdFor(catalog: ReadonlyArray<{ id: number; key?: string }>, appraisalClass: AppraisalClass, essence: string) {
  const key = propertyKindFor(appraisalClass, essence);
  return (catalog.find((option) => normalizePropertyKind(option.key) === key) ?? catalog[0])?.id;
}

/** The form kept in this tab while Stripe takes the payment of «Generar nuevo avalúo», to fill it again on coming back. */
const PAY_NOW_DRAFT_KEY = "valuaxis:generar-avaluo";

/** What the page says when the browser comes back from paying (the billing page adds `pago`). */
export type PayReturn = "exito" | "pendiente" | "cancelado";

const PAY_RETURN_TEXT: Record<PayReturn, string> = {
  exito: "Pago recibido: ya tienes un avalúo disponible. Oprime «Generar nuevo avalúo» para crear el expediente.",
  pendiente: "Stripe aún está confirmando tu pago. En cuanto se acredite, oprime «Generar nuevo avalúo».",
  cancelado: "No se hizo ningún cargo. Puedes intentar el pago otra vez cuando quieras.",
};

const EMPTY_FIRM_LISTS: FirmLists = { essences: { INMUEBLE: [], MAQUINARIA: [], AGROPECUARIO: [] }, appraisalKinds: [] };

/** The responsible user proposed: who creates the valuation, not the first of the list (the administrator, by name); the first when he is not in it. */
export function defaultResponsibleUserId(users: ReadonlyArray<Pick<ValuationCreationCatalogs["responsibleUsers"][number], "id">>, currentUserId: number | null): string {
  const own = currentUserId === null ? undefined : users.find((user) => user.id === currentUserId);
  return (own ?? users[0])?.id?.toString() ?? "";
}

export function CreateValuationForm({
  catalogs,
  preselectedTemplate = null,
  phoneRequired = null,
  identityParts = DEFAULT_IDENTITY,
  currentUserId = null,
  payReturn = null,
}: {
  /** The browser came back from paying one Avalúo Disponible to generate this valuation. */
  payReturn?: PayReturn | null;
  /** Who creates it: proposed as its responsible user when he is one of the firm's. */
  currentUserId?: number | null;
  /** What names the firm's valuations in its lists. */
  identityParts?: readonly IdentityPart[];
  catalogs: ValuationCreationCatalogs;
  /** "Crear avalúo con esta plantilla": the public id of the firm's template to start on. */
  preselectedTemplate?: string | null;
  /** PHONE_VERIFICATION_REQUIRED and the person's phone is not verified: why the valuation cannot be created. */
  phoneRequired?: string | null;
}) {
  const router = useRouter();
  const startGroup = useId();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(phoneRequired);
  /** A page where the person can fix the error, as the server offers it. */
  const [errorLink, setErrorLink] = useState<string | null>(phoneRequired ? PHONE_ACCOUNT_LINK : null);
  const [missingCatalog, setMissingCatalog] = useState<string | null>(null);
  /** No balance: «Generar nuevo avalúo» offers to pay one now (commercial policies v2, section 4). */
  const [payNow, setPayNow] = useState<PayNowTerms | null>(null);
  const [paying, setPaying] = useState(false);
  const [firmLists, setFirmLists] = useState<FirmLists>(catalogs.firmLists ?? EMPTY_FIRM_LISTS);
  const [form, setForm] = useState(() => {
    const preselected = preselectedTemplateId(catalogs.templates, preselectedTemplate);
    const templateTypes = preselected ? typesOfTemplate(catalogs.templates, preselected) : {};
    const subject = subjectOfPropertyType(catalogs.propertyTypes, templateTypes.propertyTypeId);
    const firstOwn = catalogs.templates.find((template) => template.document)?.id.toString() ?? "";
    return {
      title: "",
      clientName: "",
      ownName: "",
      appraisalTypeId: catalogs.appraisalTypes[0]?.id?.toString() ?? "",
      propertyTypeId: catalogs.propertyTypes[0]?.id?.toString() ?? "",
      operationTypeId: catalogs.operationTypes[0]?.id?.toString() ?? "",
      templateId: preselected ?? firstOwn,
      // «Plantilla base del Proveedor» of the class, unless the «Plantillas» page sent one of the firm's.
      start: preselected ? OWN_TEMPLATE_START : baseStart(baseTemplateForClass(subject.appraisalClass)),
      responsibleUserId: defaultResponsibleUserId(catalogs.responsibleUsers, currentUserId),
      appraisalTypeOther: "",
      operationTypeOther: "",
      appraisalClass: subject.appraisalClass as AppraisalClass,
      essence: subject.essence,
      essenceOther: "",
      ...templateTypes,
    };
  });

  const missing = useMemo<CatalogMissing | null>(() => {
    if (!catalogs.appraisalTypes.length) return { code: "CATALOG_TYPE_APPRAISAL_MISSING", label: "Tipo de avalúo" };
    if (!catalogs.propertyTypes.length) return { code: "CATALOG_PROPERTY_TYPE_MISSING", label: "Tipo de bien" };
    if (!catalogs.operationTypes.length) return { code: "CATALOG_OPERATION_TYPE_MISSING", label: "Tipo de operación" };
    if (!catalogs.responsibleUsers.length) return { code: "RESPONSIBLE_USER_MISSING", label: "Usuario responsable" };
    return null;
  }, [catalogs]);

  // The firm's own templates hold a whole document and serve any type; the system's row is not offered: the base templates are.
  const firmTemplates = catalogs.templates.filter((template) => template.document);
  const chosenTemplate = firmTemplates.find((template) => template.id.toString() === form.templateId);
  const chosenBase = baseTemplateOfStart(form.start);
  const ownKinds = {
    operation: choosesOwnKind(catalogs.operationTypes, form.operationTypeId),
  };
  // «Tipo de avalúo»: the catalog's, the firm's own and «Otro…»; a name of its own is the catalog's «Otro» with that name.
  const appraisalCatalog = catalogs.appraisalTypes.filter((option) => !isOwnKindKey(option.key)).map((option) => ({ key: (option.key ?? "").toLowerCase(), label: option.label }));
  const appraisalOther = catalogs.appraisalTypes.find((option) => isOwnKindKey(option.key));
  const appraisalChoices = appraisalKindChoices(firmLists.appraisalKinds, undefined, appraisalCatalog);
  const chosenAppraisalType = catalogs.appraisalTypes.find((option) => option.id.toString() === form.appraisalTypeId);
  const appraisalChoice = !chosenAppraisalType ? "" : isOwnKindKey(chosenAppraisalType.key)
    ? (form.appraisalTypeOther && appraisalChoices.some((choice) => choice.value === `own:${form.appraisalTypeOther}`) ? `own:${form.appraisalTypeOther}` : NEW_OWN_CHOICE)
    : (chosenAppraisalType.key ?? "").toLowerCase();
  const chooseAppraisalKind = (choice: string, typed = "") => {
    const { key, ownName } = appraisalKindOfChoice(choice, typed);
    const option = isOwnKindKey(key) ? appraisalOther : catalogs.appraisalTypes.find((item) => (item.key ?? "").toLowerCase() === key);
    if (!option) return;
    setForm((current) => ({ ...current, appraisalTypeOther: ownName }));
    update("appraisalTypeId", option.id.toString());
  };
  const essences = essenceChoices(form.appraisalClass, firmLists.essences[form.appraisalClass]);
  const essenceName = form.essence === NEW_OWN_CHOICE ? form.essenceOther.trim() : form.essence;

  const shownAs = valuationIdentity({ folio: "su folio", title: form.title, client: form.clientName, ownName: form.ownName }, identityParts).name;

  const keepInFirmList = async (item: Parameters<typeof api.firm.addFirmListItem>[0]) => {
    try {
      const saved = await api.firm.addFirmListItem(item);
      setFirmLists(saved.lists);
      toast.success(`«${item.name}» quedó en la lista del despacho.`);
      return true;
    } catch {
      toast.error("No se pudo guardar en la lista del despacho. Intenta de nuevo.");
      return false;
    }
  };

  const update = (key: keyof typeof form, value: string) => {
    setForm((current) => {
      const templateTypes = key === "templateId" ? typesOfTemplate(catalogs.templates, value) : null;
      const base = key === "start" ? baseTemplateOfStart(value) : null;
      return {
        ...current,
        [key]: value,
        // A base template proposes its class; another class keeps a base template of its own.
        ...(base && base.appraisalClass !== current.appraisalClass ? { appraisalClass: base.appraisalClass, essence: defaultEssence(base.appraisalClass), essenceOther: "" } : null),
        ...(key === "appraisalClass" ? { start: startForClass(current.start, value as AppraisalClass) } : null),
        // Choosing a template of the firm's starts on it.
        ...(key === "templateId" ? { start: OWN_TEMPLATE_START } : null),
        // Choosing a firm's template sets the kinds of valuation and property it is meant for; they still change.
        ...templateTypes,
        ...(templateTypes?.propertyTypeId ? { ...subjectOfPropertyType(catalogs.propertyTypes, templateTypes.propertyTypeId), essenceOther: "" } : null),
        // Another class proposes its own essences.
        ...(key === "appraisalClass" ? { essence: defaultEssence(value as AppraisalClass), essenceOther: "" } : null),
      };
    });
  };

  // Back from paying: the form as it was left before going to Stripe.
  useEffect(() => {
    if (!payReturn) return;
    let saved: string | null = null;
    try {
      saved = window.sessionStorage.getItem(PAY_NOW_DRAFT_KEY);
      window.sessionStorage.removeItem(PAY_NOW_DRAFT_KEY);
    } catch { return; }
    if (!saved) return;
    try {
      const draft = JSON.parse(saved) as Partial<typeof form>;
      const frame = requestAnimationFrame(() => setForm((current) => ({ ...current, ...draft })));
      return () => cancelAnimationFrame(frame);
    } catch { /* a draft that does not read is left behind */ }
  }, [payReturn]);

  const payAndGenerate = async () => {
    setPaying(true);
    try {
      try { window.sessionStorage.setItem(PAY_NOW_DRAFT_KEY, JSON.stringify(form)); } catch { /* without storage the form is filled again by hand */ }
      const back = `/workspace?action=new${preselectedTemplate ? `&plantilla=${encodeURIComponent(preselectedTemplate)}` : ""}`;
      const { url } = await api.billing.buyCredits(1, back);
      window.location.assign(url);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo iniciar el pago. Intenta de nuevo.");
      setPaying(false);
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setErrorLink(null);
    setMissingCatalog(null);
    setPayNow(null);

    if (missing) {
      setError("No podemos crear el avalúo porque falta configuración del sistema. Avísale a quien administra tu despacho.");
      setMissingCatalog(missing.label);
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/avaluos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: form.title,
          clientName: form.clientName,
          ...(form.ownName.trim() ? { ownName: form.ownName.trim() } : null),
          appraisalTypeId: Number(form.appraisalTypeId),
          // The catalog's «Tipo de bien» follows from what is valued; the server checks it again.
          propertyTypeId: propertyTypeIdFor(catalogs.propertyTypes, form.appraisalClass, essenceName),
          operationTypeId: Number(form.operationTypeId),
          appraisalClass: form.appraisalClass,
          essence: essenceName,
          ...(chosenBase
            ? { baseTemplate: chosenBase.key, templateId: null }
            : { templateId: form.templateId ? Number(form.templateId) : null }),
          responsibleUserId: form.responsibleUserId ? Number(form.responsibleUserId) : null,
          // «¿Cuál?» goes only with a kind chosen as «Otro».
          ...(isOwnKindKey(chosenAppraisalType?.key) ? { appraisalTypeOther: form.appraisalTypeOther.trim() } : null),
          ...(ownKinds.operation ? { operationTypeOther: form.operationTypeOther.trim() } : null),
        }),
      });
      const json = await response.json();

      if (!response.ok || !json?.data?.workspaceUrl) {
        setError(json?.error ?? "No pudimos crear el avalúo. Revisa los datos e inténtalo de nuevo.");
        setMissingCatalog(json?.missingCatalog ?? null);
        setErrorLink(typeof json?.link === "string" ? json.link : null);
        if (json?.code === PAY_NOW_CODES.create) setPayNow({ price: typeof json.price === "number" ? json.price : null, canPay: json.canPay === true });
        return;
      }

      toast.success("Listo, tu avalúo está creado.");
      router.replace(json.data.workspaceUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No pudimos crear el avalúo. Revisa tu conexión e inténtalo de nuevo.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-dvh bg-background">
      <div className="border-b border-border">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between gap-3 px-4">
          <Link href="/dashboard" aria-label="Valuaxis Soft, ir al inicio" className="rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
            <ValuaxisLogo />
          </Link>
          <Link href="/avaluos" className={cn(buttonVariants({ variant: "ghost" }), "h-11 gap-1.5 px-3 sm:h-9")}>
            <ArrowLeft aria-hidden="true" />
            Volver a avalúos
          </Link>
        </div>
      </div>
      <main id="contenido" className="mx-auto max-w-3xl px-4 pt-8 pb-16">
        <p className="text-sm font-medium text-primary">Nuevo avalúo</p>
        <h1 className="font-display mt-1 text-3xl font-semibold tracking-tight sm:text-3xl">¿Qué vas a valuar?</h1>
        <p className="mt-2 text-sm text-muted-foreground sm:text-base">
          Con estos datos se crea el avalúo y abres el editor. El folio se asigna solo y todo lo puedes cambiar después.
        </p>

        {payReturn && !error ? (
          <div role="status" className="mt-6 flex gap-3 rounded-xl border border-border bg-muted/40 p-4 text-sm" data-pay-return={payReturn}>
            <CircleCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
            <p className="font-medium text-foreground">{PAY_RETURN_TEXT[payReturn]}</p>
          </div>
        ) : null}

        {error ? (
          <div role="alert" className="mt-6 flex gap-3 rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm">
            <CircleAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
            <div>
              <p className="font-medium text-foreground">{error}</p>
              {missingCatalog ? <p className="mt-1 text-muted-foreground">Catálogo faltante: {missingCatalog}</p> : null}
              {payNow ? (
                <div className="mt-3 grid gap-2" data-pay-now>
                  {payNow.price !== null ? (
                    <p className="text-muted-foreground">
                      Precio por avalúo: <span className="font-medium text-foreground tabular-nums">{formatPrice(payNow.price)}</span> con IVA incluido; se paga con
                      tarjeta en la página segura de Stripe y vuelves aquí para generar el avalúo.
                    </p>
                  ) : null}
                  {payNow.canPay ? (
                    <div>
                      <Button type="button" className="h-11 gap-2 sm:h-9" onClick={payAndGenerate} disabled={paying} data-pay-now-button>
                        {paying ? <Loader2 className="animate-spin" aria-hidden="true" /> : <CreditCard aria-hidden="true" />}
                        {payNow.price !== null ? `Pagar ${formatPrice(payNow.price)} y continuar` : "Pagar y continuar"}
                      </Button>
                    </div>
                  ) : (
                    <p className="text-muted-foreground">Pide a quien administra los pagos de tu despacho que compre avalúos en «Plan y facturación».</p>
                  )}
                </div>
              ) : errorLink === PHONE_ACCOUNT_LINK ? (
                <Link href={errorLink} className="mt-2 inline-block font-medium text-primary underline underline-offset-4" data-phone-required-link>
                  Verificar mi teléfono en «Mi cuenta»
                </Link>
              ) : errorLink === "/organizacion/facturacion" ? (
                <Link href={errorLink} className="mt-2 inline-block font-medium text-primary underline underline-offset-4" data-buy-credits-link>
                  Comprar avalúos en «Plan y facturación»
                </Link>
              ) : null}
            </div>
          </div>
        ) : null}

        <form className="mt-6 grid gap-6" onSubmit={handleSubmit}>
          <fieldset className="rounded-2xl border border-border bg-card p-4 sm:p-6">
            <legend className="px-1 text-sm font-semibold">El trabajo</legend>
            <FieldGroup className="mt-2">
              <div className="grid gap-4 md:grid-cols-2">
                <TextField label="Título del avalúo" placeholder="Ej. Casa en Providencia" value={form.title} onChange={(value) => update("title", value)} />
                <TextField
                  label="Nombre del cliente"
                  placeholder="Persona o empresa que lo solicita"
                  value={form.clientName}
                  onChange={(value) => update("clientName", value)}
                />
                <SelectField
                  label="Usuario responsable"
                  value={form.responsibleUserId}
                  onChange={(value) => update("responsibleUserId", value)}
                  options={catalogs.responsibleUsers}
                />
              </div>
              <Field>
                <FieldLabel htmlFor="create-valuation-name">Nombre para ubicarlo (opcional)</FieldLabel>
                <Input
                  id="create-valuation-name"
                  className="h-11 text-base sm:h-9 sm:text-sm"
                  maxLength={OWN_NAME_MAX}
                  autoComplete="off"
                  placeholder="Ej. Casa Providencia, banco"
                  value={form.ownName}
                  onChange={(event) => update("ownName", event.target.value)}
                />
                <FieldDescription>
                  En tus listas lo verás como «<strong className="font-semibold text-foreground" data-name-preview="">{shownAs}</strong>». El nombre no se imprime y lo cambias cuando quieras.
                </FieldDescription>
              </Field>
            </FieldGroup>
          </fieldset>

          <fieldset className="rounded-2xl border border-border bg-card p-4 sm:p-6">
            <legend className="px-1 text-sm font-semibold">El bien y el propósito</legend>
            <FieldGroup className="mt-2">
              <div className="grid gap-4 md:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="create-valuation-class">Clase de avalúo</FieldLabel>
                  <NativeSelect
                    id="create-valuation-class"
                    className="w-full [&_select]:h-11 sm:[&_select]:h-9"
                    value={form.appraisalClass}
                    onChange={(event) => update("appraisalClass", event.target.value)}
                    data-appraisal-class
                  >
                    {APPRAISAL_CLASSES.map((appraisalClass) => (
                      <NativeSelectOption key={appraisalClass} value={appraisalClass}>{APPRAISAL_CLASS_LABELS[appraisalClass]}</NativeSelectOption>
                    ))}
                  </NativeSelect>
                  <FieldDescription>
                    {form.appraisalClass === "MAQUINARIA"
                      ? "El dictamen habla de un bien mueble y la carátula pide los datos de la máquina. Se elige al crear el avalúo."
                      : form.appraisalClass === "AGROPECUARIO"
                        ? "Cultivos, ganado y forestales."
                        : "Casas, departamentos, oficinas, locales, bodegas, edificios y terrenos."}
                  </FieldDescription>
                </Field>
                <Field>
                  <FieldLabel htmlFor="create-valuation-essence">¿Qué se está valuando?</FieldLabel>
                  <ExtendableSelect
                    id="create-valuation-essence"
                    selectClassName="w-full [&_select]:h-11 sm:[&_select]:h-9"
                    inputClassName="h-11 text-base sm:h-9 sm:text-sm"
                    required
                    choices={essences}
                    value={form.essence}
                    onChange={(value) => update("essence", value)}
                    typed={form.essenceOther}
                    onTypedChange={(value) => update("essenceOther", value)}
                    placeholder={form.appraisalClass === "MAQUINARIA" ? "Ej. Grúa" : form.appraisalClass === "AGROPECUARIO" ? "Ej. Huerta de aguacate" : "Ej. Hotel boutique"}
                    onKeep={async (name) => {
                      const kept = await keepInFirmList({ list: "queSeValua", appraisalClass: form.appraisalClass, name });
                      if (kept) setForm((current) => ({ ...current, essence: name, essenceOther: "" }));
                      return kept;
                    }}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="create-valuation-appraisal-kind">Tipo de avalúo</FieldLabel>
                  <ExtendableSelect
                    id="create-valuation-appraisal-kind"
                    selectClassName="w-full [&_select]:h-11 sm:[&_select]:h-9"
                    inputClassName="h-11 text-base sm:h-9 sm:text-sm"
                    required
                    choices={appraisalChoices}
                    value={appraisalChoice}
                    onChange={(value) => chooseAppraisalKind(value)}
                    typed={appraisalChoice === NEW_OWN_CHOICE ? form.appraisalTypeOther : ""}
                    onTypedChange={(value) => setForm((current) => ({ ...current, appraisalTypeOther: value }))}
                    placeholder="Ej. Arbitraje"
                    onKeep={async (name) => {
                      const kept = await keepInFirmList({ list: "tipoAvaluo", name });
                      if (kept) chooseAppraisalKind(`own:${name}`);
                      return kept;
                    }}
                  />
                </Field>
                <SelectField
                  label="Tipo de operación"
                  value={form.operationTypeId}
                  onChange={(value) => update("operationTypeId", value)}
                  options={catalogs.operationTypes}
                  other={ownKinds.operation ? { value: form.operationTypeOther, onChange: (value) => update("operationTypeOther", value), placeholder: "Ej. Dación en pago" } : undefined}
                />
              </div>
            </FieldGroup>
          </fieldset>

          <fieldset className="rounded-2xl border border-border bg-card p-4 sm:p-6" data-template-choice>
            <legend className="px-1 text-sm font-semibold">¿Con qué plantilla empiezas?</legend>
            <p className="mt-2 rounded-lg border border-primary/20 bg-primary/5 px-3 py-2 text-sm text-foreground" data-template-notice>
              {BASE_TEMPLATE_NOTICE}
            </p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Plantilla con que empieza el avalúo">
              {BASE_TEMPLATES.map((template) => (
                <TemplateOption
                  key={template.key}
                  name={startGroup}
                  title={template.name}
                  hint={template.description}
                  checked={form.start === `base:${template.key}`}
                  onChoose={() => update("start", `base:${template.key}`)}
                  data-base-template={template.key}
                />
              ))}
              {firmTemplates.length ? (
                <TemplateOption
                  name={startGroup}
                  title="Una plantilla mía"
                  hint="Una que guardaste en tu cuenta o en tu despacho, con o sin datos."
                  checked={form.start === OWN_TEMPLATE_START}
                  onChoose={() => update("start", OWN_TEMPLATE_START)}
                  data-own-template-choice
                />
              ) : null}
            </div>
            {form.start === OWN_TEMPLATE_START && firmTemplates.length ? (
              <Field className="mt-4">
                <FieldLabel htmlFor="create-valuation-template">Plantilla</FieldLabel>
                <NativeSelect
                  id="create-valuation-template"
                  className="w-full [&_select]:h-11 sm:[&_select]:h-9"
                  value={form.templateId}
                  onChange={(event) => update("templateId", event.target.value)}
                >
                  {firmTemplates.map((template) => (
                    <NativeSelectOption key={template.id} value={template.id}>
                      {template.label}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
                {chosenTemplate?.description ? (
                  <FieldDescription data-template-description>{chosenTemplate.description}</FieldDescription>
                ) : null}
                <FieldDescription>
                  Trae las secciones, bloques y apartados con que la guardaste; los valores, solo si la guardaste con ellos.
                </FieldDescription>
              </Field>
            ) : (
              <p className="mt-3 text-sm text-muted-foreground">
                Trae solo los apartados y campos de un avalúo y su orden, sin información, imágenes, valores ni datos. Agrega, quita o cambia lo que necesites.
              </p>
            )}
          </fieldset>

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" className="h-11 px-4 sm:h-10" onClick={() => router.push("/avaluos")}>
              Cancelar
            </Button>
            <Button type="submit" className="h-11 gap-2 px-5 sm:h-10" disabled={submitting || Boolean(missing) || Boolean(phoneRequired)}>
              {submitting ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Plus aria-hidden="true" />}
              {submitting ? "Generando…" : "Generar nuevo avalúo"}
            </Button>
          </div>
          <p className="-mt-3 text-right text-xs text-muted-foreground" data-consumption-note>
            Al oprimirlo se aplica un avalúo disponible (primero los de prueba vigentes). Concluirlo o cancelarlo no usa otro.
          </p>
        </form>
      </main>
    </div>
  );
}

function TemplateOption({
  checked,
  hint,
  name,
  onChoose,
  title,
  ...data
}: {
  checked: boolean;
  hint: string;
  name: string;
  onChoose: () => void;
  title: string;
} & Record<`data-${string}`, string | boolean>) {
  return (
    <label
      className="flex cursor-pointer items-start gap-3 rounded-xl border border-border bg-background p-3 text-sm transition-colors hover:border-primary/40 has-[:checked]:border-primary has-[:checked]:bg-primary/5 has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50 motion-reduce:transition-none"
      {...data}
    >
      <input type="radio" name={name} className="mt-1 accent-primary" checked={checked} onChange={onChoose} />
      <span className="grid gap-0.5">
        <span className="font-medium text-foreground">{title}</span>
        <span className="text-muted-foreground">{hint}</span>
      </span>
    </label>
  );
}

function TextField({
  label,
  onChange,
  placeholder,
  value,
}: {
  label: string;
  onChange: (value: string) => void;
  placeholder?: string;
  value: string;
}) {
  const id = useId();
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input id={id} required placeholder={placeholder} className="h-11 text-base sm:h-9 sm:text-sm" value={value} onChange={(event) => onChange(event.target.value)} />
    </Field>
  );
}

function SelectField({
  label,
  onChange,
  options,
  other,
  placeholder = "Selecciona una opción",
  required = true,
  value,
}: {
  label: string;
  onChange: (value: string) => void;
  options: { id: number; label: string }[];
  /** «Otro» chosen: the name of the appraiser's own, required, under the list. */
  other?: { value: string; onChange: (value: string) => void; placeholder: string };
  placeholder?: string;
  required?: boolean;
  value: string;
}) {
  const id = useId();
  const otherId = useId();
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <NativeSelect
        id={id}
        className="w-full [&_select]:h-11 sm:[&_select]:h-9"
        required={required}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        <NativeSelectOption value="">{placeholder}</NativeSelectOption>
        {options.map((option) => (
          <NativeSelectOption key={option.id} value={option.id}>
            {option.label}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      {other ? (
        <div className="grid gap-1.5" data-own-kind-field>
          <FieldLabel htmlFor={otherId}>¿Cuál?</FieldLabel>
          <Input
            id={otherId}
            required
            autoComplete="off"
            maxLength={120}
            placeholder={other.placeholder}
            className="h-11 text-base sm:h-9 sm:text-sm"
            value={other.value}
            onChange={(event) => other.onChange(event.target.value)}
          />
          <FieldDescription>Así se imprime en lugar de «{options.find((option) => option.id.toString() === value)?.label ?? "Otro"}».</FieldDescription>
        </div>
      ) : null}
    </Field>
  );
}
