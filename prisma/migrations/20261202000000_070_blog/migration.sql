-- 070: publicaciones del blog del sitio público (noticias, Diario Oficial de
-- la Federación, vivienda y mercado, métodos de valuación y congresos). Las
-- escribe solo el operador de la plataforma en /operador/blog (docs/BLOG.md).
--
-- SEstado: BORRADOR, PUBLICADA o DESPUBLICADA. Una PUBLICADA con
-- DFechaPublicacion futura está programada: el sitio la muestra al llegar esa
-- fecha, sin ninguna tarea. DFechaEliminacion la manda a la papelera; ninguna
-- fila se borra. La portada es un archivo propio del operador
-- (devpware_archivos). No guarda datos de ningún despacho ni de avalúos.
--
-- Solo crea una tabla nueva con sus índices; no altera ninguna tabla ni
-- restricción existente. Es idempotente.

CREATE TABLE IF NOT EXISTS "devpware_publicaciones_blog" (
  "IdPublicacionBlog" SERIAL NOT NULL,
  "UIdentificadorPublico" UUID NOT NULL DEFAULT gen_random_uuid(),
  "SSlug" VARCHAR(120) NOT NULL,
  "STitulo" VARCHAR(160) NOT NULL,
  "SResumen" VARCHAR(400) NOT NULL DEFAULT '',
  "SContenido" TEXT NOT NULL DEFAULT '',
  -- NOTICIAS, DOF, VIVIENDA, METODOS o CONGRESOS (src/features/blog/blog-categories.ts).
  "SCategoria" VARCHAR(20) NOT NULL,
  "SEstado" VARCHAR(20) NOT NULL DEFAULT 'BORRADOR',
  "DFechaPublicacion" TIMESTAMPTZ(3),
  "SAutor" VARCHAR(120) NOT NULL DEFAULT '',
  -- La fuente oficial: obligatoria para publicar en NOTICIAS y DOF.
  "SFuenteNombre" VARCHAR(160),
  "SFuenteLiga" VARCHAR(1000),
  -- La fecha y la sede del evento: obligatorias para publicar en CONGRESOS.
  "DEventoInicio" DATE,
  "DEventoFin" DATE,
  "SEventoSede" VARCHAR(200),
  "IdArchivoPortada" BIGINT,
  "SPortadaTexto" VARCHAR(200),
  "SSeoTitulo" VARCHAR(70),
  "SSeoDescripcion" VARCHAR(200),
  "JEtiquetas" JSONB,
  -- Título, resumen, etiquetas y texto, sin acentos ni mayúsculas: lo que lee el buscador del blog.
  "SBusqueda" TEXT NOT NULL DEFAULT '',
  "IdUsuarioCreacion" INTEGER,
  "IdUsuarioModificacion" INTEGER,
  "DFechaCreacion" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "DFechaModificacion" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "DFechaEliminacion" TIMESTAMPTZ(3),
  CONSTRAINT "devpware_publicaciones_blog_pkey" PRIMARY KEY ("IdPublicacionBlog"),
  CONSTRAINT "devpware_publicaciones_blog_IdArchivoPortada_fkey" FOREIGN KEY ("IdArchivoPortada")
    REFERENCES "devpware_archivos" ("IdArchivo") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "devpware_publicaciones_blog_IdUsuarioCreacion_fkey" FOREIGN KEY ("IdUsuarioCreacion")
    REFERENCES "devpware_usuarios" ("IdUsuario") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "devpware_publicaciones_blog_IdUsuarioModificacion_fkey" FOREIGN KEY ("IdUsuarioModificacion")
    REFERENCES "devpware_usuarios" ("IdUsuario") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "devpware_publicaciones_blog_UIdentificadorPublico_key"
  ON "devpware_publicaciones_blog" ("UIdentificadorPublico");
CREATE UNIQUE INDEX IF NOT EXISTS "devpware_publicaciones_blog_SSlug_key"
  ON "devpware_publicaciones_blog" ("SSlug");
-- La lista pública: lo publicado, de lo más reciente a lo más antiguo.
CREATE INDEX IF NOT EXISTS "devpware_publicaciones_blog_publicadas_idx"
  ON "devpware_publicaciones_blog" ("SEstado", "DFechaPublicacion" DESC);
CREATE INDEX IF NOT EXISTS "devpware_publicaciones_blog_IdArchivoPortada_idx"
  ON "devpware_publicaciones_blog" ("IdArchivoPortada");
