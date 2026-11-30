export function buildPersonalOrganizationName(name: string) {
  return `Espacio personal de ${name}`.trim();
}

export function buildOrganizationSlug(name: string) {
  const base = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);

  return `${base || "organizacion"}-${Date.now().toString(36)}`;
}

/**
 * The firm whose invitation started a sign-up, kept with the sign-up profile
 * (`JPerfilProfesional.invitacion`, the organization's public id) so that it
 * survives a resent link or another device.
 */
export const invitedOrganizationField = (organizationPublicId: string | null | undefined) =>
  organizationPublicId ? { invitacion: organizationPublicId } : {};

export function invitedOrganizationOf(profile: unknown): string | null {
  const value = profile && typeof profile === "object" && "invitacion" in profile ? profile.invitacion : null;
  return typeof value === "string" && value ? value : null;
}

const INVITATION_PATH = /^\/organizacion\/invitaciones\/([A-Za-z0-9_-]{20,200})$/;

/** The page of an invitation, and the token of one when a path is it. */
export const invitationPath = (token: string) => `/organizacion/invitaciones/${encodeURIComponent(token)}`;
export const invitationTokenOfPath = (path: string | null | undefined) => INVITATION_PATH.exec(path ?? "")?.[1] ?? null;
