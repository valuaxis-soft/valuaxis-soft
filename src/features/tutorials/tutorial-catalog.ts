/**
 * The official tutorials of the Provider's YouTube channel «VALUAXIS SOFT»,
 * list «TUTORIALES VALUAXIS SOFT». The single source of «Tutoriales»
 * (/tutoriales): to add, rename or replace a video, edit TUTORIALS here and
 * nothing else. Titles are the channel's, in sentence case; each description
 * says only what the title states. Pure and client-safe: no env access here.
 */

export const TUTORIALS_HREF = "/tutoriales";
export const TUTORIALS_CHANNEL_URL = "https://www.youtube.com/@VALUAXISSOFT";
export const TUTORIALS_PLAYLIST_ID = "PLWhDC7K39m6E";
export const TUTORIALS_PLAYLIST_URL = `https://www.youtube.com/playlist?list=${TUTORIALS_PLAYLIST_ID}`;
/** The policy the notice next to the player links to: YouTube is a Google service. */
export const YOUTUBE_PRIVACY_URL = "https://policies.google.com/privacy";
/** The only origin the player frames: YouTube's privacy-enhanced mode. */
export const TUTORIALS_EMBED_ORIGIN = "https://www.youtube-nocookie.com";

/** The topics, in the order the page shows them. */
export const TUTORIAL_TOPICS = [
  { key: "primeros-pasos", label: "Primeros pasos" },
  { key: "editor", label: "Editor: bloques, subbloques, conceptos, tablas y recuadros" },
  { key: "mapas", label: "Mapas y croquis" },
  { key: "calculo", label: "Cálculo y comparables" },
  { key: "conclusion", label: "Conclusión" },
  { key: "panel", label: "Panel de control" },
] as const;

export type TutorialTopicKey = (typeof TUTORIAL_TOPICS)[number]["key"];

export type Tutorial = {
  /** The YouTube video id (the `v` of its address). */
  id: string;
  /** Its number in the channel's list. */
  number: number;
  title: string;
  /** Minutes and seconds, as the channel shows it. */
  duration: string;
  topic: TutorialTopicKey;
  /** One line of what it teaches, taken from the title alone. */
  description: string;
};

export const TUTORIALS: readonly Tutorial[] = [
  { id: "CCOa_3sPE-I", number: 1, title: "Bienvenida y creación de un nuevo avalúo", duration: "2:03", topic: "primeros-pasos", description: "La bienvenida a la plataforma y cómo crear un avalúo nuevo." },
  { id: "0HQyzbMbYH4", number: 2, title: "Comandos superiores en la plantilla de avalúo", duration: "7:56", topic: "primeros-pasos", description: "Los comandos de la parte superior de la plantilla de un avalúo." },
  { id: "6g7MrS5Axhk", number: 3, title: "Configuración del avalúo", duration: "7:58", topic: "primeros-pasos", description: "Cómo configurar un avalúo." },
  { id: "X35_haOXNeE", number: 4, title: "Opciones de bloques", duration: "11:30", topic: "editor", description: "Las opciones que ofrece cada bloque del avalúo." },
  { id: "3irVHUp7j6k", number: 5, title: "Opciones de subbloques", duration: "8:48", topic: "editor", description: "Las opciones que ofrece cada subbloque." },
  { id: "q3wzOkVp26U", number: 6, title: "Agregar y personalizar conceptos", duration: "13:58", topic: "editor", description: "Cómo agregar conceptos y personalizarlos." },
  { id: "FC0EkDkdD7A", number: 7, title: "Agregar tablas e imágenes", duration: "19:02", topic: "editor", description: "Cómo agregar tablas e imágenes al avalúo." },
  { id: "UVv3Q6O7AWk", number: 8, title: "Recuadros de valores", duration: "5:03", topic: "editor", description: "Cómo usar los recuadros de valores." },
  { id: "LGJ1lWdD-wo", number: 9, title: "Croquis de localización", duration: "11:16", topic: "mapas", description: "Cómo elaborar el croquis de localización." },
  { id: "wdYQ4U9ws-8", number: 10, title: "Cálculo: enfoques físico, de mercado y de ingresos", duration: "19:45", topic: "calculo", description: "El cálculo con los enfoques físico, de mercado y de ingresos." },
  { id: "XoA3m1KZWaQ", number: 11, title: "Búsqueda de comparables", duration: "16:02", topic: "calculo", description: "Cómo buscar comparables." },
  { id: "mz8y8YcTjF4", number: 12, title: "Conclusión de valor y anexos", duration: "2:29", topic: "conclusion", description: "La conclusión de valor y los anexos del avalúo." },
  { id: "jADWiaTimwc", number: 13, title: "Métodos alternativos de cálculo y memoria de cálculo", duration: "7:26", topic: "calculo", description: "Los métodos alternativos de cálculo y la memoria de cálculo." },
  { id: "MciajshEI2c", number: 14, title: "Panel de control de Valuaxis Soft", duration: "2:30", topic: "panel", description: "El panel de control de Valuaxis Soft." },
];

/** The video on YouTube, inside the list, for «Ver en YouTube». */
export function tutorialWatchUrl(tutorial: Pick<Tutorial, "id">) {
  return `https://www.youtube.com/watch?v=${tutorial.id}&list=${TUTORIALS_PLAYLIST_ID}`;
}

/** The player's address: privacy-enhanced mode, related videos from the same channel only. */
export function tutorialEmbedUrl(tutorial: Pick<Tutorial, "id">) {
  return `${TUTORIALS_EMBED_ORIGIN}/embed/${tutorial.id}?rel=0`;
}

const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

/** The tutorials whose number, title, description or topic contain every word typed, accents and case aside. */
export function filterTutorials(query: string, tutorials: readonly Tutorial[] = TUTORIALS): Tutorial[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [...tutorials];
  return tutorials.filter((tutorial) => {
    const topic = TUTORIAL_TOPICS.find((item) => item.key === tutorial.topic)?.label ?? "";
    const text = fold(`${tutorial.number} ${tutorial.title} ${tutorial.description} ${topic}`);
    return words.every((word) => text.includes(word));
  });
}

/** The topics that have tutorials among the ones given, each with its own, by number. */
export function tutorialsByTopic(tutorials: readonly Tutorial[] = TUTORIALS) {
  return TUTORIAL_TOPICS.map((topic) => ({
    ...topic,
    tutorials: tutorials.filter((tutorial) => tutorial.topic === topic.key).sort((a, b) => a.number - b.number),
  })).filter((topic) => topic.tutorials.length);
}

/**
 * Whether the player inside the app is on (TUTORIALS_EMBED_ENABLED, server
 * env, read by the caller). Off by default: the privacy notice in force does
 * not name YouTube, so the page only links to it (docs/LEGAL.md, «Tutoriales»).
 */
export function tutorialsEmbedEnabled(value: string | null | undefined) {
  return value?.trim().toLowerCase() === "true";
}

/**
 * Whether the open document was served at «Tutoriales». The CSP is the
 * document's: one opened on another page and brought here without a load
 * never got YouTube's frame source, and its player would stay blank.
 */
export function documentServedAtTutorials(documentUrl: string | null | undefined) {
  if (!documentUrl) return false;
  try {
    const { pathname } = new URL(documentUrl);
    return pathname === TUTORIALS_HREF || pathname.startsWith(`${TUTORIALS_HREF}/`);
  } catch {
    return false;
  }
}
