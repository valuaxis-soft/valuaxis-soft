# Blog del sitio

Noticias, publicaciones del Diario Oficial de la Federación (DOF), datos de vivienda y mercado, economía e indicadores, métodos de valuación y congresos, en el sitio público (`/blog`), para que quien llega buscando eso conozca Valuaxis Soft. Lo lee cualquiera, sin sesión; lo escribe solo quien está en `BLOG_PUBLISHER_EMAILS` (ver «Quién publica»).

**Nada se publica solo.** Cada publicación la escribe una persona o, desde el 2 de diciembre de 2026, la redacta la IA como **borrador** que quien publica lee, corrige y publica (ver «Borradores con IA»). Lo único que sale sin un clic es lo que alguien programó. No se copia ni se extrae ninguna página: los datos oficiales llegan por las API de Banxico e INEGI y el sumario RSS del DOF, y lo demás, por la búsqueda web del proveedor de IA, siempre con su liga.

## Cómo publicar

1. Entra con tu cuenta y abre el menú de tu cuenta › **Blog del sitio** (o ve a `/publicaciones`). Solo aparece si tu correo está en `BLOG_PUBLISHER_EMAILS`.
2. **Nueva publicación**: título y categoría. Queda como **borrador**: nadie la ve.
3. Escribe el **resumen** (una o dos frases) y el **texto**. Los botones ponen títulos, negritas, cursivas, listas, citas, ligas y tablas; a un lado se ve como saldrá. Ctrl+B, Ctrl+I y Ctrl+K (⌘ en Mac) hacen negrita, cursiva y liga; Ctrl+Z deshace; Ctrl+S guarda.
4. Según la categoría:
   - **Noticias** y **DOF**: nombre y liga de la **fuente oficial** (obligatorios). En las demás la fuente es opcional.
   - **Congresos**: **fecha** y **sede** (obligatorias). Antes de anunciarlo, ten el permiso del colegio.
5. **Portada** (opcional): JPG, PNG o WebP horizontal, 16:9 de 1280 × 720 o más, **propia o con licencia**, y su descripción. Sin portada la lista muestra el nombre de la categoría.
6. **Buscadores** (opcional): título y descripción para Google (si están vacíos se usan el título y el resumen) y etiquetas.
7. **Vista previa**: la página completa como saldrá. Solo la ve quien publica.
8. **Publicar ahora** o **Programar** (fecha y hora del centro de México). Si falta algo, el panel dice qué.

Después de publicar:

- **Guardar cambios** se ve en el sitio en ese momento, y la página dice «Actualizado el…» si fue otro día.
- **Quitar del sitio**: deja de verse y su página responde 404; se puede volver a publicar y conserva su primera fecha.
- **Mandar a la papelera**: pide confirmación y la quita del sitio. Nada se borra: en **Papelera** se restaura, fuera del sitio hasta que la publiques.
- La **dirección** (el final de la liga) ya no cambia, para que las ligas compartidas sigan abriendo.
- Si dos personas o pestañas editan lo mismo, la segunda recibe un aviso y no escribe encima.

## Quién publica (`BLOG_PUBLISHER_EMAILS`)

- La lista vive en `production.env` del servidor (correos separados por comas, sin distinguir mayúsculas), aparte de `OPERATOR_EMAILS`. Vacía: nadie publica. Ver [OPERACION.md](OPERACION.md) §14.
- **Publicar no da nada más:** ni las páginas del operador (usuarios, cuentas, fallas), ni avalúos o datos de otros despachos. Del menú del operador, quien publica solo ve «Blog del sitio».
- **Un operador no publica por serlo:** si debe publicar, se agrega su correo a la lista.
- Debe ser una cuenta registrada con el correo verificado. Quien no está en la lista recibe 404 (no se revela que la página existe) y el intento queda en la auditoría (`BLOG_ACCESS_DENIED`); sin sesión, va a iniciar sesión.

