/**
 * The emails about an account and the retention of its valuations (docs/CUENTAS.md).
 * The wording follows the lawyer's documents of 9 Dec 2026 (Terms 14.1–14.5,
 * commercial policies 3.2 and 6.5, license 17.10, privacy notice 7.3 and
 * 8.3). Each sent email is kept, with ACCOUNT_NOTICE_VERSION, in
 * devpware_avisos_correo: change the version whenever a text changes.
 */
import { SUSPENSION_CAUSES, isIdentityCheck, type SuspensionCause } from "@/features/account/standing/account-standing-rules";
import { emailDocument } from "./email-layout";
import { textToHtml } from "./escape-html";

export const ACCOUNT_NOTICE_VERSION = "2026-12-12";

export const ACCOUNT_NOTICE_KINDS = [
  "BAJA",
  "INACTIVIDAD",
  "INHABILITACION",
  "SUSPENSION_AVISO",
  "SUSPENSION",
  "REACTIVACION",
  "TERMINACION",
  "GUARDA_POR_VENCER",
] as const;

type Common = {
  recipientName: string;
  email: string;
  /** Where the person writes to ask for a reactivation or to clarify (EMAIL_REPLY_TO). */
  supportEmail: string;
  appUrl: string;
};

export type AccountNoticeInput =
  | (Common & { kind: "BAJA"; requestedAt: Date })
  | (Common & { kind: "INACTIVIDAD"; disableFrom: Date })
  | (Common & { kind: "INHABILITACION"; noticedAt: Date; disabledAt: Date })
  | (Common & { kind: "SUSPENSION_AVISO"; cause: SuspensionCause; detail: string | null; deadline: Date })
  | (Common & {
      kind: "SUSPENSION";
      cause: SuspensionCause;
      detail: string | null;
      startedAt: Date;
      urgent: boolean;
      noticedAt: Date | null;
      deadline: Date | null;
    })
  | (Common & { kind: "REACTIVACION"; reactivatedAt: Date })
  | (Common & { kind: "TERMINACION"; cause: SuspensionCause; detail: string | null; noticedAt: Date; downloadUntil: Date })
  | (Common & { kind: "GUARDA_POR_VENCER"; folio: string; concludedAt: Date; expiresAt: Date; valuationUrl: string });

export type AccountNoticeContent = { subject: string; text: string; html: string };

const day = (date: Date) =>
  new Intl.DateTimeFormat("es-MX", { dateStyle: "long", timeZone: "America/Mexico_City" }).format(date);
const dayAndTime = (date: Date) =>
  new Intl.DateTimeFormat("es-MX", { dateStyle: "long", timeStyle: "short", timeZone: "America/Mexico_City" }).format(date);

const BALANCE_KEPT =
  "Tu saldo se conserva intacto: ningún estado de la cuenta extingue los Avalúos Disponibles pagados que no hayas usado (Políticas comerciales, sección 3.2).";
const SUSPENDED_EFFECTS =
  "Mientras dure la suspensión no puedes entrar a tu cuenta ni elaborar avalúos. Puedes pedirnos por correo el Reporte y la Memoria de cálculo de tus avalúos concluidos que sigan en guarda, y te los entregamos dentro de los cinco días hábiles siguientes. La suspensión no suprime ningún dato.";
const IDENTITY_BLOCK =
  "Mientras verificamos la identidad del titular, la cuenta queda bloqueada, sin ningún acceso; verificada la identidad, restablecemos de inmediato el acceso. El bloqueo no suprime ningún dato.";

function causeText(cause: SuspensionCause, detail: string | null) {
  const label = SUSPENSION_CAUSES[cause];
  return detail?.trim() ? `${label}. ${detail.trim()}` : `${label}.`;
}

