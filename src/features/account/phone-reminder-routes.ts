/**
 * Where the «Verifica tu teléfono» card stays away (QA of 6 dic 2026, N3:
 * fixed at the bottom right, it covered the editor's controls, such as the
 * «Anexos» selector of the page numbers). In the editor the conclude dialog
 * already says the phone is needed, with «Verificar mi teléfono»; a
 * template's editor does not conclude. «Mi cuenta» is where it is verified.
 * Every other private page keeps the card.
 */
export function phoneReminderHiddenOn(pathname: string | null) {
  if (!pathname) return false;
  return pathname === "/cuenta"
    || pathname === "/workspace" || pathname.startsWith("/workspace/")
    || /^\/organizacion\/plantillas\/[^/]+\/editar\/?$/.test(pathname);
}
