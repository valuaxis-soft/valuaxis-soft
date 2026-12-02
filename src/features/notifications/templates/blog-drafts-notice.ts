import { emailButton, emailDocument, emailPlainLink, emailTextFooter } from "./email-layout";
import { escapeHtml } from "./escape-html";

/** «Hay N borradores para revisar»: for who publishes the blog, after a batch of AI drafts (docs/BLOG.md). */
export type BlogDraftsNoticeContent = {
  titles: string[];
  reviewUrl: string;
};

export const buildBlogDraftsNoticeSubject = (input: BlogDraftsNoticeContent) =>
  input.titles.length === 1 ? "Hay 1 borrador del blog para revisar" : `Hay ${input.titles.length} borradores del blog para revisar`;

const intro = (input: BlogDraftsNoticeContent) =>
  `La IA redactó ${input.titles.length === 1 ? "un borrador" : `${input.titles.length} borradores`} con datos y publicaciones recientes. Nadie los ve hasta que los leas, revises sus cifras contra sus fuentes y los publiques.`;

export function buildBlogDraftsNoticeText(input: BlogDraftsNoticeContent) {
  return ["Hola,", "", intro(input), "", ...input.titles.map((title) => `- ${title}`), "", "Revísalos aquí:", input.reviewUrl, ...emailTextFooter()].join("\n");
}

export function buildBlogDraftsNoticeHtml(input: BlogDraftsNoticeContent) {
  return emailDocument(buildBlogDraftsNoticeSubject(input), [
    "<p>Hola,</p>",
    `<p>${escapeHtml(intro(input))}</p>`,
    `<ul>${input.titles.map((title) => `<li>${escapeHtml(title)}</li>`).join("")}</ul>`,
    emailButton("Revisar borradores", input.reviewUrl),
    emailPlainLink(input.reviewUrl),
  ]);
}
