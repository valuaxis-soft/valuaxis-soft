# Estados de las cuentas y guarda de los avalúos

Lo que pide la matriz de implementación del abogado (secciones 1.11, 1.12 y 3.4, «Avisos por correo») con base en los Términos y condiciones de uso (14.1 a 14.5), las Políticas comerciales (3.2, 6.4 y 6.5), la Licencia de uso del software (17.10) y el Aviso de privacidad integral (7.3 y 8.3), en sus versiones del **9 de diciembre de 2026**. Los textos que ve la persona y los correos siguen la redacción de esos documentos.

**Ningún estado toca el saldo ni borra avalúos.** Ni la baja ni la inactividad ni la suspensión ni la terminación escriben en `devpware_movimientos_creditos`; una prueba revisa que el código de estas funciones no lo mencione. Los avalúos solo se borran al vencer su guarda. **Todo lo automático está apagado** (`ACCOUNT_INACTIVITY_ENABLED`, `VALUATION_RETENTION_ENABLED`) y sin `--apply` los scripts solo cuentan.

Código: `src/features/account/standing/` (reglas, servicio, correos con bitácora, inactividad) y `src/features/valuations/retention/` (guarda y supresión). Migraciones 066 y 074.

## Estados de una cuenta

**Solo la cuenta activa entra a la plataforma** (Términos 14.1). Los demás estados no tienen acceso y se distinguen por su causa y por cómo se recupera. Cada estado es un renglón de `devpware_suspensiones_cuentas` con toda su historia: tipo, causa, detalle, origen (`USUARIO`, `CORREO`, `OPERADOR`, `PROCESO`), fechas de solicitud, aviso, límite para aclarar, respuesta, inicio y fin, motivo del fin, quién lo abrió y lo cerró, y la bitácora `JBitacora` (migración 074) con los pasos que no tienen columna propia. Nunca se borran; la bitácora solo crece.

| Estado | Tipo y causa | Acceso | Cómo se sale | Registros |
|---|---|---|---|---|
| Activa | Sin renglón en vigor | Completo | — | — |
| Inactiva | `INACTIVIDAD`: tres meses sin generar avalúos | Ninguno | La persona pide la reactivación por correo; el operador pulsa «Reactivar» (máximo doce horas) | Fecha del aviso (`DFechaAviso`), de la inactivación (`DFechaInicio`), de la solicitud (bitácora `SOLICITUD_REACTIVACION`) y de la reactivación (`DFechaFin`) |
| Suspendida | `OTRA`: préstamo de la cuenta, uso ilícito o incumplimiento grave, cancelación o contracargo | Ninguno. Puede pedir por correo el Reporte y la Memoria de sus avalúos concluidos en guarda: se le entregan en cinco días hábiles | Aviso previo con causa y cinco días hábiles para aclarar (en urgencias, aviso al suspender); el operador la levanta si aclara | Causa, aviso, respuesta (`SRespuesta`) y entregas (bitácora `ENTREGA`) |
| Bloqueada | `OTRA` con causa `SUPLANTACION`: posible suplantación de identidad | Ninguno, desde el aviso | El operador verifica la identidad y pulsa «Identidad verificada» | Motivo, verificación (bitácora `VERIFICACION_IDENTIDAD`) y fecha |
| Dada de baja | `BAJA`: botón de la cuenta o correo | Ninguno | **La persona la reactiva cuando quiera**, iniciando sesión con el mismo correo y contraseña o con Google; también el operador, si la pide por correo | Solicitud, fecha y hora (`DFechaSolicitud`, IP) y la reactivación (bitácora `REACTIVACION_USUARIO`) |
| Terminada | `TERMINACION`: incumplimiento grave, previa suspensión | Solo consultar y descargar, diez días naturales desde el aviso | No se recupera | Aviso (`DFechaAviso`), descargas (`devpware_exportaciones_avaluos` y la auditoría de cada exportación) y devolución (bitácora `DEVOLUCION`) |

Si hay varios renglones en vigor decide el más estricto: terminada, dada de baja, bloqueada, suspendida, inactiva (`accountStanding`). Un renglón sin `DFechaInicio` es solo un aviso: la cuenta sigue activa.

