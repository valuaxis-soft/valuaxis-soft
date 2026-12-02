# Blog del sitio

Noticias, publicaciones del Diario Oficial de la Federación (DOF), datos de vivienda y mercado, métodos de valuación y congresos, en el sitio público (`/blog`), para que quien llega buscando eso conozca Valuaxis Soft. Lo lee cualquiera, sin sesión; lo escribe solo quien está en `BLOG_PUBLISHER_EMAILS` (ver «Quién publica»).

**Nada se publica solo ni se trae de otros sitios.** No hay lectura automática del DOF ni de ninguna página: cada publicación la escribe una persona, con su fuente. Lo único que sale sin un clic es lo que alguien programó.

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
| Datos | `devpware_publicaciones_blog` (migración 070) |

- **Estados:** `BORRADOR`, `PUBLICADA` y `DESPUBLICADA`. Una `PUBLICADA` con fecha futura está **programada**: no hay tarea, la consulta la muestra cuando llega su fecha.
- **Texto seguro:** un Markdown propio y chico que se dibuja como elementos de React; no hay HTML. Una liga solo puede ser `https`, `http`, `mailto` o del sitio; las externas abren aparte con `rel="noopener noreferrer nofollow"`.
- **Portadas:** el servicio de archivos de siempre (S3 privado, JPEG de hasta 1280 px). `/api/blog/portadas/<id>` responde solo mientras una publicación visible la usa; un borrador, solo a quien publica.
- **Buscadores:** metadatos, Open Graph, canónica, JSON-LD (`Article`, con su fuente o su evento, y `BreadcrumbList`), `sitemap.xml` y RSS en `/blog/rss.xml`. Las búsquedas no se indexan.
- **Sin cookies ni terceros nuevos:** no hay analítica, comentarios ni botones de redes. La CSP no cambia.
- **Límites:** 60 escrituras por minuto por persona; 30 búsquedas por minuto por IP.
- **Auditoría:** entidad `PublicacionBlog`, acciones `BLOG_POST_CREATE`, `_SAVE`, `_PUBLISH`, `_SCHEDULE`, `_UNPUBLISH`, `_DELETE`, `_RESTORE`, `_COVER` y `_COVER_REMOVE`.
- En la página pública («Lo último para quien valúa») y en «Inicio» de la aplicación («Noticias») salen las tres más recientes; sin publicaciones no se muestran.