## Qué cuidar

- **No copies textos de otros sitios.** Resume con tus palabras, cita solo lo necesario y pon la fuente. Los datos de Infonavit, la SHF o el INEGI se citan con su nombre, su fecha y su liga.
- **No subas fotos ajenas** sin licencia.
- Nada de datos de clientes ni de avalúos reales.

## Cómo está hecho

| Pieza | Dónde |
|---|---|
| Reglas, categorías y texto (puros) | `src/features/blog/blog-rules.ts`, `blog-categories.ts`, `blog-markdown.ts` |
| Lo que lee el sitio: solo lo publicado cuya fecha ya llegó (`publicPostsWhere`) | `blog.repository.ts` |
| Lo que escribe quien publica, con auditoría | `blog-admin.service.ts`, `/api/publicaciones/**` |
| Datos | `devpware_publicaciones_blog` (migración 070; `JRedaccionIa`, migración 071) y `devpware_indicadores_economicos` (071) |
| Borradores con IA, indicadores y monitor | `src/features/blog/ai-drafts/**`, `src/features/blog/indicators/**`, `components/blog-ai-content.tsx`, `economic-monitor.tsx` |

- **Estados:** `BORRADOR`, `PUBLICADA` y `DESPUBLICADA`. Una `PUBLICADA` con fecha futura está **programada**: no hay tarea, la consulta la muestra cuando llega su fecha.
- **Texto seguro:** un Markdown propio y chico que se dibuja como elementos de React; no hay HTML. Una liga solo puede ser `https`, `http`, `mailto` o del sitio; las externas abren aparte con `rel="noopener noreferrer nofollow"`.
- **Portadas:** el servicio de archivos de siempre (S3 privado, JPEG de hasta 1280 px). `/api/blog/portadas/<id>` responde solo mientras una publicación visible la usa; un borrador, solo a quien publica.
- **Buscadores:** metadatos, Open Graph, canónica, JSON-LD (`Article`, con su fuente o su evento, y `BreadcrumbList`), `sitemap.xml` y RSS en `/blog/rss.xml`. Las búsquedas no se indexan.
- **Sin cookies ni terceros nuevos:** no hay analítica, comentarios ni botones de redes. La CSP no cambia.
- **Límites:** 60 escrituras por minuto por persona; 30 búsquedas por minuto por IP; 3 tandas de borradores con IA por hora por persona.
- **Auditoría:** entidad `PublicacionBlog`, acciones `BLOG_POST_CREATE`, `_SAVE`, `_PUBLISH`, `_SCHEDULE`, `_UNPUBLISH`, `_DELETE`, `_RESTORE`, `_COVER` y `_COVER_REMOVE`; las de IA, `BLOG_AI_DRAFT` y `BLOG_AI_BATCH`.
- En la página pública («Lo último para quien valúa») y en «Inicio» de la aplicación («Noticias») salen las tres más recientes; sin publicaciones no se muestran.
- **Categorías:** Noticias, DOF, Vivienda y mercado, **Economía e indicadores** (desde 071, sin migración: la columna es texto), Métodos de valuación y Congresos. Noticias, DOF y Economía piden su fuente oficial para publicarse.

## Borradores con IA

Pedido del cliente (2 dic 2026): publicaciones profesionales, actuales y con buen SEO, que la IA **redacta** y él **revisa y publica**. Nada de lo que redacta la IA sale al sitio sin su clic.

### Cómo se usa

