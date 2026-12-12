import { AUTH_SESSION_COOKIE } from "@/features/auth/constants/auth.constants";
import { COOKIE_CONSENT_COOKIE } from "./cookie-consent";

/**
 * Facts «Mi cuenta» → «Privacidad» shows besides the boxes (matrix 1.10):
 * the cookies the platform sets and the ARCO contact. Pure.
 */

/**
 * Every cookie the platform itself sets: technical, first-party (the integral
 * notice, 9.1, first type). The campaign ones are CAMPAIGN_COOKIE_INVENTORY.
 * A new one is added here and in docs/SECURITY.md, and the notice is checked
 * before it ships.
 */
export const COOKIE_INVENTORY = [
  {
    name: AUTH_SESSION_COOKIE,
    purpose: "Mantener tu sesión iniciada.",
    duration: "8 horas desde tu última actividad, hasta 7 días desde que iniciaste sesión.",
  },
  {
    name: "valuaxis_oauth",
    purpose: "Ligar el inicio de sesión con Google a este navegador.",
    duration: "10 minutos, solo mientras entras con Google.",
  },
  {
    name: "valuaxis_registro",
    purpose: "Identificar la sesión de registro en la constancia de tu aceptación.",
    duration: "1 hora, solo al crear la cuenta.",
  },
  {
    name: COOKIE_CONSENT_COOKIE,
    purpose: "Recordar si aceptaste o rechazaste las cookies y píxeles de medición de campañas.",
    duration: "180 días, o hasta que cambies tu elección en «Preferencias de cookies».",
  },
] as const;

/**
 * The cookies of the campaign measurement (the integral notice, 9.1, second
 * type): Meta's pixel and Google's tags write them in this site only after
 * «Aceptar» in the cookie banner, and «Rechazar» erases them
 * (src/features/legal/campaign-tags.ts). Durations are the providers' defaults.
 */
export const CAMPAIGN_COOKIE_INVENTORY = [
  {
    name: "_fbp, _fbc",
    purpose: "Píxel de Meta: medir el resultado de las campañas publicitarias de Valuaxis Soft en Meta. Solo si los aceptas.",
    duration: "90 días.",
  },
  {
    name: "_ga, _ga_<identificador>",
    purpose: "Etiquetas de Google: medir las visitas a las páginas y el resultado de las campañas. Solo si los aceptas.",
    duration: "2 años.",
  },
  {
    name: "_gcl_au",
    purpose: "Etiquetas de Google Ads: medir el resultado de las campañas publicitarias de Valuaxis Soft en Google. Solo si los aceptas.",
    duration: "90 días.",
  },
] as const;

/**
 * What the platform keeps in the browser besides its cookies: first-party and
 * technical, never sent anywhere. A new one is added here, and the integral
 * notice (9.1) is checked before it ships.
 */
export const BROWSER_STORAGE_INVENTORY = [
  {
    name: "valuaxis:borrador",
    purpose: "Ofrecerte los cambios del avalúo que no se alcanzaron a guardar si recargas la página.",
    duration: "Mientras la pestaña está abierta; se borra al guardar, descartar o cerrar sesión.",
  },
  {
    name: "valuaxis:ultima-pagina, valuaxis:lugar-editor, valuaxis:entregables-al-concluir, valuo:organization-scope-changed, pestaña abierta de cada mercado",
    purpose: "Regresarte a la página y al lugar donde estabas, y terminar lo que pediste en la página anterior.",
    duration: "Mientras la pestaña está abierta.",
  },
  {
    name: "valuaxis:candado",
    purpose: "Reconocer tu propia pestaña al recargar, porque un avalúo se edita en un solo lugar a la vez. Sin datos del avalúo.",
    duration: "Mientras la pestaña está abierta.",
  },
  {
    name: "valuo_register_form_data, valuaxis_correo_por_verificar",
    purpose: "Conservar lo que escribes al crear tu cuenta y al verificar tu correo.",
    duration: "Mientras la pestaña está abierta.",
  },
  {
    name: "valuoWorkspaceMode, valuoSplitLayout, valuoExternalPreview, valuaxis:justificacion, columnas de Comparables, valuaxis:phone-reminder-dismissed-until",
    purpose: "Recordar cómo acomodas el editor y las tablas, y cuándo volver a mostrar un aviso. Sin datos de avalúos.",
    duration: "Hasta que borres los datos del sitio en tu navegador.",
  },
] as const;

/**
 * The email for privacy and ARCO rights, as the integral notice in force
 * writes it (section 1): «derechos ARCO, <correo>» in version 1, «derechos ARCO:
 * <correo>» in version 2. Null while the notice still has the blank.
 */
export function arcoEmailFrom(integralNotice: string | null | undefined): string | null {
  const match = /derechos ARCO[,:] ([^\s,;]+@[^\s,;]+?)[,.;]?\s/.exec(integralNotice ?? "");
  return match ? match[1] : null;
}
