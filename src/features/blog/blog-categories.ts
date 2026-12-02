/** The sections of the public blog (docs/BLOG.md). Pure: shared by the site, the editor and the API. */

export const BLOG_CATEGORY_KEYS = ["NOTICIAS", "DOF", "VIVIENDA", "ECONOMIA", "METODOS", "CONGRESOS"] as const;
export type BlogCategoryKey = (typeof BLOG_CATEGORY_KEYS)[number];

type BlogCategory = {
  key: BlogCategoryKey;
  /** In the address: /blog?categoria=<slug>. */
  slug: string;
  label: string;
  /** One line under the title of its list, and its description for search engines. */
  description: string;
};

export const BLOG_CATEGORIES: readonly BlogCategory[] = [
  { key: "NOTICIAS", slug: "noticias", label: "Noticias", description: "Lo que pasa en la valuación en México, con la liga a su fuente." },
  { key: "DOF", slug: "dof", label: "DOF", description: "Publicaciones del Diario Oficial de la Federación que importan a quien valúa." },
  { key: "VIVIENDA", slug: "vivienda-y-mercado", label: "Vivienda y mercado", description: "Datos de vivienda, precios e información financiera que mueven al mercado inmobiliario." },
  { key: "ECONOMIA", slug: "economia-e-indicadores", label: "Economía e indicadores", description: "Tipo de cambio, tasas, inflación y actividad económica de México, con su fecha y su fuente oficial." },
  { key: "METODOS", slug: "metodos-de-valuacion", label: "Métodos de valuación", description: "Enfoques, métodos y criterios técnicos de valuación, explicados con calma." },
  { key: "CONGRESOS", slug: "congresos", label: "Congresos", description: "Congresos, cursos y encuentros de colegios de valuadores, con su fecha y su sede." },
];

export const blogCategory = (key: string) => BLOG_CATEGORIES.find((category) => category.key === key);

/** Posts that tell what someone else published: they carry its official source, with its link. */
export const requiresSource = (key: string) => key === "NOTICIAS" || key === "DOF" || key === "ECONOMIA";

/** Posts about an event: they carry its date and its venue. */
export const isEventCategory = (key: string) => key === "CONGRESOS";

export const BLOG_HREF = "/blog";
export const BLOG_ADMIN_HREF = "/publicaciones";

export const blogPostHref = (slug: string) => `${BLOG_HREF}/${slug}`;

export function blogListHref({ category, q, page }: { category?: string; q?: string; page?: number }) {
  const query = new URLSearchParams();
  if (category) query.set("categoria", category);
  if (q) query.set("q", q);
  if (page && page > 1) query.set("page", String(page));
  const text = query.toString();
  return text ? `${BLOG_HREF}?${text}` : BLOG_HREF;
}
