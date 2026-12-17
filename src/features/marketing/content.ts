/**
 * Copy for the public page. Every claim here describes something the product
 * already does (see docs/); the figures in the mockups are invented.
 */

/**
 * Price per valuation in MXN, IVA included. The real price lives in the
 * `AVALUO_1` credit package (docs/COBRO.md); change both together.
 */
export const PRICE_PER_VALUATION_MXN = 199;

export const NAV_LINKS = [
  { href: "#como-funciona", label: "Cómo funciona" },
  { href: "#enfoques", label: "Enfoques" },
  { href: "#dictamen", label: "Dictamen" },
  { href: "#precio", label: "Precio" },
  { href: "#preguntas", label: "Preguntas" },
] as const;

/** The pages of the site outside the landing, for the header of those pages. */
export const SITE_LINKS = [
  { href: "/", label: "Inicio" },
  { href: "/blog", label: "Blog" },
] as const;

/**
 * A title with one key word or short phrase set apart (the italic display
 * face, in blue; every section title has one): before, accent, after.
 */
export type AccentedTitle = readonly [before: string, accent: string, after: string];

/** The title as one sentence: no space before the punctuation that follows the accent. */
export const accentedTitleText = ([before, accent, after]: AccentedTitle) =>
  [before, accent].filter(Boolean).join(" ") + (/^[.,;:]/.test(after) || !after ? after : ` ${after}`);

/** The hero, word for word as the client wrote it (references of 16 Dec 2026). */
export const HERO = {
  /** The headline up to its last word; `accent` goes in the italic display face. */
  headline: "Análisis, mapas, comparables y cálculos de tus avalúos, en un solo",
  accent: "software",
  lead: "Valuaxis Soft reúne en el navegador tus comparables con mapa, los enfoques de mercado, costos e ingresos y el dictamen en PDF. Ajustas secciones, textos y tablas a tu formato, y tu información queda confidencial y respaldada.",
  primaryCta: "Prueba gratis",
  secondaryCta: "Ver cómo funciona",
  trial: "3 avalúos de prueba gratis al crear tu cuenta",
  checks: ["Sin instalar nada", `$${PRICE_PER_VALUATION_MXN} MXN por avalúo, IVA incluido`, "Editable a tu formato"],
  motto: "Tus avalúos como eje de referencia",
} as const;

export const PROOF_POINTS = [
  {
    value: "1",
    title: "Solo lugar para tus comparables, cálculos y dictamen",
    description: "Sin pasar cifras de Excel a Word: cada dato queda en el mismo avalúo y lo revisas en un solo sitio.",
  },
  {
    value: "3",
    title: "Avalúos de prueba sin costo al crear tu cuenta",
    description: "Pruebas el flujo completo con tus propios avalúos antes de pagar el primero.",
  },
  {
    value: `$${PRICE_PER_VALUATION_MXN}`,
    title: "MXN por avalúo, IVA incluido, sin suscripción",
    description: "Pagas solo por los avalúos que elaboras, sin mensualidades ni contratos.",
  },
  {
    value: "12",
    title: "Meses de almacenamiento de tus avalúos en el software",
    description: "En todo momento puedes descargar el PDF y la memoria de cálculo para respaldar tus avalúos en tu computadora.",
  },
] as const;

/** «Deja de ser el capturista de tu propio Excel.»: `accent` is the word in the italic display face. */
export const BEFORE_AFTER = {
  eyebrow: "Ahorra horas en cada avalúo",
  title: ["Deja de ser el", "capturista", "de tu propio Excel."] as AccentedTitle,
  leadStrong: "El valor lo decides tú, siempre con tu criterio.",
  lead: "Valuaxis Soft, tu herramienta para minimizar los tiempos de captura, precisar los cálculos y potencializar tus análisis de valor.",
  /** `file` is a file name shown as such before the text. */
  before: [
    { text: "Copiar cifras entre libros de Excel y editarlas en Word." },
    { text: "Fórmulas reescritas una y otra vez al agregar comparables." },
    { text: "Renumerar secciones y anexos a mano en cada cambio." },
    { text: "Croquis y fotos en carpetas aparte." },
    { file: "Avalúo_final_v3_ahora_sí.docx", text: ": nombres confusos y extensos." },
  ] as ReadonlyArray<{ file?: string; text: string }>,
  after: [
    "Capturas una vez y reutilizas cuando lo necesites.",
    "Homologación, factores, justificaciones, cálculos y conclusiones de valor de acuerdo a tu criterio.",
    "Secciones, anexos e índice se numeran sin tocarlos.",
    "Croquis de ubicación y fotos dentro del avalúo.",
    "Concluyes cuando está listo y el avalúo queda fijo, tal como lo emitiste.",
  ],
} as const;

export const STEPS_HEADING = {
  eyebrow: "Cómo funciona",
  title: ["Cuatro pasos,", "el mismo orden", "de tu informe."] as AccentedTitle,
  lead: "Trabajas por secciones, como en tu formato de siempre, y ves el dictamen armarse mientras capturas.",
} as const;

