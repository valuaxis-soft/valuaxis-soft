-- 071: borradores del blog redactados con IA y los indicadores económicos que
-- usan (docs/BLOG.md, «Borradores con IA»).
--
-- devpware_indicadores_economicos guarda las series oficiales que se consultan
-- por API (Banco de México SIE e INEGI): una fila por serie y fecha de
-- referencia, con su valor, su unidad, su fuente y cuándo se consultó. Son
-- datos públicos; no guarda datos de ningún despacho ni de avalúos.
--
-- JRedaccionIa, en devpware_publicaciones_blog, marca un borrador redactado con
-- IA: el tema, las fuentes con liga, los datos usados, el modelo y si el lector
-- ve la leyenda. NULL en todo lo escrito a mano: nada cambia para ello.
--
-- Solo crea una tabla con sus índices y agrega una columna que admite NULL; no
-- altera ninguna columna ni restricción existente. Es idempotente.

CREATE TABLE IF NOT EXISTS "devpware_indicadores_economicos" (
  "IdIndicadorEconomico" SERIAL NOT NULL,
  -- La clave propia de la serie (src/features/blog/indicators/indicator-series.ts), p. ej. BANXICO_FIX.
  "SSerie" VARCHAR(40) NOT NULL,
  -- BANXICO o INEGI.
  "SFuente" VARCHAR(20) NOT NULL,
  -- La clave de la serie en su fuente, p. ej. SF43718 o 628194.
  "SClaveFuente" VARCHAR(40) NOT NULL,
  -- El día, mes o trimestre al que se refiere el dato (su primer día).
  "DFechaReferencia" DATE NOT NULL,
  -- El periodo como lo escribe la fuente: 02/12/2026, 2026/10, 2026/03.
  "SPeriodo" VARCHAR(20) NOT NULL,
  "NValor" DECIMAL(24, 8) NOT NULL,
  "SUnidad" VARCHAR(120) NOT NULL DEFAULT '',
  "DFechaConsulta" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "devpware_indicadores_economicos_pkey" PRIMARY KEY ("IdIndicadorEconomico")
);

CREATE UNIQUE INDEX IF NOT EXISTS "devpware_indicadores_economicos_SSerie_DFechaReferencia_key"
  ON "devpware_indicadores_economicos" ("SSerie", "DFechaReferencia");

ALTER TABLE "devpware_publicaciones_blog" ADD COLUMN IF NOT EXISTS "JRedaccionIa" JSONB;