function paragraphs(input: AccountNoticeInput): { subject: string; body: string[] } {
  const hello = `Hola ${input.recipientName},`;
  switch (input.kind) {
    case "BAJA":
      return {
        subject: "Registramos tu solicitud de baja · Valuaxis Soft",
        body: [
          hello,
          `Registramos tu solicitud de baja de la cuenta ${input.email} el ${dayAndTime(input.requestedAt)}. Desde ese momento dejas de tener acceso a tu cuenta.`,
          "Saldo: conservas como saldo a favor, sin vencimiento, los Avalúos Disponibles pagados que no hayas usado, para usarlos si reactivas tu cuenta. Ese saldo no se devuelve en dinero (Términos y condiciones de uso, sección 14.3; Políticas comerciales, sección 3.2).",
          "Licencia: la Licencia de uso del software termina con la baja (Licencia, sección 17.10). Dejas de poder elaborar avalúos y de tener acceso a la consulta, pero tus avalúos concluidos se conservan hasta que venza su guarda, que no excede de doce meses desde su conclusión, y vuelves a consultarlos si reactivas tu cuenta antes de ese vencimiento (Términos y condiciones de uso, secciones 14.3 y 14.5).",
          "Datos: la baja se tramita como solicitud de cancelación u oposición respecto de tus datos personales, con los plazos de la sección 7.3 del Aviso de privacidad integral. Cuando la cancelación proceda, los datos se bloquearán durante el plazo de prescripción de las acciones derivadas de la relación jurídica y, transcurrido este, se suprimirán, y te avisaremos (sección 8.3). Se conservan los datos necesarios para respetar tu saldo a favor y para reactivar tu cuenta.",
          `Puedes reactivar tu cuenta cuando quieras, con el mismo correo o el mismo medio de alta: entra en ${input.appUrl}/iniciar-sesion con tu contraseña o con Google y confirma la reactivación.`,
        ],
      };
    case "INACTIVIDAD":
      return {
        subject: `Descarga tus reportes: tu cuenta quedará inactiva el ${day(input.disableFrom)} · Valuaxis Soft`,
        body: [
          hello,
          `No has generado ningún avalúo en Valuaxis Soft en los últimos meses. Si no generas uno antes del ${day(input.disableFrom)}, cuando se cumplen tres meses, tu cuenta quedará inactiva (Términos y condiciones de uso, sección 14.1).`,
          "Mientras esté inactiva no podrás entrar a tu cuenta. Descarga desde ahora los Reportes y las Memorias de cálculo de tus avalúos concluidos, o genera un avalúo para que siga activa.",
          `Tu saldo de Avalúos Disponibles pagados se conserva intacto. Puedes pedir la reactivación en cualquier momento por correo a ${input.supportEmail}; la reactivamos en un plazo máximo de doce horas naturales y recuperas la consulta de tus avalúos que sigan en guarda.`,
          `Tus avalúos: ${input.appUrl}/avaluos`,
        ],
      };
    case "INHABILITACION":
      return {
        subject: "Tu cuenta quedó inactiva · Valuaxis Soft",
        body: [
          hello,
          `Como te avisamos el ${day(input.noticedAt)}, tu cuenta ${input.email} quedó inactiva desde el ${dayAndTime(input.disabledAt)} porque no generaste avalúos durante tres meses (Términos y condiciones de uso, sección 14.1).`,
          "Mientras esté inactiva no puedes entrar a tu cuenta. No se suprime ningún dato: tus avalúos concluidos se conservan hasta que venza su guarda.",
          BALANCE_KEPT,
          `Para reactivarla, escríbenos a ${input.supportEmail}. La reactivamos en un plazo máximo de doce horas naturales y recuperas la consulta de tus avalúos que sigan en guarda.`,
        ],
      };
    case "SUSPENSION_AVISO":
      return {
        subject: "Aviso previo de suspensión de tu cuenta · Valuaxis Soft",
        body: [
          hello,
          `Te avisamos que Valuaxis Soft puede suspender tu cuenta ${input.email} por esta causa: ${causeText(input.cause, input.detail)}`,
          `Tienes cinco días hábiles, hasta el ${dayAndTime(input.deadline)}, para aclarar la causa respondiendo a este correo o escribiendo a ${input.supportEmail}. Si aclaras la causa, la cuenta no se suspende (Términos y condiciones de uso, sección 14.2).`,
          `Si se suspende: ${SUSPENDED_EFFECTS}`,
          BALANCE_KEPT,
        ],
      };
    case "SUSPENSION": {
      const identity = isIdentityCheck(input.cause);
      return {
        subject: identity ? "Bloqueamos el acceso a tu cuenta mientras verificamos tu identidad · Valuaxis Soft" : "Tu cuenta está suspendida · Valuaxis Soft",
        body: [
          hello,
          identity
            ? `Desde el ${dayAndTime(input.startedAt)} el acceso a tu cuenta ${input.email} está bloqueado por esta causa: ${causeText(input.cause, input.detail)}`
            : `Desde el ${dayAndTime(input.startedAt)} tu cuenta ${input.email} está suspendida por esta causa: ${causeText(input.cause, input.detail)}`,
          identity
            ? `Para verificar tu identidad, escríbenos a ${input.supportEmail} (Términos y condiciones de uso, sección 14.1).`
            : input.urgent && input.deadline
              ? `Por tratarse de un caso urgente, el aviso se da al suspender: tienes cinco días hábiles, hasta el ${dayAndTime(input.deadline)}, para aclarar la causa escribiendo a ${input.supportEmail}. Si la aclaras, levantamos la suspensión (Términos y condiciones de uso, sección 14.2).`
              : `Te lo avisamos${input.noticedAt ? ` el ${day(input.noticedAt)}` : ""}${input.deadline ? ` y el plazo para aclarar venció el ${dayAndTime(input.deadline)}` : ""}. Si aclaras la causa escribiendo a ${input.supportEmail}, levantamos la suspensión (Términos y condiciones de uso, sección 14.2).`,
          identity ? IDENTITY_BLOCK : SUSPENDED_EFFECTS,
          BALANCE_KEPT,
        ],
      };
    }
    case "REACTIVACION":
      return {
        subject: "Tu cuenta está activa de nuevo · Valuaxis Soft",
        body: [
          hello,
          `Reactivamos tu cuenta ${input.email} el ${dayAndTime(input.reactivatedAt)}. Ya puedes entrar, elaborar y concluir avalúos, y consultar los avalúos que sigan en guarda.`,
          "Tu saldo de Avalúos Disponibles se conservó intacto.",
          `Entra aquí: ${input.appUrl}/iniciar-sesion`,
        ],
      };
    case "TERMINACION":
      return {
        subject: "Terminamos los Términos y condiciones de uso respecto de tu cuenta · Valuaxis Soft",
        body: [
          hello,
          `Después de la suspensión de tu cuenta ${input.email}, Valuaxis Soft termina desde el ${dayAndTime(input.noticedAt)} los Términos y condiciones de uso respecto de ti por incumplimiento grave, por esta causa: ${causeText(input.cause, input.detail)} (Términos y condiciones de uso, sección 14.4).`,
          `Tienes diez días naturales, hasta el ${dayAndTime(input.downloadUntil)}, para descargar el Reporte y la Memoria de cálculo de tus avalúos concluidos. Durante ese plazo puedes entrar a tu cuenta solo para consultarlos y descargarlos; no puedes elaborar ni concluir avalúos. La cuenta no se recupera.`,
          `Te devolveremos la cantidad pagada por los Avalúos Disponibles pagados que no hayas usado, con la misma forma de pago con la que los compraste o con otra que aceptes, descontando los cargos que hayas cancelado o desconocido (Términos y condiciones de uso, sección 14.4; Políticas comerciales, sección 6.5). Si prefieres otra forma de pago, escríbenos a ${input.supportEmail}.`,
          `Entra aquí para descargar: ${input.appUrl}/iniciar-sesion`,
        ],
      };
    case "GUARDA_POR_VENCER":
      return {
        subject: `Descarga o respalda el avalúo ${input.folio}: su guarda vence el ${day(input.expiresAt)} · Valuaxis Soft`,
        body: [
          hello,
          `El avalúo ${input.folio}, concluido el ${day(input.concludedAt)}, se conserva en Valuaxis Soft durante su vigencia, que no excede de doce meses desde su conclusión. Su guarda vence el ${day(input.expiresAt)}.`,
          "Descarga o respalda antes de esa fecha su Reporte, su Memoria de cálculo con las fichas de los Comparables y las imágenes y demás evidencia que quieras conservar. Vencido el plazo, el avalúo se suprime de la Plataforma, con sus imágenes, capturas, archivos y los datos de Terceros del avalúo y de Anunciantes que contiene; en tu cuenta solo conservamos un historial con su folio, su fecha de conclusión y su tipo de bien (Términos y condiciones de uso, sección 14.5; Aviso de privacidad integral, sección 8.3).",
          "La evidencia del encargo que debas conservar por tus obligaciones profesionales corre a tu cargo: Valuaxis Soft no es depositario de esa evidencia.",
          `Ábrelo aquí: ${input.valuationUrl}`,
          `Si tu cuenta está inactiva o dada de baja, reactívala antes de esa fecha para descargarlo; si tienes dudas, escríbenos a ${input.supportEmail}.`,
        ],
      };
  }
}

export function buildAccountNotice(input: AccountNoticeInput): AccountNoticeContent {
  const { subject, body } = paragraphs(input);
  const text = body.join("\n\n");
  return {
    subject,
    text,
    html: emailDocument(subject, [textToHtml(text)]),
  };
}
