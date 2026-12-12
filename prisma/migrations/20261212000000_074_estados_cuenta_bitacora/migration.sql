-- Estados de la cuenta de la versión 2 de los documentos legales (9 dic 2026;
-- docs/CUENTAS.md): cada estado guarda sus propios registros.
--
-- devpware_suspensiones_cuentas."JBitacora": los pasos de un estado que no
-- tienen columna propia, en orden, cada uno con su fecha y quién lo registró:
-- la solicitud de reactivación de una cuenta inactiva, las entregas de
-- reportes y memorias a una cuenta suspendida, la verificación de identidad de
-- una cuenta bloqueada, la reactivación que hace el propio usuario de una
-- cuenta dada de baja y la devolución de lo pagado no usado de una cuenta
-- terminada. Solo se agregan pasos; nunca se quitan.
--
-- El tipo TERMINACION (terminación por incumplimiento grave, previa
-- suspensión) es un valor nuevo de "STipo", que no tiene restricción.
--
-- Solo agrega una columna con valor por defecto; no altera ninguna tabla,
-- columna ni restricción existente. Es idempotente.

ALTER TABLE "devpware_suspensiones_cuentas" ADD COLUMN IF NOT EXISTS "JBitacora" JSONB NOT NULL DEFAULT '[]'::jsonb;