1. En `/publicaciones`, **Generar borradores** (o el cron del lunes, [OPERACION.md](OPERACION.md) §23). Tarda de 2 a 5 minutos; se puede cerrar la ventana. Al terminar dice cuántos borradores salieron, por qué no salieron más y el costo aproximado, y llega el correo «Hay N borradores para revisar» a quien publica.
2. Los borradores de IA llevan la marca **«Redactado con IA»** en la lista. Al abrir uno, el panel **Redactado con IA** muestra cuándo y con qué modelo se redactó, **cada fuente con su liga**, su fecha de publicación, el periodo de sus datos y cuándo se consultó, y si las cifras de una página web se vieron en esa página («Sus cifras se vieron en la página») o nadie la abrió («confirma sus cifras»).
3. Se lee completo, se corrige con el editor de siempre (texto, título, resumen, etiquetas, portada) y se publica como cualquier otra. Al publicar, el aviso pide confirmar que se revisaron las cifras contra sus fuentes. Si no sirve, a la papelera: ese tema no se vuelve a redactar en 60 días.

### Formato fijo de cada borrador

El modelo escribe la prosa; el código arma lo demás (`assembleDraftMarkdown`):

- **Título** (hasta 100), **título para buscadores** (hasta 70), **descripción** (hasta 200), **resumen**, dirección y etiquetas.
- **En breve** (3 a 5 puntos) · **Principales cifras** (tabla: indicador, dato, periodo y fuente; en el sitio, tarjetas) · **Contexto** · **Relevancia para la valuación** (en el sitio, un recuadro) · **Aplicación en los enfoques de valuación** (mercado, costos, ingresos) · **Consideraciones y limitaciones** · **Fuentes** (numeradas, con liga, fecha de publicación, periodo de los datos y fecha de consulta).
- Con una serie oficial, la página dibuja su **gráfica** (SVG propio, sin librerías; con «Ver los datos» en tabla) y una **portada** con su título, su categoría y la línea de la serie, en los colores de la marca (`/blog/<slug>/portada`, `next/og`; ninguna imagen de terceros). Una portada subida a mano la reemplaza.
- Lo escrito a mano se ve exactamente igual que antes: este formato solo aplica a lo redactado con IA (`JRedaccionIa`).

### Qué comprueba el código antes de guardar un borrador (`draftProblems`)

- **Toda cifra escrita con dígitos** (montos, tasas, índices, fechas, años) está en el material que recibió el modelo, y **cada cifra de la tabla está en la fuente que cita**. Lo que la prensa agrega sobre un documento oficial llega con el resumen de esa nota, no con el del documento: una cifra de la prensa solo puede citar a la prensa. No calcula ni redondea: las variaciones las calcula el código (`indicatorChange`) y se le dan escritas.
- **No recomienda** factores, tasas, ajustes ni valores al valuador («recomendamos», «debe aplicar»…), ni pone ligas en el texto.
- **No copia**: ninguna racha de 20 palabras seguidas de una fuente.
- Largos de título, descripción y resumen; fuentes citadas que existan.
- Si falla, se pide otra vez diciendo por qué; si vuelve a fallar, **no hay borrador** (cuenta como descartado).
- **Lo que el código no puede garantizar:** que lo que dice una publicación web sea cierto, ni que una cifra de una página que el proveedor no abrió esté así en ella. Por eso cada fuente lleva su liga y la marca de verificación, y la revisión es de quien publica.

### De dónde salen los datos

