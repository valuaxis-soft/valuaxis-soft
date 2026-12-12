import { prisma } from "@/infrastructure/database/prisma-client";
import { appendConsentLog } from "@/features/legal/consent-log.repository";
import { documentRefs, registrationFormRecord, type ConsentRequestContext } from "@/features/legal/consent.service";
import type { LegalVersion } from "@/features/legal/legal-document.repository";
import { openTrial } from "@/features/billing/trial.service";
import { hashPassword } from "./password.service";
import { createEmailVerificationToken } from "./email-verification.service";
import { buildOrganizationSlug, buildPersonalOrganizationName, invitedOrganizationField } from "../rules/registration.rules";
import type { RegisterInput } from "../validations/register.schema";

/**
 * Creates the account with its personal space and, in the same transaction,
 * the log entry of its acceptance (event ALTA, matrix 3.2): no account exists
 * without the evidence of what it accepted.
 */
export async function registerLocalUser(
  input: RegisterInput,
  legal: { versions: readonly LegalVersion[]; context: ConsentRequestContext },
  /** The firm whose invitation started the sign-up: the account joins it on confirming its email. */
  invitation: { organizationPublicId: string; organizationName: string } | null = null,
) {
  const existing = await prisma.usuario.findFirst({
    // Deleted accounts included: the email stays unique, so it cannot be registered again.
    where: { SCorreo: input.email },
    include: {
      identidades: {
        where: { BActiva: true },
        include: { proveedorIdentidad: true },
      },
    },
  });

  if (existing) {
    const usesGoogle = existing.identidades.some((identity) => identity.proveedorIdentidad.SClave === "GOOGLE");
    return {
      ok: false as const,
      reason: usesGoogle && !existing.SContrasenaHash ? ("ACCOUNT_USES_GOOGLE" as const) : ("EMAIL_ALREADY_REGISTERED" as const),
    };
  }

  const passwordHash = await hashPassword(input.password);

  const user = await prisma.$transaction(async (tx) => {
    const [userState, orgState, localProvider, adminRole] = await Promise.all([
      tx.estadoUsuario.findUnique({ where: { SClave: "ACTIVO" } }),
      tx.estadoOrganizacion.findUnique({ where: { SClave: "ACTIVA" } }),
      tx.proveedorIdentidad.findUnique({ where: { SClave: "LOCAL" } }),
      tx.rol.findUnique({ where: { SClave: "ADMINISTRADOR" } }),
    ]);

    if (!userState || !orgState || !localProvider || !adminRole) {
      throw new Error("AUTH_CATALOGS_MISSING");
    }

    const createdUser = await tx.usuario.create({
      data: {
        IdEstadoUsuario: userState.IdEstadoUsuario,
        SNombre: input.name,
        SApellidoPaterno: input.paternalLastName,
        SApellidoMaterno: input.maternalLastName ?? null,
        SCorreo: input.email,
        SContrasenaHash: passwordHash,
        STelefono: input.phone,
        JPerfilProfesional: {
          cedula: input.cedula ?? null,
          especialidad: input.specialty,
          rfc: input.rfc,
          municipio: input.municipality,
          estado: input.state,
          ...invitedOrganizationField(invitation?.organizationPublicId),
        },
      },
    });

    await appendConsentLog(tx, {
      userId: createdUser.IdUsuario,
      email: input.email,
      event: "ALTA",
      method: "LOCAL",
      documents: documentRefs(legal.versions),
      boxes: { privacidad: true, terminos: true, mayorDeEdad: true, ...input.consents.optional },
      form: registrationFormRecord(input),
      ...legal.context,
    });

    await tx.identidadUsuario.create({
      data: {
        IdUsuario: createdUser.IdUsuario,
        IdProveedorIdentidad: localProvider.IdProveedorIdentidad,
        SIdentificadorProveedor: input.email,
        SCorreoProveedor: input.email,
        SNombreProveedor: `${input.name} ${input.paternalLastName}`.trim(),
        BPrincipal: true,
        BCorreoVerificadoProveedor: false,
      },
    });

    const organizationName = input.organizationName || buildPersonalOrganizationName(input.name);
    const organization = await tx.organizacion.create({
      data: {
        IdEstadoOrganizacion: orgState.IdEstadoOrganizacion,
        IdUsuarioPropietario: createdUser.IdUsuario,
        SNombre: organizationName,
        SSlug: buildOrganizationSlug(organizationName),
        SCorreo: input.email,
        STipoAmbito: "PERSONAL",
      },
    });

    await tx.miembroOrganizacion.create({
      data: {
        IdOrganizacion: organization.IdOrganizacion,
        IdUsuario: createdUser.IdUsuario,
        IdRol: adminRole.IdRol,
      },
    });
    // The free trial opens with the account and is credited once the phone is verified by SMS (docs/COBRO.md).
    await openTrial(tx, { userId: createdUser.IdUsuario, organizationId: organization.IdOrganizacion, registeredAt: createdUser.DFechaCreacion });

    return createdUser;
  });

  let emailSent = true;
  try {
    await createEmailVerificationToken({
      userId: user.IdUsuario,
      email: user.SCorreo,
      name: user.SNombre,
      joinsTeam: invitation?.organizationName,
    });
  } catch {
    // Email verification failure should not block registration: the next screen offers to send it again.
    emailSent = false;
  }

  return { ok: true as const, userId: user.IdUsuario, emailSent };
}
