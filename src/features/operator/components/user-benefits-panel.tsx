"use client";

import { Gift, Percent } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { MAX_GIFT_CREDITS, isValidDiscountPercent } from "@/features/billing/operator-benefit-rules";
import type { OperatorUserBenefits } from "@/features/billing/operator-benefits.service";
import { api } from "@/lib/api-client";

const dateFormatter = new Intl.DateTimeFormat("es-MX", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Mexico_City" });
const when = (iso: string) => dateFormatter.format(new Date(iso));
const plural = (count: number) => (count === 1 ? "avalúo" : "avalúos");
const DEFAULT_GIFT_DESCRIPTION = "Regalo de Valuaxis Soft";

/**
 * The operator's gifts and discount for one user (docs/COBRO.md): gift
 * Avalúos Disponibles to the user's own space, and give or remove a discount
 * on every avalúo the user buys there. Neither applies in a firm where the
 * user is only a member (Álvaro, 7 Dec 2026). The histories below keep every
 * gift and every discount with who gave it.
 */
export function UserBenefitsPanel({ benefits }: { benefits: OperatorUserBenefits }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const ownSpaces = benefits.spaces.filter((space) => space.own);
  const [gift, setGift] = useState({ organizationId: ownSpaces[0]?.publicId ?? "", credits: "3", description: DEFAULT_GIFT_DESCRIPTION });
  const [discount, setDiscount] = useState({ percent: benefits.discount ? String(benefits.discount.percent) : "", reason: benefits.discount?.reason ?? "" });

  const giftCredits = Number(gift.credits);
  const giftValid = Number.isInteger(giftCredits) && giftCredits >= 1 && giftCredits <= MAX_GIFT_CREDITS && Boolean(gift.organizationId) && Boolean(gift.description.trim());
  const percent = Number(discount.percent.replace(",", "."));
  const discountValid = discount.percent.trim() !== "" && isValidDiscountPercent(percent);

  const act = async (key: string, input: Record<string, unknown>, done: string) => {
    setBusy(key);
    try {
      await api.operatorBenefits.act(benefits.user.publicId, input);
      toast.success(done);
      router.refresh();
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo completar la acción.");
      return false;
    } finally {
      setBusy(null);
    }
  };

  const submitGift = async (event: FormEvent) => {
    event.preventDefault();
    if (!giftValid) return;
    const space = ownSpaces.find((item) => item.publicId === gift.organizationId);
    const sent = await act(
      "gift",
      { action: "regalo", organizationId: gift.organizationId, credits: giftCredits, description: gift.description.trim() },
      `Regalaste ${giftCredits} ${plural(giftCredits)} a ${benefits.user.name || benefits.user.email} en «${space?.name ?? "su espacio"}».`,
    );
    if (sent) setGift({ ...gift, credits: "3", description: DEFAULT_GIFT_DESCRIPTION });
  };

  const submitDiscount = async (event: FormEvent) => {
    event.preventDefault();
    if (!discountValid) return;
    await act(
      "discount",
      { action: "descuento", percent, ...(discount.reason.trim() ? { reason: discount.reason.trim() } : {}) },
      `Descuento de ${percent} % aplicado: lo pagará en cada avalúo que compre hasta que lo quites.`,
    );
  };

  const removeDiscount = async () => {
    if (await act("remove", { action: "quitar-descuento" }, "Descuento quitado: desde su próxima compra paga el precio publicado.")) {
      setDiscount({ percent: "", reason: "" });
    }
  };

  return (
    <div className="grid gap-6">
      <section aria-label="Espacios de trabajo" className="grid gap-3 rounded-2xl border border-border bg-card p-4">
        <h2 className="font-medium">Espacios y saldo</h2>
        {benefits.spaces.length ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Espacio</TableHead>
                <TableHead>Rol</TableHead>
                <TableHead className="text-right">Avalúos disponibles</TableHead>
                <TableHead className="text-right">De prueba</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {benefits.spaces.map((space) => (
                <TableRow key={space.publicId}>
                  <TableCell>
                    {space.name}
                    <span className="text-muted-foreground">{space.kind === "PERSONAL" ? " (personal)" : " (despacho)"}</span>
                    {space.own ? (
                      <Badge variant="secondary" className="ml-2">
                        Propio
                      </Badge>
                    ) : null}
                  </TableCell>
                  <TableCell>{space.role}</TableCell>
                  <TableCell className="text-right tabular-nums" data-space-balance={space.publicId}>
                    {space.balance}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{space.trialAvailable}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <p className="text-sm text-muted-foreground">No trabaja en ningún espacio activo: no se le pueden regalar avalúos.</p>
        )}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <form onSubmit={submitGift} className="grid content-start gap-3 rounded-2xl border border-border bg-card p-4" data-gift-form="">
          <h2 className="flex items-center gap-2 font-medium">
            <Gift className="size-4 text-primary" aria-hidden="true" />
            Regalar avalúos
          </h2>
          <p className="text-sm text-muted-foreground">
            Se suman al saldo de su espacio propio (su cuenta personal, o el despacho en que la convirtió) como un movimiento «Regalo» con la
            descripción que escribas; la ve en «Plan y facturación». No vencen. Los despachos donde solo es miembro no reciben regalos.
          </p>
          {ownSpaces.length ? null : (
            <p className="rounded-lg bg-muted px-3 py-2 text-sm" data-no-own-space="">
              No tiene espacio propio activo (solo trabaja en despachos de otras personas), así que no se le pueden regalar avalúos.
            </p>
          )}
          <label className="grid gap-1.5 text-sm font-medium">
            Espacio que los recibe
            <NativeSelect
              value={gift.organizationId}
              onChange={(event) => setGift({ ...gift, organizationId: event.target.value })}
              className="w-full"
              disabled={!ownSpaces.length}
            >
              {ownSpaces.map((space) => (
                <NativeSelectOption key={space.publicId} value={space.publicId}>
                  {space.name} {space.kind === "PERSONAL" ? "(personal)" : "(despacho)"}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </label>
          <label className="grid gap-1.5 text-sm font-medium">
            Cuántos avalúos
            <Input
              inputMode="numeric"
              autoComplete="off"
              className="w-28 tabular-nums"
              value={gift.credits}
              onChange={(event) => setGift({ ...gift, credits: event.target.value.replace(/[^0-9]/g, "").slice(0, 3) })}
              aria-invalid={!giftValid && gift.credits !== ""}
            />
            <span className="text-xs font-normal text-muted-foreground">De 1 a {MAX_GIFT_CREDITS}.</span>
          </label>
          <label className="grid gap-1.5 text-sm font-medium">
            Descripción que verá el usuario
            <Input autoComplete="off" maxLength={300} value={gift.description} onChange={(event) => setGift({ ...gift, description: event.target.value })} />
          </label>
          <Button type="submit" disabled={busy !== null || !giftValid || !ownSpaces.length} className="justify-self-start">
            Regalar {giftValid ? `${giftCredits} ${plural(giftCredits)}` : "avalúos"}
          </Button>
        </form>

        <form onSubmit={submitDiscount} className="grid content-start gap-3 rounded-2xl border border-border bg-card p-4" data-discount-form="">
          <h2 className="flex items-center gap-2 font-medium">
            <Percent className="size-4 text-primary" aria-hidden="true" />
            Descuento en cada avalúo
          </h2>
          <p className="text-sm text-muted-foreground">
            Se aplica al precio por avalúo cada vez que esta persona compra para su espacio propio (con tarjeta, y por transferencia si se registra a
            su nombre), hasta que lo quites. Si compra para un despacho donde solo es miembro, paga el precio publicado. El precio publicado y la
            configuración de Stripe no cambian.
          </p>
          {benefits.discount ? (
            <p className="rounded-lg bg-primary/5 px-3 py-2 text-sm" data-active-discount={benefits.discount.percent}>
              <span className="font-medium">Descuento vigente: {benefits.discount.percent} %</span>
              <span className="text-muted-foreground">
                {" "}
                desde el {when(benefits.discount.since)}, lo dio {benefits.discount.grantedBy}
                {benefits.discount.reason ? `. Motivo: ${benefits.discount.reason}` : ""}.
              </span>
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">Sin descuento: paga el precio publicado.</p>
          )}
          <label className="grid gap-1.5 text-sm font-medium">
            Porcentaje de descuento
            <span className="flex items-center gap-2">
              <Input
                inputMode="decimal"
                autoComplete="off"
                className="w-28 tabular-nums"
                value={discount.percent}
                placeholder="30"
                onChange={(event) => setDiscount({ ...discount, percent: event.target.value.replace(/[^0-9.,]/g, "").slice(0, 5) })}
                aria-invalid={discount.percent !== "" && !discountValid}
              />
              %
            </span>
            <span className={`text-xs font-normal ${discount.percent !== "" && !discountValid ? "text-destructive" : "text-muted-foreground"}`}>
              De 0.5 % a 99.5 %, en medios por ciento.
            </span>
          </label>
          <label className="grid gap-1.5 text-sm font-medium">
            Motivo (solo lo ves tú)
            <Input autoComplete="off" maxLength={500} value={discount.reason} onChange={(event) => setDiscount({ ...discount, reason: event.target.value })} />
          </label>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={busy !== null || !discountValid}>
              {benefits.discount ? "Cambiar descuento" : "Aplicar descuento"}
            </Button>
            {benefits.discount ? (
              <Button type="button" variant="outline" disabled={busy !== null} onClick={removeDiscount}>
                Quitar descuento
              </Button>
            ) : null}
          </div>
        </form>
      </div>

      <section aria-label="Bitácora de regalos y descuentos" className="grid gap-3 rounded-2xl border border-border bg-card p-4">
        <h2 className="font-medium">Bitácora de regalos y descuentos</h2>
        {benefits.gifts.length === 0 && benefits.discounts.length === 0 ? (
          <p className="text-sm text-muted-foreground">Todavía no le has regalado avalúos ni dado descuentos.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Fecha</TableHead>
                <TableHead>Qué</TableHead>
                <TableHead>Detalle</TableHead>
                <TableHead>Operador</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {[
                ...benefits.gifts.map((item) => ({
                  at: item.at,
                  key: `g-${item.at}-${item.space}`,
                  what: <Badge variant="secondary">Regalo de {item.credits} {plural(item.credits)}</Badge>,
                  detail: `${item.description ?? ""} · ${item.space}`,
                  operator: item.operator ?? "—",
                })),
                ...benefits.discounts.map((item) => ({
                  at: item.since,
                  key: `d-${item.since}`,
                  what: <Badge variant={item.until ? "outline" : "default"}>Descuento de {item.percent} %</Badge>,
                  detail: [item.reason, item.until ? `Quitado el ${when(item.until)}${item.removedBy ? ` por ${item.removedBy}` : ""}` : "Vigente"]
                    .filter(Boolean)
                    .join(" · "),
                  operator: item.grantedBy,
                })),
              ]
                .sort((a, b) => b.at.localeCompare(a.at))
                .map((row) => (
                  <TableRow key={row.key}>
                    <TableCell className="whitespace-nowrap tabular-nums">{when(row.at)}</TableCell>
                    <TableCell>{row.what}</TableCell>
                    <TableCell className="whitespace-normal">{row.detail}</TableCell>
                    <TableCell className="whitespace-nowrap">{row.operator}</TableCell>
                  </TableRow>
                ))}
            </TableBody>
          </Table>
        )}
      </section>
    </div>
  );
}
