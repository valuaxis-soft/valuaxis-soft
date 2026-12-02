import { parseOperatorEmails } from "@/features/operator/operator-access";

/**
 * Who writes the public blog: BLOG_PUBLISHER_EMAILS (comma-separated,
 * case-insensitive), apart from the platform operators. Publishing gives
 * nothing else: no operator page, no one else's valuations or users. Without
 * it nobody publishes; an operator who must publish is added to the list.
 * Read on every call, so a restart with a new list applies at once.
 */
export function isBlogPublisher(email: string | null | undefined, raw: string | undefined = process.env.BLOG_PUBLISHER_EMAILS): boolean {
  if (!email) return false;
  return parseOperatorEmails(raw).has(email.trim().toLowerCase());
}
