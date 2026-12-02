import type { Metadata } from "next";
import { Suspense } from "react";
import { AccountStandingNotice } from "@/features/account/components/account-standing-notice";
import { PhoneVerificationReminder } from "@/features/account/components/phone-verification-reminder";
import { SignedInAnnouncer } from "@/features/auth/components/session-sign-in-channel";
import { AppReloadButton } from "@/features/dashboard/components/app-reload-button";

import { DOCUMENT_FONT_VARIABLES } from "../document-fonts";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default function PrivateLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SignedInAnnouncer />
      {children}
      <AppReloadButton />
      {/* The letters a dictamen may choose: here so that their files are known to the pages that show one. */}
      <span hidden className={DOCUMENT_FONT_VARIABLES} />
      {/* Streams after the page: the reminder never delays the work. */}
      <Suspense fallback={null}>
        <PhoneVerificationReminder />
      </Suspense>
      <Suspense fallback={null}>
        <AccountStandingNotice />
      </Suspense>
    </>
  );
}