export const STEPS = [
  {
    title: "Captura o extrae",
    description:
      "Llena el avalúo por secciones, como tu formato de siempre. Pega un anuncio y la IA te propone los datos del comparable para que los revises.",
  },
  {
    title: "Elige comparables",
    description:
      "Busca en tu base de comparables, impórtalos desde Excel, captúralos nuevos o apóyate en la búsqueda con IA para encontrarlos y verificar su información. Ubícalos en el mapa junto al inmueble sujeto.",
  },
  {
    title: "Calcula los enfoques",
    description:
      "Costos de reposición, valor de mercado y valor por capitalización de rentas, con las fórmulas de tus libros. El sistema calcula y avisa; el criterio es tuyo.",
  },
  {
    title: "Emite el dictamen",
    description:
      "Revisa la vista previa tamaño carta y descarga el PDF con portada, numeración, anexos, croquis y cifra en letras, más una memoria de cálculo que sustente tu avalúo.",
  },
] as const;

/** «Los tres enfoques, con las fórmulas de tus libros.»: the middle part goes in the italic display face. */
export const APPROACHES_HEADING = {
  eyebrow: "Motor de cálculo",
  title: ["Los tres enfoques, con", "las fórmulas", "de tus libros."] as AccentedTitle,
  lead: "Verificado contra los Excel de un despacho de valuación. El sistema calcula y te avisa; nunca decide por ti.",
} as const;

/** In the order of the dictamen: costs, market, income. */
export const APPROACHES = [
  {
    id: "costos",
    title: "Enfoque de costos",
    description:
      "Terreno urbano o rural, construcciones e instalaciones especiales. Calcula el terreno con homologación directa o indirecta.",
    points: ["Valor físico o neto de reposición", "Maquinaria y equipo; con tipo de cambio y FEES"],
  },
  {
    id: "mercado",
    title: "Enfoque de mercado",
    description:
      "Homologación de terrenos, inmuebles y rentas. Depreciación por edad y conservación como en tus libros. Factores de homologación, valores estadísticos y valor adoptado según tu criterio.",
    points: ["Factores de superficie, ubicación, negociación y más", "Estadísticos y valor unitario adoptado", "Fotos y fichas de cada comparable"],
  },
  {
    id: "ingresos",
    title: "Enfoque de ingresos",
    description:
      "Capitalización de rentas con deducciones, vacíos y tasa de capitalización calculada con la tabla de Bravo Armejo, o tú construyes la tasa de capitalización.",
    points: ["Rentas homologadas del mercado", "Tasa por criterios o capturada", "Ingreso neto y valor por capitalización de rentas"],
  },
] as const;

/** The lead as the client rewrote it (16 Dec 2026, night). */
export const DICTAMEN_HEADING = {
  eyebrow: "Dictamen en PDF",
  title: ["Un dictamen que se ve", "como lo firmarías", "."] as AccentedTitle,
  lead: "Revisa la vista previa tamaño carta mientras capturas y descarga el PDF cuando esté listo. Lo que se imprime es tu dictamen valuatorio; el soporte lo tendrás en tu memoria de cálculo. Mapas de navegación y croquis se plasman como imágenes en el avalúo.",
} as const;

export const DICTAMEN_POINTS = [
  { title: "Numeración automática", description: "Capítulos en romanos, anexos e índice siempre cuadran con el editor." },
  { title: "Croquis de ubicación", description: "Macro y microlocalización con norte y comparables, guardados como imagen del avalúo." },
  { title: "Anexos y fotografías", description: "Reporte fotográfico, fotos y mapa de comparables, y documentos de soporte." },
  { title: "Cifra en letras y firmas", description: "«(TRES MILLONES … PESOS 00/100 M.N.)» y el bloque de firmas de tu formato." },
  { title: "Memoria de cálculo", description: "Cada cifra con su fórmula y sus entradas, para revisar o defender el valor." },
  { title: "Tu identidad", description: "Tu portada, tus colores y tus textos fijos en cada documento." },
] as const;

export const COMPARABLES_TITLE: AccentedTitle = ["Tu base de comparables,", "por fin en un lugar", "."];

export const AI_TITLE: AccentedTitle = ["Pega el anuncio.", "Revisa.", "Usa."];

export const TEAM_HEADING = {
  eyebrow: "Para quién es y seguridad",
  title: ["Para", "valuadores independientes", ", despachos y unidades de valuación."] as AccentedTitle,
  lead: "Trabaja solo o con tu equipo, ajusta el avalúo a tu forma de trabajar. Tu información es confidencial y está respaldada.",
} as const;

