import { BLOG_CATEGORIES } from "./blog-categories";
import { BLOG_LIMITS } from "./blog-rules";

type Raw = Record<string, string | string[] | undefined>;

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

/** The address of the public list: an unknown category, a huge search or a bad page fall back to the whole list. */
export function parseBlogListParams(raw: Raw) {
  const slug = first(raw.categoria);
  const q = first(raw.q).replace(/\s+/g, " ").trim().slice(0, BLOG_LIMITS.search);
  const page = /^\d{1,4}$/.test(first(raw.page)) ? Math.max(1, Number(first(raw.page))) : 1;
  return { category: BLOG_CATEGORIES.find((category) => category.slug === slug), q: q || undefined, page };
}