**Dónde se aplica:**

- `getCurrentSession` no reconoce la sesión de una cuenta que no está activa; la de una cuenta terminada, durante sus diez días, solo con los permisos de ver, exportar e imprimir avalúos (`DOWNLOAD_ONLY_PERMISSIONS`). Al entrar en vigor cualquier estado se revocan las sesiones.
- El inicio de sesión con contraseña responde, **después de comprobar la contraseña** (para no revelar el estado a quien solo escribe el correo), con un mensaje por estado (`ACCOUNT_STATE_INACTIVE`, `ACCOUNT_SUSPENDED`, `ACCOUNT_IDENTITY_CHECK`, `ACCOUNT_CLOSED`, `ACCOUNT_TERMINATED`); el de Google, con `oauth_account_inactive`, `…_suspended`, `…_identity_check`, `…_closed` y `…_terminated` en `/oauth/resultado`.
- `POST /api/avaluos` (crear), `POST /api/avaluos/[id]/duplicar` y `POST /api/avaluos/[id]/conclude` responden 403 `ACCOUNT_SUSPENDED` mientras la cuenta no puede producir (`accountSuspendedResponse`); hoy solo llega ahí una cuenta terminada en sus diez días.
- En las páginas privadas, un aviso abajo a la izquierda muestra el aviso previo de suspensión con su plazo, el aviso de inactividad o, en una cuenta terminada, hasta cuándo puede descargar.

## Dada de baja

«Mi cuenta» › «Baja de la cuenta» › «Dar de baja mi cuenta». **Antes de confirmar**, la ventana muestra (`closure-effects.ts`): el recordatorio de descargar los Reportes y las Memorias de cálculo (Términos 14.3), el saldo (Políticas 3.2, y 6.4 para la baja por reducción sustancial de funciones), la Licencia (17.10), los datos personales (Aviso de privacidad 7.3 y 8.3) y la reactivación. Al lado se ofrece pedirla por correo a `EMAIL_REPLY_TO` (el correo de atención; si falta, `contacto@valuaxissoft.com`).

Al confirmar (`POST /api/cuenta/baja`):

1. Se registra la solicitud con fecha, hora e IP (`STipo = BAJA`, `SOrigen = USUARIO`).
2. Se cierra el acceso: se revocan todas las sesiones y la página lleva al inicio de sesión con el aviso «Registramos la baja de tu cuenta…».
3. Se programa el trámite de los datos (abajo, «La baja como solicitud de cancelación»).
4. Se manda el correo `BAJA` con los efectos.

Una baja pedida por correo la registra el operador en `/operador/cuentas` con «Registrar la baja»: mismo efecto, `SOrigen = CORREO`.

**Reactivación por la persona (Términos 14.3).** Cuando quiera, con el mismo correo o el mismo medio de alta:

- **Con contraseña:** en `/iniciar-sesion`, con su correo y su contraseña, el aviso «Esta cuenta está dada de baja…» ofrece «Reactivar mi cuenta»; al pulsarlo se vuelve a comprobar la contraseña, se cierra el renglón de la baja (`SMotivoFin = REACTIVACION`, sin operador, bitácora `REACTIVACION_USUARIO`), entra y llega a `/cuenta/reactivada`.
- **Con Google:** `/oauth/resultado?error=oauth_account_closed` ofrece «Reactivar mi cuenta con Google» (`/api/auth/google?reactivar=1`); el regreso de Google a `/cuenta/reactivada` lleva la intención, y la cuenta se reactiva después de que Google confirmó la identidad.
- Recupera su saldo y los avalúos que sigan en guarda; recibe el correo `REACTIVACION`. Si además hay otro estado en vigor (una suspensión, una terminación), la baja se cierra pero la cuenta sigue sin acceso.

### La baja como solicitud de cancelación (Aviso de privacidad 7.3)

La baja se tramita como solicitud de cancelación u oposición respecto de los datos de la cuenta (sección 2.1 del Aviso), con los plazos de la sección 7.3 y las excepciones del artículo 25 de la Ley.

