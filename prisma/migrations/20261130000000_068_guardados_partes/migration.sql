-- 068: quién guardó al último cada parte de un avalúo, y lo que se está
-- guardando (src/features/valuations/services/save-marks.service.ts): con ello
-- la segunda pestaña o persona que guarda una parte que no ha visto recibe un
-- aviso en lugar de escribir encima.
--
-- Una fila por parte terminada de guardar y otra, mientras dura, por cada
-- guardado en curso. Va en su propia tabla y sin llave foránea a propósito: el
-- guardado del documento bloquea el avalúo y su versión varios segundos, y una
-- llave foránea (o un dato en la versión) haría esperar a los demás guardados.
-- Las filas que sobran se borran al terminar cada guardado.
--
-- Solo crea una tabla nueva con su índice; no altera ninguna tabla ni
-- restricción existente. Es idempotente.

CREATE TABLE IF NOT EXISTS "devpware_guardados_partes" (
  "IdGuardadoParte" SERIAL NOT NULL,
  "IdAvaluo" INTEGER NOT NULL,
  "SParte" VARCHAR(80) NOT NULL,
  "SPestana" VARCHAR(60) NOT NULL,
  "IdUsuario" INTEGER NOT NULL,
  "BTerminado" BOOLEAN NOT NULL DEFAULT FALSE,
  "DFechaGuardado" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "devpware_guardados_partes_pkey" PRIMARY KEY ("IdGuardadoParte")
);

CREATE INDEX IF NOT EXISTS "devpware_guardados_partes_IdAvaluo_SParte_idx"
  ON "devpware_guardados_partes" ("IdAvaluo", "SParte");
