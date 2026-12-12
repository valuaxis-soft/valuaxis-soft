/**
 * What «Dar de baja mi cuenta» shows before confirming (matrix 1.11, «Efectos
 * que se informan antes de confirmar»; Terms 14.3): the reminder to download
 * the documents, the balance (commercial policies 3.2 and 6.4), the license
 * (17.10), the data (privacy notice 7.3 and 8.3) and the reactivation.
 */
export const ACCOUNT_CLOSURE_EFFECTS = [
  {
    title: "Descarga tus documentos",
    text: "Antes de confirmar, descarga los Reportes y las Memorias de cálculo de tus avalúos concluidos: con la baja dejas de tener acceso a tu cuenta (Términos y condiciones de uso, sección 14.3).",
  },
  {
    title: "Saldo",
    text: "Los Avalúos Disponibles pagados que no hayas usado se conservan como saldo a favor, sin vencimiento, para usarlos si reactivas tu cuenta; ese saldo no se devuelve en dinero (Políticas comerciales, sección 3.2). Si das de baja tu cuenta porque una actualización redujo de forma sustancial las funciones esenciales de la Plataforma, la baja es sin penalización y tu saldo se conserva igual (sección 6.4).",
  },
  {
    title: "Licencia",
    text: "La Licencia de uso del software termina con la baja (sección 17.10): dejas de poder elaborar avalúos y de tener acceso a la consulta. Tus avalúos concluidos se conservan hasta que venza su guarda, que no excede de doce meses desde su conclusión, y vuelves a consultarlos si reactivas tu cuenta antes de ese vencimiento.",
  },
  {
    title: "Datos personales",
    text: "La baja se tramita como solicitud de cancelación u oposición de tus datos, conforme al Aviso de privacidad integral (secciones 7.3 y 8.3): se bloquean durante el plazo de prescripción de las acciones de la relación y después se suprimen, y te avisamos. Se conservan los necesarios para respetar tu saldo a favor y reactivar tu cuenta.",
  },
  {
    title: "Reactivación",
    text: "Puedes reactivar tu cuenta cuando quieras, con el mismo correo o el mismo medio de alta: inicia sesión con tu contraseña o con Google y confirma la reactivación. Recuperas tu saldo y los avalúos que sigan en guarda.",
  },
] as const;

/**
 * Where a person writes to ask for a closure or a reactivation, or to clarify
 * a suspension: the «correo electrónico de atención» of Terms 1.1, which is
 * the reply-to of the system's emails (EMAIL_REPLY_TO).
 */
export function supportEmail(environment: Record<string, string | undefined> = process.env) {
  return environment.EMAIL_REPLY_TO?.trim() || "contacto@valuaxissoft.com";
}