| Paso | Lo hace | Cómo |
|---|---|---|
| Recibir la solicitud | El sistema | Registra fecha, hora e IP; si llegó por correo, el operador la registra con «Registrar la baja» |
| Bloqueo inmediato del acceso | El sistema | Al confirmar: revoca las sesiones y ninguna sesión nueva se reconoce |
| Comunicar la determinación, máximo 20 días hábiles (ampliable una vez por otro tanto) | El sistema manda al instante el correo `BAJA` con los efectos; **una persona** revisa si procede algo más (por ejemplo, una solicitud que también pide acceso o rectificación) y responde por el mismo medio | `/operador/cuentas` muestra en cada baja «Respuesta ARCO: …», el fin del vigésimo día hábil |
| Hacerla efectiva, 15 días hábiles después de la respuesta | El sistema | El acceso ya está bloqueado desde el primer momento |
| Bloqueo de los datos durante la prescripción de las acciones | El sistema guarda la fecha en `DFechaSupresionProgramada` (hoy diez años: `ACCOUNT_DATA_BLOCKING_YEARS`, por confirmar con el abogado) | **Nada borra los datos de la cuenta**: se conservan los necesarios para respetar el saldo a favor y reactivar la cuenta (art. 25, fracción I) |
| Suprimir los datos de la cuenta al terminar el bloqueo, y avisar | **Una persona**, cuando llegue la fecha | No hay proceso automático; ninguna baja actual llega a esa fecha antes de 2036 |
| Avalúos de la cuenta | El sistema | Siguen su guarda (abajo): se suprimen al vencer, esté la cuenta activa o dada de baja |

## Inactiva

`pnpm accounts:inactivity` (OPERACION.md §20), una vez al día:

1. **Aviso.** Cuenta activa, con el correo verificado y que no es del operador, cuya última actividad (el último avalúo que creó, su alta o su última reactivación, lo más reciente) fue hace tres meses menos quince días: se manda el correo `INACTIVIDAD` con el día en que quedará inactiva, para que descargue sus Reportes y Memorias o genere un avalúo, y se abre un renglón `INACTIVIDAD` sin inicio. Si el correo falla no se abre el renglón y se intenta al día siguiente.
2. **Inactivación.** A los tres meses, y nunca antes de quince días después del aviso (si la tarea se encendió tarde, los quince días corren desde el correo), si no creó avalúos, el renglón toma su inicio, se revocan las sesiones y se manda `INHABILITACION` («Tu cuenta quedó inactiva») con la forma de pedir la reactivación.
3. **Retiro.** Si crea un avalúo después del aviso, el renglón se cierra con `SMotivoFin = ACTIVIDAD`, sin correo.

La reactivación la hace el operador con «Reactivar» (anotando el día en que la persona la pidió) cuando la pide por correo; máximo doce horas.

## Suspendida y bloqueada

El operador (Álvaro decide) usa «Aviso de suspensión» en `/operador/cuentas`: correo de la cuenta, causa (suplantación, préstamo, uso ilícito o incumplimiento grave, cancelación o contracargo), detalle que se le comunica y «Urgente».

- **Normal:** correo `SUSPENSION_AVISO` con la causa y el límite: el fin del quinto día hábil siguiente, en hora de la Ciudad de México (`businessDaysDeadline`; días hábiles de lunes a viernes sin los descansos del artículo 74 de la LFT; los días de elecciones no se conocen de antemano y se cuentan a mano). Vencido el plazo, «Aplicar suspensión» la pone en vigor, revoca las sesiones y manda `SUSPENSION`.
- **Urgente:** la suspensión empieza al avisar y los cinco días corren desde ese aviso (correo `SUSPENSION`).
- **Suplantación (bloqueada):** empieza siempre al avisar, como caso urgente de seguridad; el correo dice que el acceso está bloqueado mientras se verifica la identidad. «Identidad verificada» la levanta y guarda cómo se verificó.
- **Respuesta:** lo que la persona contesta por correo se registra con «Registrar respuesta» (texto y fecha).
- **Entregas:** mientras está suspendida, la persona puede pedir por correo el Reporte y la Memoria de cálculo de sus avalúos concluidos que sigan en guarda. Una persona los genera (con una sesión de operador o del despacho) y los manda **dentro de cinco días hábiles**; después pulsa «Registrar entrega» con qué se entregó.
- **Fin:** «Levantar» si aclaró (`ACLARADA`) o «Retirar aviso» si no llegó a aplicarse. Si estaba en vigor, se manda `REACTIVACION`.

