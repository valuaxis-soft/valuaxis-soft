import type {
  BillingNoticeInput,
  AccountNoticeEmailInput,
  AccreditationRequestNoticeInput,
  BlogDraftsNoticeInput,
  DictamenEmailInput,
  EmailService,
  InvoiceEmailInput,
  PasswordResetEmailInput,
  TeamInvitationEmailInput,
  SupportReportInput,
  ValuationNoticeInput,
  VerificationEmailInput,
} from "./email.service";

export class DevelopmentEmailService implements EmailService {
  readonly delivers = false;

  async sendVerificationEmail(input: VerificationEmailInput) {
    if (process.env.NODE_ENV !== "production") {
      console.info("Development verification email prepared", {
        to: input.to,
        name: input.name,
      });
    }
  }

  async sendPasswordResetEmail(input: PasswordResetEmailInput) {
    if (process.env.NODE_ENV !== "production") {
      console.info("Development password reset email prepared", {
        to: input.to,
        name: input.name,
      });
    }
  }

  async sendTeamInvitationEmail(input: TeamInvitationEmailInput) {
    if (process.env.NODE_ENV !== "production") {
      // Local only: the link lets you accept without a mail server.
      console.info("Development team invitation email prepared", {
        to: input.to,
        organizationName: input.organizationName,
        inviteUrl: input.inviteUrl,
      });
    }
  }

  async sendDictamenEmail(input: DictamenEmailInput) {
    if (process.env.NODE_ENV !== "production") {
      console.info("Development dictamen email prepared", {
        to: input.to,
        subject: input.subject,
        attachment: `${input.pdf.filename} (${input.pdf.content.length} bytes)`,
      });
    }
  }

  async sendBillingNotice(input: BillingNoticeInput) {
    if (process.env.NODE_ENV !== "production") {
      console.info("Development billing notice prepared", { to: input.to, subject: input.subject });
    }
  }

  async sendValuationNotice(input: ValuationNoticeInput) {
    if (process.env.NODE_ENV !== "production") {
      console.info("Development valuation notice prepared", { to: input.to, kind: input.kind, folio: input.folio });
    }
  }

  async sendSupportReport(input: SupportReportInput) {
    if (process.env.NODE_ENV !== "production") {
      console.info("Development support report prepared", { to: input.to, valuation: input.valuation, happenedOn: input.happenedOn });
    }
  }

  async sendInvoiceEmail(input: InvoiceEmailInput) {
    if (process.env.NODE_ENV !== "production") {
      console.info("Development invoice email prepared", {
        to: input.to,
        invoice: input.invoiceLabel,
        attachments: [`${input.pdf.filename} (${input.pdf.content.length} bytes)`, `${input.xml.filename} (${input.xml.content.length} bytes)`],
      });
    }
  }

  async sendAccreditationRequestNotice(input: AccreditationRequestNoticeInput) {
    if (process.env.NODE_ENV !== "production") {
      console.info("Development accreditation request notice prepared", { to: input.to, requester: input.requesterEmail });
    }
  }

  async sendBlogDraftsNotice(input: BlogDraftsNoticeInput) {
    if (process.env.NODE_ENV !== "production") {
      console.info("Development blog drafts notice prepared", { to: input.to, drafts: input.titles.length });
    }
  }

  async sendAccountNotice(input: AccountNoticeEmailInput) {
    if (process.env.NODE_ENV !== "production") {
      console.info("Development account notice prepared", { to: input.to, subject: input.subject });
    }
  }
}
