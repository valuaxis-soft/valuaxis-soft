-- Prueba gratuita liberada por SMS (Políticas comerciales v2, 9 dic 2026, sección 2;
-- docs/COBRO.md).
--
-- devpware_pruebas_gratuitas: una fila por cuenta registrada desde esta versión,
-- abierta al registrarse (PENDIENTE) con su fecha y hora de vencimiento: treinta
-- días naturales desde el registro. Al verificar el teléfono por SMS pasa a
-- OTORGADA (se abonan los tres avalúos de prueba al libro de créditos) o a NEGADA
-- (ese número ya dio una prueba a otra cuenta). Guarda el número, la fecha y el
-- resultado de la verificación. Solo puede haber una prueba OTORGADA por número,
-- aunque la cuenta cambie de número o se dé de baja: las llaves a usuario y
-- organización quedan en NULL si alguna vez se borran, la fila no.
--
-- Además, un índice único en devpware_movimientos_creditos para el cobro de un
-- avalúo de prueba que vence antes de concluirse (sección 2.3): ese cobro es un
-- AJUSTE marcado TRIAL_OVERRUN con su avalúo, y nunca puede haber dos por el
-- mismo expediente.
--
-- Solo crea una tabla y sus índices; no altera ninguna tabla, columna ni
-- restricción existente. Es idempotente.

CREATE TABLE IF NOT EXISTS "devpware_pruebas_gratuitas" (
  "IdPruebaGratuita" SERIAL NOT NULL,
  "IdUsuario" INTEGER,
  -- El espacio que recibe los avalúos de prueba: el personal creado con la cuenta.
  "IdOrganizacion" INTEGER,
  "DFechaRegistro" TIMESTAMPTZ(3) NOT NULL,
  "DFechaVencimiento" TIMESTAMPTZ(3) NOT NULL,
  -- PENDIENTE (sin teléfono verificado), OTORGADA o NEGADA.
  "SEstado" VARCHAR(20) NOT NULL DEFAULT 'PENDIENTE',
  -- E.164; el número verificado que decidió el resultado.
  "STelefono" VARCHAR(30),
  "DFechaVerificacion" TIMESTAMPTZ(3),
  "DFechaCreacion" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "DFechaModificacion" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "devpware_pruebas_gratuitas_pkey" PRIMARY KEY ("IdPruebaGratuita"),
  CONSTRAINT "devpware_pruebas_gratuitas_SEstado_check" CHECK ("SEstado" IN ('PENDIENTE', 'OTORGADA', 'NEGADA')),
  CONSTRAINT "devpware_pruebas_gratuitas_telefono_check" CHECK ("SEstado" = 'PENDIENTE' OR "STelefono" IS NOT NULL),
  CONSTRAINT "devpware_pruebas_gratuitas_IdUsuario_fkey" FOREIGN KEY ("IdUsuario")
    REFERENCES "devpware_usuarios" ("IdUsuario") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "devpware_pruebas_gratuitas_IdOrganizacion_fkey" FOREIGN KEY ("IdOrganizacion")
    REFERENCES "devpware_organizaciones" ("IdOrganizacion") ON DELETE SET NULL ON UPDATE CASCADE
);

-- Una por cuenta.
CREATE UNIQUE INDEX IF NOT EXISTS "devpware_pruebas_gratuitas_IdUsuario_key"
  ON "devpware_pruebas_gratuitas" ("IdUsuario");

-- Una prueba otorgada por número de teléfono.
CREATE UNIQUE INDEX IF NOT EXISTS "devpware_pruebas_gratuitas_telefono_otorgada_key"
  ON "devpware_pruebas_gratuitas" ("STelefono") WHERE "SEstado" = 'OTORGADA';

CREATE INDEX IF NOT EXISTS "devpware_pruebas_gratuitas_IdOrganizacion_idx"
  ON "devpware_pruebas_gratuitas" ("IdOrganizacion");

-- Un solo cobro por expediente de un avalúo de prueba vencido.
CREATE UNIQUE INDEX IF NOT EXISTS "devpware_movimientos_creditos_prueba_vencida_key"
  ON "devpware_movimientos_creditos" ("IdAvaluo")
  WHERE "STipo" = 'AJUSTE' AND ("JMetadatos" ->> 'kind') = 'TRIAL_OVERRUN';
