import type { AccreditationRequestNoticeContent } from "@/features/notifications/templates/accreditation-request-notice";
import type { BlogDraftsNoticeContent } from "@/features/notifications/templates/blog-drafts-notice";
import type { BillingNoticeContent } from "@/features/notifications/templates/billing-notice";
import type { AccountNoticeContent } from "@/features/notifications/templates/account-notice";
import type { DictamenEmailContent } from "@/features/notifications/templates/dictamen-email";
import type { InvoiceEmailContent } from "@/features/notifications/templates/invoice-email";
import type { TeamInvitationEmailContent } from "@/features/notifications/templates/team-invitation";
import type { ValuationNoticeContent } from "@/features/notifications/templates/valuation-notice";
import type { SupportReportContent } from "@/features/notifications/templates/support-report";
import type { VerificationEmailContent } from "@/features/notifications/templates/verify-email";
import { createEmailService } from "./email-service.factory";

export type VerificationEmailInput = VerificationEmailContent & { to: string };

export type PasswordResetEmailInput = {
  to: string;
  name: string;
  resetUrl: string;
};

export type TeamInvitationEmailInput = TeamInvitationEmailContent & { to: string };

/** The dictamen for the client, sent in the firm's name with the PDF attached. */
export type DictamenEmailInput = DictamenEmailContent & {
  to: string[];
  replyTo: string | null;
  subject: string;
  pdf: { filename: string; content: Buffer };
};

export type ValuationNoticeInput = ValuationNoticeContent & { to: string };

/** A failure report, for the platform operator. */
export type SupportReportInput = SupportReportContent & { to: string };

/** A purchase confirmation or a price change notice (features/billing). */
export type BillingNoticeInput = BillingNoticeContent & { to: string };
/** A notice about the person's account or the retention of a valuation, already worded (docs/CUENTAS.md). */
export type AccountNoticeEmailInput = AccountNoticeContent & { to: string };

/** «Hay N borradores para revisar», for who publishes the blog. */
export type BlogDraftsNoticeInput = BlogDraftsNoticeContent & { to: string };

/** «Nueva solicitud de acreditación», for the platform operator (docs/ACREDITACION.md). */
export type AccreditationRequestNoticeInput = AccreditationRequestNoticeContent & { to: string };

/** A CFDI for the organization that bought a package: its PDF and XML attached. */
export type InvoiceEmailInput = InvoiceEmailContent & {
  to: string;
  pdf: { filename: string; content: Buffer };
  xml: { filename: string; content: Buffer };
};

export interface EmailService {
  /** False for the development service: it only logs, and nothing reaches an inbox. */
  readonly delivers: boolean;
  sendVerificationEmail(input: VerificationEmailInput): Promise<void>;
  sendPasswordResetEmail(input: PasswordResetEmailInput): Promise<void>;
  sendTeamInvitationEmail(input: TeamInvitationEmailInput): Promise<void>;
  sendDictamenEmail(input: DictamenEmailInput): Promise<void>;
  sendValuationNotice(input: ValuationNoticeInput): Promise<void>;
  sendSupportReport(input: SupportReportInput): Promise<void>;
  sendInvoiceEmail(input: InvoiceEmailInput): Promise<void>;
  sendBillingNotice(input: BillingNoticeInput): Promise<void>;
  sendAccountNotice(input: AccountNoticeEmailInput): Promise<void>;
  sendBlogDraftsNotice(input: BlogDraftsNoticeInput): Promise<void>;
  sendAccreditationRequestNotice(input: AccreditationRequestNoticeInput): Promise<void>;
}

let instance: EmailService | null = null;

/**
 * Created on first use, not at import: a module that only imports this file
 * (for example during `next build`) must not fail when email is not configured.
 */
export function getEmailService(): EmailService {
  instance ??= createEmailService();
  return instance;
}
