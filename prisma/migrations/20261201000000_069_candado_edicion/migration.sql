-- 069: una sola persona editando un avalúo (o una plantilla) a la vez, y cómo
-- se identifica y en qué estado propio del despacho está cada avalúo.
--
-- devpware_candados_edicion: quién está dentro de qué (src/features/edit-lock).
-- Una fila por avalúo o plantilla que se ha abierto a editar. Está tomado
-- mientras su último latido es reciente; al salir se conserva la fila con el
-- latido en el pasado, para saber si alguien más entró entre tanto. La toma es
-- atómica sobre la llave primaria. Va sin llaves foráneas a propósito, como las
-- marcas de guardado (068): un latido no espera ni hace esperar a un guardado.
--
-- devpware_avaluos."SNombrePropio": el nombre con que el despacho ubica el
-- avalúo en sus listas; no se imprime. "SEstadoPropio": el estado propio del
-- despacho (id en su configuración) dentro de la etapa en que está el avalúo.
--
-- Solo crea una tabla y agrega columnas que admiten NULL; no altera ninguna
-- tabla, columna ni restricción existente. Es idempotente.

CREATE TABLE IF NOT EXISTS "devpware_candados_edicion" (
  -- AVALUO o PLANTILLA.
  "SObjeto" VARCHAR(20) NOT NULL,
  "UIdentificador" UUID NOT NULL,
  "IdOrganizacion" INTEGER NOT NULL,
  "IdUsuario" INTEGER NOT NULL,
  -- La apertura de la página que lo tiene.
  "SPestana" VARCHAR(60) NOT NULL,
  -- La misma pestaña antes de recargarse: lo último que mandó al irse todavía se guarda.
  "SPestanaAnterior" VARCHAR(60),
  -- «Chrome en Windows», para que la persona reconozca su otro equipo.
  "SEquipo" VARCHAR(80) NOT NULL DEFAULT '',
  "DFechaInicio" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "DFechaLatido" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  -- La página se está yendo (cierre o recarga): dura unos segundos más, por si es una recarga.
  "BSaliendo" BOOLEAN NOT NULL DEFAULT FALSE,
  -- Lo liberó un administrador: esa pestaña no lo vuelve a tomar sola.
  "SPestanaLiberada" VARCHAR(60),
  "IdUsuarioLibero" INTEGER,
  CONSTRAINT "devpware_candados_edicion_pkey" PRIMARY KEY ("SObjeto", "UIdentificador")
);

ALTER TABLE "devpware_avaluos" ADD COLUMN IF NOT EXISTS "SNombrePropio" VARCHAR(160);
ALTER TABLE "devpware_avaluos" ADD COLUMN IF NOT EXISTS "SEstadoPropio" VARCHAR(40);
