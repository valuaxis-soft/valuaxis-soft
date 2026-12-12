import Link from "next/link";
import { Gift, Info } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { PHONE_ACCOUNT_LINK } from "@/features/account/phone/phone-link";
import { SUPPORT_HREF } from "@/features/support/support-contact";
import { TRIAL_CREDITS, dateTimeInMexico } from "../credit-rules";
import type { TrialOfferDto, TrialRelease } from "../trial.service";

const linkClass = "font-medium text-foreground underline underline-offset-4";

/** Shown when the number already gave a trial (matrix 1.1: «Si se niega la prueba, el Usuario ve cómo pedir aclaración a soporte»). */
export const TRIAL_DENIED_TEXT =
  "Este número de teléfono ya recibió una prueba gratuita en otra cuenta. Cada número verificado da derecho a una sola prueba, así que esta cuenta no recibe avalúos de prueba.";

/** What verifying the phone did to the free trial, in «Mi cuenta» → «Teléfono». */
export function TrialReleaseNotice({ release }: { release: TrialRelease }) {
  if (release === "unchanged") return null;
  if (release === "granted") {
    return (
      <Alert data-trial-release="granted">
        <Gift />
        <AlertTitle>Se liberaron tus {TRIAL_CREDITS} avalúos de prueba</AlertTitle>
        <AlertDescription>
          <p>
            Ya puedes usarlos con «Generar nuevo avalúo». Su vencimiento está en{" "}
            <Link className={linkClass} href="/organizacion/facturacion">Plan y facturación</Link>.
          </p>
        </AlertDescription>
      </Alert>
    );
  }
  if (release === "lapsed") {
    return (
      <Alert data-trial-release="lapsed">
        <Info />
        <AlertTitle>Tu prueba gratuita ya venció</AlertTitle>
        <AlertDescription>
          <p>Los avalúos de prueba se liberan al verificar el teléfono dentro de los treinta días siguientes al registro.</p>
        </AlertDescription>
      </Alert>
    );
  }
  return <TrialDeniedNotice />;
}

function TrialDeniedNotice() {
  return (
    <Alert data-trial-release="denied">
      <Info />
      <AlertTitle>Esta cuenta no recibe avalúos de prueba</AlertTitle>
      <AlertDescription>
        <p>{TRIAL_DENIED_TEXT}</p>
        <p>
          Si crees que es un error, pide una aclaración en <Link className={linkClass} href={SUPPORT_HREF}>Soporte</Link> e indica el número que
          verificaste.
        </p>
      </AlertDescription>
    </Alert>
  );
}

/**
 * The trial of an account before it is credited (policies v2, 2.1 and 2.2):
 * from the sign-up on, its expiry date and time, and what releases it.
 * Nothing for a credited trial: the balance shows it.
 */
export function TrialOfferNotice({ offer, smsEnabled }: { offer: TrialOfferDto | null; smsEnabled: boolean }) {
  if (!offer || offer.state === "granted") return null;
  const expiry = dateTimeInMexico(offer.expiresAt);
  if (offer.state === "denied") return <TrialDeniedNotice />;
  if (offer.state === "lapsed") {
    return (
      <p className="text-sm text-muted-foreground" data-trial-offer="lapsed">
        Tu prueba gratuita venció el {expiry} sin verificar el teléfono.
      </p>
    );
  }
  return (
    <Alert data-trial-offer="pending">
      <Gift />
      <AlertTitle>Tienes {TRIAL_CREDITS} avalúos de prueba por liberar</AlertTitle>
      <AlertDescription>
        <p>
          Se liberan al verificar tu teléfono celular con un código por SMS y vencen el <span className="font-medium text-foreground tabular-nums">{expiry}</span>
          {" "}(treinta días naturales desde tu registro). Cada número verificado da derecho a una sola prueba.
        </p>
        <p>
          {smsEnabled ? (
            <Link className={linkClass} href={PHONE_ACCOUNT_LINK}>Verificar mi teléfono en «Mi cuenta»</Link>
          ) : (
            <>
              La verificación por SMS todavía no está disponible. Si la necesitas antes, escríbenos en{" "}
              <Link className={linkClass} href={SUPPORT_HREF}>Soporte</Link>.
            </>
          )}
        </p>
      </AlertDescription>
    </Alert>
  );
}
