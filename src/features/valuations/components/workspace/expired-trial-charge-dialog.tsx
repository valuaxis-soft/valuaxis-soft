"use client";

import { useState } from "react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { api } from "@/lib/api-client";
import { PAY_NOW_CODES, formatPrice, type PayNowTerms } from "@/features/billing/pay-now-rules";

/** What the 409 EXPIRED_TRIAL_CHARGE of the conclusion says (policies v2, 2.3). */
export type ExpiredTrialCharge = PayNowTerms & {
  message: string;
  /** The charge is on and nothing paid is left: the user pays one first. */
  requiresPayment: boolean;
};

/** Reads the refusal of the conclusion; null when it is another one. */
export function expiredTrialChargeOf(body: Record<string, unknown> | null, message: string): ExpiredTrialCharge | null {
  if (!body || body.code !== PAY_NOW_CODES.expiredTrial) return null;
  return {
    message,
    price: typeof body.price === "number" ? body.price : null,
    canPay: body.canPay === true,
    requiresPayment: body.requiresPayment === true,
  };
}

/**
 * A trial valuation concluded after the trial expired: the price, and the
 * confirmation that applies a paid Avalúo Disponible, or the payment first.
 * Nothing is charged before «Confirmar y concluir».
 */
export function ExpiredTrialChargeDialog({
  charge,
  valuationId,
  pending,
  onConfirm,
  onClose,
}: {
  charge: ExpiredTrialCharge | null;
  valuationId: string | null;
  pending: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const [paying, setPaying] = useState(false);
  const price = charge?.price !== null && charge?.price !== undefined ? formatPrice(charge.price) : null;

  const pay = async () => {
    if (!valuationId) return;
    setPaying(true);
    try {
      const { url } = await api.billing.buyCredits(1, `/workspace?id=${valuationId}`);
      window.location.assign(url);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo iniciar el pago. Intenta de nuevo.");
      setPaying(false);
    }
  };

  return (
    <AlertDialog open={charge !== null} onOpenChange={(open) => (!open ? onClose() : undefined)}>
      <AlertDialogContent data-expired-trial-charge>
        <AlertDialogHeader>
          <AlertDialogTitle>Concluir un avalúo de prueba vencida</AlertDialogTitle>
          <AlertDialogDescription>{charge?.message}</AlertDialogDescription>
          {price ? (
            <p className="text-sm">
              Precio: <span className="font-semibold tabular-nums">{price}</span> con IVA incluido.{" "}
              {charge?.requiresPayment
                ? "Se paga con tarjeta en la página segura de Stripe; al volver, concluye el avalúo."
                : "Se descuenta un avalúo pagado de tu saldo. Este expediente no se vuelve a cobrar."}
            </p>
          ) : null}
          {charge?.requiresPayment && !charge.canPay ? (
            <p className="text-sm text-muted-foreground">Pide a quien administra los pagos de tu despacho que compre avalúos en «Plan y facturación».</p>
          ) : null}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending || paying}>Cancelar</AlertDialogCancel>
          {charge?.requiresPayment ? (
            charge.canPay ? (
              <AlertDialogAction type="button" onClick={() => void pay()} disabled={paying}>
                {paying ? "Abriendo el pago..." : price ? `Pagar ${price}` : "Pagar"}
              </AlertDialogAction>
            ) : null
          ) : (
            <AlertDialogAction type="button" onClick={onConfirm} disabled={pending} data-confirm-expired-trial-charge>
              {pending ? "Concluyendo..." : "Confirmar y concluir"}
            </AlertDialogAction>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