## Terminada

Solo desde una suspensión en vigor (Términos 14.4): «Terminar» en su renglón. La suspensión se cierra (`SMotivoFin = TERMINACION`) y se abre un renglón `TERMINACION` con la misma causa; se revocan las sesiones y se manda el correo `TERMINACION` con el plazo.

- **Diez días naturales desde el aviso:** la persona entra solo a consultar y descargar el Reporte y la Memoria de sus avalúos concluidos (permisos de ver, exportar e imprimir; no puede crear, editar, duplicar ni concluir). Después, ningún acceso.
- **No se recupera:** «Reactivar» y «Levantar» se rechazan.
- **Devolución de lo pagado no usado** (Términos 14.4, Políticas 6.5), con la misma forma de pago o la que la persona acepte, descontando los cargos cancelados o desconocidos: **la hace una persona en Stripe**, nunca el sistema. `pnpm accounts:termination-refund --correo=…` muestra los Avalúos Disponibles pagados sin usar y las compras con su precio y referencia; con `--registrar --monto=… --referencia=… --operador=…` deja la devolución en la bitácora (OPERACION.md §20).
- Las descargas quedan en `devpware_exportaciones_avaluos` y en la auditoría, como las de cualquier cuenta.

Cada paso de cada estado queda además en la auditoría (`ACCOUNT_SUSPENSION_NOTICE`, `ACCOUNT_SUSPENDED`, `ACCOUNT_SUSPENSION_RESPONSE`, `ACCOUNT_SUSPENSION_DELIVERY`, `ACCOUNT_SUSPENSION_LIFTED`, `ACCOUNT_REACTIVATED`, `ACCOUNT_REACTIVATED_BY_USER`, `ACCOUNT_CLOSURE_REQUESTED`, `ACCOUNT_CLOSURE_RECORDED`, `ACCOUNT_TERMINATED`, `ACCOUNT_TERMINATION_REFUND`).

## Guarda de los avalúos concluidos

Cada avalúo concluido se conserva **durante su vigencia** (la «vigencia» de su carátula), **máximo doce meses desde su conclusión** (Términos 14.5; Aviso de privacidad integral 8.3, punto 3). Una vigencia anterior o igual a la conclusión no cuenta: aplican los doce meses (`retentionExpiry`). Confirmado por el operador el 12 dic 2026 («si los términos dicen 12 meses, 12 meses»); el código que suprime volvió del PR #168.

**En pantalla:** la lista de avalúos (`/avaluos`, también «Archivados»; no la papelera) lleva siempre, bajo el título, el aviso «Los avalúos se suprimirán después de 12 meses a partir de su fecha de conclusión, por lo que es importante que siempre mantengas el resguardo de tu información: tu PDF y tu memoria de cálculo.» (`retention-notice.tsx`; los meses salen de `RETENTION_MAX_MONTHS`). Es el texto del cliente (audio del 15 dic 2026), elegido por el operador sobre una redacción más cercana a los Términos; no se cierra. La guarda sigue los Términos 14.5: un avalúo con vigencia menor a doce meses se suprime antes de lo que dice el aviso.

`pnpm valuations:retention` (OPERACION.md §21), una vez al día, **apagada por omisión**:

