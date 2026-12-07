-- Descuentos por usuario que otorga el operador (Álvaro, 4 dic 2026; docs/COBRO.md).
--
-- devpware_descuentos_usuarios: un porcentaje de descuento sobre el precio por
-- avalúo que cobra Stripe cuando ese usuario compra, «hasta que el operador lo
-- quite». Una fila por cada descuento otorgado, con quién lo dio, el motivo, el
-- inicio y, al quitarlo, el fin y quién lo quitó. Nunca se borran: quitar un
-- descuento escribe DFechaFin. Solo puede haber uno en vigor por usuario
-- (DFechaFin nulo), y cambiar el porcentaje cierra el anterior y abre otro.
--
-- Los regalos de avalúos no necesitan tabla: son un AJUSTE del libro de
-- créditos (devpware_movimientos_creditos) con su descripción.
--
-- Solo crea una tabla y sus índices; no altera ninguna tabla, columna ni
-- restricción existente. Es idempotente.

CREATE TABLE IF NOT EXISTS "devpware_descuentos_usuarios" (
  "IdDescuentoUsuario" SERIAL NOT NULL,
  "UIdentificadorPublico" UUID NOT NULL DEFAULT gen_random_uuid(),
  "IdUsuario" INTEGER NOT NULL,
  -- Porcentaje de descuento sobre el precio por avalúo con IVA: más de 0 y menos de 100.
  "NPorcentaje" DECIMAL(5,2) NOT NULL,
  "SMotivo" VARCHAR(500),
  "DFechaInicio" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "DFechaFin" TIMESTAMPTZ(3),
  -- Correo del operador que lo otorgó y del que lo quitó.
  "SOtorgadoPor" VARCHAR(180) NOT NULL,
  "SRetiradoPor" VARCHAR(180),
  "DFechaModificacion" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "devpware_descuentos_usuarios_pkey" PRIMARY KEY ("IdDescuentoUsuario"),
  CONSTRAINT "devpware_descuentos_usuarios_NPorcentaje_check" CHECK ("NPorcentaje" > 0 AND "NPorcentaje" < 100),
  CONSTRAINT "devpware_descuentos_usuarios_IdUsuario_fkey" FOREIGN KEY ("IdUsuario")
    REFERENCES "devpware_usuarios" ("IdUsuario") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "devpware_descuentos_usuarios_UIdentificadorPublico_key"
  ON "devpware_descuentos_usuarios" ("UIdentificadorPublico");

-- Uno en vigor por usuario.
CREATE UNIQUE INDEX IF NOT EXISTS "devpware_descuentos_usuarios_vigente_key"
  ON "devpware_descuentos_usuarios" ("IdUsuario") WHERE "DFechaFin" IS NULL;

CREATE INDEX IF NOT EXISTS "devpware_descuentos_usuarios_IdUsuario_idx"
  ON "devpware_descuentos_usuarios" ("IdUsuario", "DFechaInicio" DESC);