| Fuente | Cómo | Qué | Verificado |
|---|---|---|---|
| Banco de México, SIE | API REST v1 (`/series/{ids}/datos/{inicio}/{fin}`, token en `Bmx-Token`), una consulta por tanda | FIX (SF43718), tasa objetivo (SF61745), TIIE 28 (SF60648), Cetes 28 (SF60633), UDI (SP68257) | Claves contra su catálogo (2 dic 2026). Sin token no se probó contra el real |
| INEGI, Banco de Indicadores | API 2.0 (`/INDICATOR/{id}/es/00/false/BIE-BISE/2.0/{token}?type=json`), una consulta por serie | INPC (910392, base 2ª quincena de julio de 2018), IGAE (737121), PIB trimestral (735879) | Probadas en producción el 3 dic 2026. La clave anterior del INPC (628194) se quedó en julio de 2024; una serie cuyo último dato es demasiado viejo para su periodicidad no se muestra ni se le pasa a la IA (`isStaleIndicator`). **INPP de construcción: falta su clave** |
| Diario Oficial de la Federación | Su RSS oficial `https://dof.gob.mx/website/sumarios/sumario_31dias.xml` (el de «Filtros RSS»), ~4 MB, ISO-8859-1 | Las publicaciones de los últimos 7 días que hablan de avalúos, inmuebles, vivienda, construcción, suelo, bienes nacionales, etc.; se descartan las rutinarias (tipo de cambio, TIIE, UDI, CPP), las convocatorias y los avisos | Leído en real el 2 dic 2026. No se abre `nota_detalle.php` (el `robots.txt` del DOF lo excluye): el borrador enlaza al documento |
| Búsqueda web del proveedor | La misma de «Buscar con IA» (`web_search` y `web_fetch` de Anthropic, hasta 14 búsquedas y 6 páginas) | Publicaciones de los últimos 45 días de fuentes oficiales (SHF, INEGI, Banxico, INDAABIN, CONAVI, SNIIV, Infonavit, SEDATU…), reconocidas (IVSC, RICS, CMIC, colegios) y medios serios; de consultoras privadas (CBRE, JLL, Solili…) solo lo que publican en abierto, citado | Se descarta el hallazgo cuya liga no salió en la búsqueda, sin fecha o no reciente; de una página abierta se descarta la cifra que no está en ella |

Las series se guardan en `devpware_indicadores_economicos` (serie, fuente, clave, fecha de referencia, periodo como lo escribe la fuente, valor, unidad y fecha de consulta), una fila por fecha; un dato revisado por la fuente se reescribe.

### Temas, repetidos y topes

- Una tanda redacta **hasta 3**: el **monitor semanal de indicadores** (uno por semana ISO, `indicadores:2026-W49`), un documento del DOF (`dof:<código>`) y publicaciones web (`web:<dirección>`), en ese orden.
- **No repite:** un tema con borrador o publicación de los últimos 60 días (aunque esté en la papelera), ni un título casi igual a otro reciente; a la búsqueda se le pasan los títulos recientes para que no los traiga.
- Con **6 borradores de IA sin revisar** no se redacta nada más (ni se gasta) hasta que se publique o se mande a la papelera alguno.
- El botón: 3 tandas por hora por persona y una a la vez por servidor.

### Leyenda para el lector

Cada borrador nace con la leyenda «Esta publicación se redactó con apoyo de inteligencia artificial a partir de las fuentes citadas, y el equipo de Valuaxis Soft la revisó antes de publicarla…» al final del artículo. Se apaga por publicación en el panel «Redactado con IA». Los documentos de We Law no hablan del blog ni de contenido generado con IA en el sitio público (el Anexo de IA trata de las funciones del avalúo): **queda como pregunta para el abogado** si la leyenda debe ser obligatoria y con qué texto. Banxico, INEGI y el DOF se citan en «Avisos de terceros» (`third-party-notices.ts`); no hay cookies ni terceros nuevos en el navegador (`privacy-facts.ts` no cambia).

### Monitor económico

En `/blog` (primera página, sin búsqueda) y en «Economía e indicadores», el **Monitor económico** muestra el último dato de cada serie con su unidad, su periodo, su variación (calculada en código: un índice contra el mismo periodo del año anterior, una tasa en puntos y un precio en % contra un mes antes), sus fuentes con liga y la fecha de consulta. Sin datos guardados no aparece.

### Costo

Precios de lista de [IA.md](IA.md#costo-por-uso): Opus 5.5, USD 4 por millón de tokens de entrada y 20 de salida; USD 10 por 1,000 búsquedas web. La tanda registra sus tokens y búsquedas (`BLOG_AI_BATCH`, `EXPORTACION`) y cada borrador los suyos (`BLOG_AI_DRAFT`, `CREACION`). Medición real en el informe de la rama `feature/blog-ia`.