1. **Aviso, treinta días naturales antes.** Correo `GUARDA_POR_VENCER` a la persona responsable del avalúo (o a quien lo creó) para que descargue o respalde su Reporte, su Memoria de cálculo con las fichas de los Comparables y las imágenes y demás evidencia; dice el día en que se suprime y que la evidencia que deba conservar por sus obligaciones profesionales corre a su cargo (la plataforma no es depositaria). Va a todo avalúo concluido, también si su cuenta está inactiva o dada de baja (el correo le dice que la reactive para descargarlo) o si está en la papelera.
2. **Supresión, al vencer.** Cuando vence la guarda **y** pasaron al menos treinta días desde que el aviso salió (`BEnviado`), el avalúo se suprime (`valuation-suppression.ts`, en una sola transacción):
   - **Qué se suprime:** todas sus versiones con secciones, bloques, valores, tablas, cálculos, carátula y conclusión; sus comparables con los datos del anunciante (y la propiedad y sus anuncios con el contacto, si ningún otro avalúo ni la base del despacho los usan); el inmueble sujeto; sus búsquedas, capturas de mapa, exportaciones, importaciones, trabajos y reaperturas; campos personalizados y etiquetas; las notificaciones que lo enlazan; y sus archivos, en la base y en el almacenamiento (S3), salvo los que otro avalúo o el despacho todavía usan.
   - **Qué se conserva (historial de la cuenta):** el renglón del avalúo con su folio, fecha de conclusión y tipo de bien (`IdTipoInmueble`, `IdTipoAvaluo`), sin datos de terceros ni de anunciantes: el título pasa a «Avalúo suprimido al vencer su guarda» y se vacían el nombre del cliente, el nombre propio y el estado propio del despacho. Como el renglón sigue, **ningún folio se reutiliza**. Se conservan también su historial de estados, la auditoría, la bitácora de avisos y los movimientos de saldo que lo citan. El avalúo sale de las listas (`BActivo = false`, `DFechaSupresion`).
3. **Registros:** cada aviso en `devpware_avisos_correo`; cada supresión en la auditoría (`VALUATION_RETENTION_SUPPRESSED`, con la fecha del aviso, el vencimiento y conteos) y en `DFechaSupresion`.

**Seguridad del borrado:**

- Apagado por omisión (`VALUATION_RETENTION_ENABLED`) y en simulación salvo `--apply`.
- Solo avalúos concluidos (`BBloqueado` y `DFechaConclusion`); uno que nunca se concluyó no tiene guarda y no se toca.
- Nunca sin un aviso enviado al menos treinta días antes: un correo que falló no cuenta y se reintenta al día siguiente.
- Idempotente: un aviso por avalúo; un avalúo suprimido no se vuelve a revisar; una corrida interrumpida sigue al día siguiente. Una referencia que el código no conoce hace fallar la transacción y el avalúo queda como estaba («No se pudieron suprimir»).
- Por lotes: a lo más 50 acciones por corrida (`--lote=N`); lo demás, al día siguiente.
- Los respaldos de la base y las versiones anteriores de S3 se van con sus ciclos de vida; al restaurar un respaldo se vuelve a correr la guarda (RESPALDOS.md).

Historial de folios de una cuenta (para atender aclaraciones):

```sql
select "SFolio", "DFechaConclusion", "IdTipoInmueble", "DFechaSupresion"
from devpware_avaluos where "IdOrganizacion" = $1 and "DFechaSupresion" is not null order by "DFechaConclusion";
```

## Bitácora de avisos por correo

`devpware_avisos_correo` (matriz 3.4): cada aviso de baja, inactividad, inactivación, suspensión, terminación, reactivación y vencimiento de la guarda, con fecha de envío, destinatario, asunto, el texto tal como se envió, la versión de la redacción (`ACCOUNT_NOTICE_VERSION`, hoy `2026-12-12`), a qué se refiere (`SEntidad`, `SIdentificadorEntidad`) y si salió o el error. Solo se insertan renglones; una prueba revisa que ningún código los modifique o borre. Al cambiar un texto de `account-notice.ts`, cambiar también la versión.

```sql
select "DFechaEnvio", "STipo", "SVersion", "SDestinatario", "BEnviado", "SError"
from devpware_avisos_correo order by "DFechaEnvio" desc limit 50;
```

## Pendientes y preguntas al cliente

- El correo de atención de los Términos 1.1: la app usa `EMAIL_REPLY_TO`.
- El plazo de bloqueo de los datos de una cuenta dada de baja (prescripción): hoy diez años, por confirmar con el abogado; la supresión al terminar el bloqueo la hace una persona.
- La entrega de reportes a una cuenta suspendida la hace una persona (no hay descarga para una cuenta sin acceso).
- «Solo descarga» de una cuenta terminada se implementa como acceso de solo consulta y descarga (permisos de ver, exportar e imprimir).
- La regla de ciclo de vida de versiones no actuales en S3 la configura una persona.