export const TEAM_FEATURES = [
  {
    title: "Solo o con tu equipo",
    description:
      "Si trabajas por tu cuenta, todo está listo para ti. Si tienes un despacho o una unidad de valuación, invita a tu equipo con roles: administrador, valuador, revisor o consulta.",
  },
  {
    title: "Editable a tu formato",
    description:
      "Secciones, textos, tablas, colores y portada se ajustan a como presentas tus avalúos. Organiza tu información a tu manera y reúsala en el siguiente.",
  },
  {
    title: "Tu información es confidencial",
    description:
      "Solo tu cuenta ve tus avalúos y comparables. Conexión cifrada, sesiones seguras, bloqueo de intentos y bitácora de cada acción.",
  },
  {
    title: "Resguardada y respaldada",
    description:
      "La aplicación vive en servidores de Hostinger y tus archivos e imágenes en Amazon Web Services. Respaldamos tu información todos los días, con una copia cifrada fuera del servidor.",
  },
] as const;

export const PRICE_HEADING = {
  eyebrow: "Precio",
  title: ["Pagas por avalúo,", "sin suscripción", "o cargos extras."] as AccentedTitle,
  lead: "Crear tu cuenta e invitar a tu equipo no cuesta, y al registrarte tienes tres avalúos de prueba para tu primer mes. Cada avalúo se descuenta al crearlo; concluirlo o cancelarlo no descuenta otro.",
} as const;

export const PRICE_INCLUDES = [
  "Los tres enfoques, métodos alternativos y memoria de cálculo",
  "Dictamen en PDF con anexos, croquis y fotografías",
  "Tu base de comparables con mapa",
  "Equipo con roles, si trabajas con más valuadores",
  "Lectura de anuncios de comparables con IA",
] as const;

export const FAQ_TITLE: AccentedTitle = ["Lo que nos preguntan", "los valuadores", "."];

export const CTA_TITLE: AccentedTitle = ["Tu próximo avalúo, en", "Valuaxis Soft", "."];

export const FAQS = [
  {
    question: "¿Cuánto cuesta Valuaxis Soft?",
    answer:
      `Crear tu cuenta no tiene costo. Pagas $${PRICE_PER_VALUATION_MXN} MXN, IVA incluido, por cada avalúo que creas, y al registrarte recibes tres avalúos de prueba sin costo para usar en tu primer mes. Pagas únicamente en la página segura de Stripe (Valuaxis Soft no ve ni guarda tus tarjetas); no recibimos transferencias ni depósitos, y no hay suscripción ni cobros recurrentes.`,
  },
  {
    question: "¿Es para valuadores independientes o para despachos?",
    answer:
      "Para los dos. Si trabajas por tu cuenta, creas tu cuenta y empiezas. Si tienes un despacho o una unidad de valuación, invitas a tu equipo sin costo y cada quien trabaja con su rol.",
  },
  {
    question: "¿Mi información está segura?",
    answer:
      "Sí. Solo tu cuenta ve tus avalúos, comparables y archivos, y nada viaja sin cifrar. La aplicación y la base de datos viven en servidores de Hostinger, y los archivos e imágenes en Amazon Web Services. Respaldamos la información todos los días, con una copia cifrada fuera del servidor. El detalle está en el aviso de privacidad.",
  },
  {
    question: "¿Cuándo se descuenta un avalúo?",
    answer:
      "Al crearlo. Concluirlo o cancelarlo no descuenta otro. Los de prueba se usan antes que los pagados, y los pagados no vencen.",
  },
  {
    question: "¿Necesito instalar algo?",
    answer:
      "No. Valuaxis Soft funciona en el navegador de tu computadora, tableta o teléfono. El PDF del dictamen se genera en el servidor, igual desde cualquier equipo.",
  },
  {
    question: "¿Los cálculos son los mismos que en mis libros de Excel?",
    answer:
      "El motor de cálculo se validó contra los libros de Excel de un despacho de valuación: homologación, costos, ingresos, regresión lineal múltiple y programación por metas.",
  },
  {
    question: "¿La inteligencia artificial decide el valor?",
    answer:
      "No. La IA solo copia los datos que están escritos en el anuncio que pegas, con el fragmento de donde los leyó, para que tú los revises. Nunca estima valores, factores ni conclusiones.",
  },
  {
    question: "¿Qué pasa si aún no acredito mi cédula profesional?",
    answer:
      "Puedes trabajar normalmente. Mientras no acredites tu Constancia de Situación Profesional de la SEP, tus documentos imprimen el aviso «Documento sin validez oficial». Al acreditarla, los documentos que generes ya salen sin el aviso.",
  },
  {
    question: "¿Puedo usar mis comparables actuales?",
    answer:
      "Sí. Descarga la plantilla, llénala con tus comparables e impórtala desde Excel o CSV. Valuaxis Soft revisa duplicados y vigencia, y puedes exportar tu base cuando quieras.",
  },
  {
    question: "¿Sirve para avalúos de maquinaria y equipo?",
    answer:
      "Sí. Además de inmuebles urbanos y rurales, Valuaxis Soft calcula maquinaria y equipo con cotización, tipo de cambio, edad, conservación y obsolescencias.",
  },
] as const;
