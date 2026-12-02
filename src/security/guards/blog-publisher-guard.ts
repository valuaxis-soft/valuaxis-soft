import { notFound } from "next/navigation";
import { NextResponse } from "next/server";
import { recordAuditEvent } from "@/features/auth/repositories/audit.repository";
import { getCurrentSession, renewCurrentSession } from "@/features/auth/services/session.service";
import { isBlogPublisher } from "@/features/blog/blog-access";
import { requireSession } from "./require-session";
import type { ApiGuardResult } from "./api-guard";

/** Whoever does not publish only leaves a trace: the page answers as if it did not exist. */
function auditDenied(user: { id: number; organizationId: number }, path: string) {
  return recordAuditEvent({
    typeKey: "ACCESO_DENEGADO",
    organizationId: user.organizationId,
    userId: user.id,
    entity: "Blog",
    entityId: path,
    action: "BLOG_ACCESS_DENIED",
    result: "RECHAZADO",
  });
}

/** Route handlers of /api/publicaciones/**: a verified session in BLOG_PUBLISHER_EMAILS. Anyone else, signed in or not, gets 404. */
export async function requireBlogPublisherApi(path: string): Promise<ApiGuardResult> {
  const session = await getCurrentSession();
  if (!session || !session.user.emailVerified || !isBlogPublisher(session.user.email)) {
    if (session) await auditDenied(session.user, path);
    return { ok: false, response: NextResponse.json({ error: "No encontrado" }, { status: 404 }) };
  }
  await renewCurrentSession(session);
  return { ok: true, user: session.user };
}

/** Pages of /publicaciones/**: the login without a session (like every private page), 404 for whoever does not publish. */
export async function requireBlogPublisherPage(path: string) {
  const user = await requireSession(path);
  if (!user.emailVerified || !isBlogPublisher(user.email)) {
    await auditDenied(user, path);
    notFound();
  }
  return user;
}
