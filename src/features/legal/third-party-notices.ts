/**
 * «Avisos de terceros» (/legal/avisos-de-terceros): the attributions and
 * licenses of the components and services the platform uses (Terms 1.5;
 * License 17.7), and the sources of the two editable reference tables the
 * platform includes (Terms 1.3, point 2; License 17.7, version 3). The page
 * lists exactly this; the full license inventory is completed here.
 */

export type ThirdPartyNotice = {
  name: string;
  /** What the platform uses it for. */
  use: string;
  /** The attribution or license as it must read. */
  notice: string;
  /** Absent when there is no page to link (the reference tables). */
  url?: string;
};

/**
 * Author and source of the «Bravo Armejo» table, as the client confirms them
 * (Terms 1.3, point 2, still has its blank «(______)» until then). Null while
 * pending: the notice then names no author nor edition, nothing invented. Fill
 * it together with the Terms (a test checks both move at once).
 */
export const BRAVO_ARMEJO_TABLE_SOURCE: string | null = null;

const REFERENCE_TABLE_NOTICE =
  "Tabla de referencia editable, de uso común en valuación. No es una sugerencia de la plataforma: el usuario decide si la usa, la modifica o la sustituye, y responde de elegirla y de sus fuentes (Términos y condiciones de uso, sección 1.3, punto 2).";

export const THIRD_PARTY_NOTICES: readonly ThirdPartyNotice[] = [
  {
    name: "Tabla de estado de conservación Ross-Heidecke",
    use: "Estado de conservación y su calificación en las tablas del enfoque de costos, y factor de edad y conservación de la maquinaria.",
    notice: `Método de depreciación de Ross y Heidecke, de uso común en valuación. ${REFERENCE_TABLE_NOTICE}`,
  },
  {
    name: "Tabla de tasas de capitalización Bravo Armejo",
    use: "Construcción de la tasa de capitalización del enfoque de ingresos («Cálculo de tasa por Bravo Armejo»).",
    notice: BRAVO_ARMEJO_TABLE_SOURCE ? `${BRAVO_ARMEJO_TABLE_SOURCE} ${REFERENCE_TABLE_NOTICE}` : REFERENCE_TABLE_NOTICE,
  },
  {
    name: "OpenStreetMap",
    use: "Mapa base y calles resaltadas de los croquis (copia interna de las calles, extracto de Geofabrik) y mapa de la ficha de un comparable.",
    notice:
      "© colaboradores de OpenStreetMap. Datos disponibles bajo la Open Database License (ODbL) 1.0. Cada croquis guardado es una obra producida con estos datos y lleva impreso el crédito.",
    url: "https://www.openstreetmap.org/copyright",
  },
  {
    name: "Google Maps",
    use: "Mapas para ubicar el bien en pantalla y búsqueda de la dirección escrita. Ninguna imagen de Google se guarda.",
    notice:
      "Su uso está sujeto a los Términos de Servicio Adicionales de Google Maps/Google Earth y a la Política de Privacidad de Google.",
    url: "https://maps.google.com/help/terms_maps/",
  },
  {
    name: "Banco de México (SIE)",
    use: "Tipo de cambio FIX, tasa objetivo, TIIE, Cetes y UDI del monitor económico y de las publicaciones del blog, consultados por su API.",
    notice: "Fuente: Banco de México, Sistema de Información Económica. Cada dato se publica con su fecha y la liga a la fuente.",
    url: "https://www.banxico.org.mx/SieInternet/",
  },
  {
    name: "INEGI",
    use: "INPC, IGAE y PIB del monitor económico y de las publicaciones del blog, consultados por la API del Banco de Indicadores.",
    notice: "Fuente: INEGI, Banco de Indicadores. Información de interés público usada conforme a los Términos de uso libre de la información del INEGI.",
    url: "https://www.inegi.org.mx/inegi/terminos.html",
  },
  {
    name: "Diario Oficial de la Federación",
    use: "Sumario de publicaciones recientes (su canal RSS) para proponer temas del blog; cada publicación enlaza al documento oficial.",
    notice: "Fuente: Diario Oficial de la Federación, Secretaría de Gobernación.",
    url: "https://dof.gob.mx/",
  },
  {
    name: "Leaflet",
    use: "Mapa en pantalla de la ficha de un comparable.",
    notice: "Leaflet se distribuye bajo la licencia BSD de 2 cláusulas. © Volodymyr Agafonkin y colaboradores de Leaflet.",
    url: "https://leafletjs.com/",
  },
  {
    name: "PostGIS",
    use: "Consultas geográficas en la base de datos.",
    notice: "PostGIS se distribuye bajo la GNU General Public License, versión 2 o posterior.",
    url: "https://postgis.net/",
  },
  {
    name: "libvips",
    use: "Procesamiento de imágenes en el servidor (a través de sharp).",
    notice: "libvips se distribuye bajo la GNU Lesser General Public License, versión 2.1 o posterior.",
    url: "https://www.libvips.org/",
  },
  {
    name: "caniuse-lite",
    use: "Datos de compatibilidad de navegadores usados al compilar la aplicación.",
    notice: "Datos de Can I use, de Alexis Deveria, bajo la licencia Creative Commons Attribution 4.0 (CC BY 4.0).",
    url: "https://caniuse.com/",
  },
];
