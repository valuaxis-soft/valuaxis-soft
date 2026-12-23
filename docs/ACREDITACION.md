# Acreditación profesional

Cualquier persona se registra y hace avalúos. Quien no ha acreditado su cédula profesional es **no acreditado**: sus dictámenes y memorias de cálculo imprimen el aviso «Aviso: Documento sin validez oficial.». Requisito del cliente acordado con su abogado (28 oct 2026); el texto es el de los Términos, sección 4.2 (9 dic 2026).

**Acreditación por grado (11 nov 2026, WA-03).** El aviso solo se quita si la constancia acredita una **especialidad, maestría o doctorado en valuación**, de cualquier tipo (inmobiliaria, industrial, maquinaria y equipo, agropecuaria…). Con licenciatura o ingeniería, o con un posgrado de otra área, el aviso sigue. La SEP no se puede consultar (captcha), así que el revisor registra el nivel y el programa al aprobar.

## Estados

| Estado | Significa | ¿Imprime el aviso? |
|---|---|---|
| `NO_ACREDITADO` | No ha subido nada (no tiene fila) | Sí |
| `EN_REVISION` | Subió una constancia válida de la SEP y falta que un administrador la coteje | Sí |
| `ACREDITADO` | Cotejada, con especialidad, maestría o doctorado en valuación. Es permanente: no se puede volver a subir | No |
| `RECHAZADO` | Un administrador la rechazó o revocó; puede volver a subirla | Sí |

Todo vive en `devpware_acreditaciones_usuarios` (migración 054), una fila por usuario. `devpware_usuarios` no cambia. La migración 057 agrega, nulas, `SNivelAcademico` (`LICENCIATURA`, `ESPECIALIDAD`, `MAESTRIA` o `DOCTORADO`), `SProgramaAcademico` (el nombre como lo dice la constancia) y `BProgramaValuacion`.

### Cuentas acreditadas antes de la regla

Las cuentas que ya estaban `ACREDITADO` no tienen nivel registrado: quedan **«pendiente de confirmar nivel»** (`levelPending` en `estado`). **No cambian de estado y no vuelven a imprimir el aviso**: siguen como estaban hasta que el revisor confirme su nivel. Qué hacer con las que resulten de licenciatura o ingeniería lo decide el cliente (está pendiente); mientras, `confirmar-nivel` no las toca y solo lo dice, y revocarlas es una decisión aparte con `revocar`.

## Cómo se acredita

1. En **Mi cuenta** (`/cuenta`, menú del usuario → "Mi cuenta y acreditación") el usuario sube su **Constancia de Situación Profesional** en PDF o una imagen (JPG, PNG o WebP) de su código QR. Hasta 10 MB, 10 intentos por hora.
2. El servidor lee el QR sin servicios externos: una imagen con `sharp` y `jsqr` (Apache-2.0); un PDF no se dibuja, se buscan en su primera página las imágenes que incrusta (ahí va el QR) y los enlaces. Si el PDF trae el QR dibujado con vectores, se le pide la imagen del QR.
3. Solo se acepta `https://cedulaprofesional.sep.gob.mx/cedula-profesional/validar-folio?curp=<CURP>&id=<folio>`: https, ese host exacto (no `cedulaprofesional.sep.gob.mx.evil.com` ni subdominios), sin puerto ni usuario, esa ruta exacta, una CURP con formato válido y un folio numérico. Lo demás se rechaza con un mensaje y no cambia el estado.
4. Validación automática con la SEP: **no disponible** (ver abajo). La solicitud queda `EN_REVISION`, se avisa por correo al operador (ver «Revisión desde el panel del operador») y la pantalla le dice al usuario que la revisión toma normalmente unas horas y como máximo 24 horas hábiles, y que mientras tanto puede hacer avalúos con normalidad (sus documentos llevan el aviso hasta que se apruebe). Lo mismo dice antes de subirla y en el aviso que aparece al subirla.
5. Si algún día se puede leer la SEP: cédula válida + nombre que coincide (sin acentos ni mayúsculas, en cualquier orden, ignorando "de", "la", "del"…, con una palabra de más o de menos) + grado de especialidad, maestría o doctorado en valuación → `ACREDITADO` al instante. Sin el grado, o con otro, → `EN_REVISION`. Si no coincide → `EN_REVISION`. Además siempre va a revisión una cuenta a la que se le revocó la acreditación.
6. **Una constancia, una cuenta (Álvaro, 5 dic 2026).** Una constancia, y la cédula y la CURP que lleva, solo se reconoce para **la primera cuenta que la subió**, mientras su solicitud siga en pie (`EN_REVISION` o `ACREDITADO`). Si otra cuenta sube la misma CURP, el mismo folio o (cuando la SEP se pueda leer) el mismo número de cédula, se rechaza con 409 «Esta constancia ya está registrada en otra cuenta de Valuaxis Soft…» y no se guarda nada; el intento queda en la auditoría (`ACREDITACION_SOLICITUD`, resultado `RECHAZADO`, motivo `CONSTANCIA_EN_OTRA_CUENTA`). Se revisa antes de consultar la SEP y otra vez, con un candado, justo antes de escribir, para que dos subidas a la vez no se queden las dos. Si la solicitud de la primera cuenta se rechaza o se revoca (por ejemplo, porque no era el titular), la constancia queda libre y el titular la puede subir. Las solicitudes que ya existían con la misma CURP en dos cuentas no cambian: se resuelven a mano.

### La página de la SEP

Revisada el 28 oct 2026 solo con datos inventados (CURP `XEXX010101HNEXXXA4`), nunca con el QR real del cliente. `validar-folio` es una aplicación Angular: el servidor devuelve la misma página vacía sea cual sea el folio, y el navegador pide el resultado a una API (`validarConstanciaByFolio/folio/<folio>`) que exige un token de acceso y un token de **reCAPTCHA v3** en cada consulta. Saltar un captcha no es aceptable, así que no se consulta: `src/features/accreditation/sep-verifier.ts` responde "no disponible". Si la SEP publica una vía abierta, se cambia ese verificador y nada más.

## Privacidad

- **El archivo no se guarda.** Se lee en memoria y se descarta: es un documento personal y para cotejar basta el enlace de la SEP.
- **La CURP no se guarda en claro**, solo su hash (`SCurpHash`): HMAC-SHA256 con `ACCREDITATION_HASH_SECRET` (prefijo `hmac:`) o, si falta, SHA-256 con prefijo fijo (`sha256:`, más débil). Sirve para notar dos cuentas con la misma CURP. **No cambiar el secreto una vez puesto.**
- Se guardan: estado, folio, fecha de solicitud y de verificación, número de cédula y nombre tal como los muestre la SEP (si se pudieran leer), resultado automático, motivo, quién resolvió y el nivel y programa de la constancia.
- **La URL de verificación** (lleva la CURP) se guarda solo mientras está `EN_REVISION`; aprobar o rechazar la borra.

## Revisión desde el panel del operador

Pedido de Álvaro (22 dic 2026): el operador (`OPERATOR_EMAILS`, ver [AUTHORIZATION.md](AUTHORIZATION.md#operador-de-la-plataforma)) resuelve las solicitudes en la plataforma, sin el script.

1. **Aviso por correo.** Cada vez que una solicitud queda `EN_REVISION`, cada correo de `OPERATOR_EMAILS` recibe «Nueva solicitud de acreditación de …» con el nombre y el correo de la persona, la fecha y el enlace a `/operador/usuarios/<id>#acreditacion`. **Nunca lleva la CURP ni el enlace de la SEP**: se abren en la página, con sesión de operador. Si el correo falla, la subida no falla (se registra en el log `[ACCREDITATION_REQUEST_EMAIL]`) y la solicitud aparece igual en la lista.
2. **Encontrarlas.** En `/operador/usuarios`, el recuadro «Acreditación en revisión» cuenta las pendientes y filtra la tabla con la más antigua primero (`?acreditado=revision&orden=solicitud&dir=asc`; también en «Tipo de usuario» y «Ordenar por»). Cada renglón en revisión dice desde cuándo y lleva «Revisar acreditación».
3. **Resolver.** En la página de la persona, la tarjeta «Acreditación profesional» muestra el estado, el folio y la fecha de solicitud y, solo mientras está `EN_REVISION`, «Verificar en la SEP» (otra pestaña) con los pasos: abrir el enlace, comparar el nombre con el de la cuenta y leer el nivel y el programa.
   - **Aprobar** pide el nivel y el programa como los dice la SEP; «El programa es de valuación» se marca solo si el nombre dice «valuación» y el operador lo corrige (como `--valuacion`). Con licenciatura o con un programa de otra área no deja aprobar, lo explica y ofrece usarlo como motivo de rechazo; el servidor también lo rechaza (409).
   - **Rechazar** pide el motivo, que verá la persona: «La constancia no corresponde al titular de la cuenta.», «No se pudo verificar la constancia en la SEP.», «La cédula no es de especialidad, maestría o doctorado en valuación.» o el que escriba.
   - **Revocar** (solo `ACREDITADO`) pide el motivo y confirmación.

Las tres usan la misma función que el script (`resolveAccreditation`): las mismas reglas, se borra el enlace de la SEP, la persona recibe la notificación en la campana y «Resolvió» queda como «Nombre (correo)» del operador. Cada decisión queda además en la auditoría con el operador (`OPERATOR_ACCREDITATION_APPROVE`, `_REJECT`, `_REVOKE`). Ruta: `POST /api/operador/usuarios/<id>/acreditacion` ([ROUTES.md](ROUTES.md)). Confirmar el nivel de las cuentas acreditadas antes de la regla sigue siendo con el script (`confirmar-nivel`).

## Revisión manual con el script

El script sigue disponible (por ejemplo, para resolver desde el servidor), siempre en simulación salvo `--apply`:

```bash
pnpm accreditation:review pendientes                       # correo, nombre, folio y enlace de la SEP de cada solicitud
pnpm accreditation:review estado   <correo>
pnpm accreditation:review aprobar  <correo> --nivel maestria --programa "Maestría en Valuación Inmobiliaria" --por "Brandon" --apply
pnpm accreditation:review rechazar <correo> "<motivo>"  --por "Brandon" --apply
pnpm accreditation:review revocar  <correo> "<motivo>"  --por "Brandon" --apply
pnpm accreditation:review sin-nivel                        # cuentas acreditadas con el nivel pendiente de confirmar
pnpm accreditation:review confirmar-nivel <correo> --nivel especialidad --programa "Especialidad en Valuación Industrial" --por "Brandon" --apply
```

`--nivel` es `licenciatura` (también `ingenieria`), `especialidad`, `maestria` o `doctorado`. `--valuacion si|no` dice si el programa es de valuación; si se omite, se toma de su nombre (que diga «valuación») y la simulación lo muestra para revisarlo. `aprobar` exige nivel y programa y **se niega** con licenciatura o con un programa de otra área: esa solicitud se rechaza con ese motivo. `confirmar-nivel` solo registra un grado que cumple; con uno que no cumple no escribe nada y lo informa.

En el contenedor de producción: `node --import tsx scripts/ops/acreditacion.ts <comando> …`.

Para aprobar: abrir el enlace en un navegador (la SEP muestra el resultado tras su captcha) y comparar el nombre con la cuenta y que la constancia esté «Vigente». La página de la constancia solo muestra folio, nombre, fecha de emisión y estatus, **no el grado** (revisado el 22 dic 2026): el **nivel y el programa** se leen en la consulta pública de cédulas (`https://cedulaprofesional.sep.gob.mx/`, búsqueda por nombre y apellidos), y se registra el más alto en valuación. **Revocar** deja la fila en `RECHAZADO` con `DFechaRevocacion` y el motivo "Revocada: …"; cualquier subida posterior va a revisión. Sin el script, por SQL: `update devpware_acreditaciones_usuarios set "SEstado"='RECHAZADO', "DFechaRevocacion"=now(), "SUrlVerificacion"=null, "SMotivo"='Revocada: …' where "IdUsuario"=…`.

## Quién debe estar acreditado

El **emisor** del avalúo: su usuario responsable (`devpware_avaluos.IdUsuarioResponsable`) o, si no tiene, quien lo creó (`IdUsuarioCreador`). Las firmas de la carátula son texto libre, no cuentas, así que no cuentan. Se consulta al dibujar cada documento: si el emisor se acredita después, los documentos que se vuelvan a generar ya salen sin aviso.

## El aviso

Se imprime si el emisor no está `ACREDITADO`, o si lo está con un grado registrado que no es especialidad, maestría o doctorado en valuación. Una cuenta `ACREDITADO` sin grado registrado (anterior a la regla) no lo imprime, como antes.

Texto exacto de los Términos, sección 4.2 (9 dic 2026), en negritas, negro y enmarcado (`src/features/accreditation/accreditation-notice.ts`):

> **Aviso: Documento sin validez oficial.**
>
> **El presente documento constituye únicamente una estimación u opinión de valor, debido a que no se ha acreditado ante la plataforma una cédula profesional de especialidad, maestría o doctorado en valuación que respalde la facultad de su emisor para realizar avalúos. Por lo tanto, carece de validez oficial y no deberá considerarse como un avalúo certificado ni como una determinación acreditada del valor de mercado del bien sujeto.**

Un dictamen concluido antes de la regla de impresión 8 (`print-version.ts`) se sigue imprimiendo con el texto anterior («AVISO: DOCUMENTO SIN VALIDEZ OFICIAL» y «…una cédula profesional o registro oficial vigente…»): un avalúo concluido se imprime igual que siempre. La vista previa y lo que se concluya desde entonces llevan el texto nuevo.

En pantalla, el editor ya no lleva el aviso fijo arriba del documento (Álvaro, 22 dic 2026: estorbaba para editar; los Términos 4.2 solo lo exigen en la vista previa y el Reporte). Mientras el emisor no esté acreditado, al abrir el editor aparece un recordatorio emergente, una vez por pestaña del navegador, que se cierra solo o con su botón y lleva a «Acreditar mi cédula» (`UnaccreditedEditorReminder`). La vista previa, el dictamen y la memoria siguen con el aviso completo, que no se quita ni se oculta.

No es contenido del avalúo: se agrega al dibujar, así que no se edita ni se oculta. Aparece en:

1. **Portada (carátula)**, debajo de la imagen principal.
2. **Consideraciones previas al avalúo**, debajo del título de la sección. Si el valuador ocultó o borró la sección, se imprime solo su título con el aviso (nada de su contenido).
3. **Conclusión de valor**, debajo del título de la sección; igual si faltara.
4. **Memoria de cálculo**, al inicio.

El PDF del dictamen, el de la memoria, el .zip de entregables y el PDF que se envía por correo se generan abriendo esas mismas páginas, así que lo llevan. En el editor, la vista previa lo muestra; el recordatorio emergente explica por qué, con enlace a `/cuenta#acreditacion`.

## Código

| Qué | Dónde |
|---|---|
| Reglas puras (URL, nombres, decisión) | `src/features/accreditation/accreditation-rules.ts` |
| Texto del aviso y quién emite | `src/features/accreditation/accreditation-notice.ts` |
| Lectura del QR | `src/features/accreditation/qr-reader.ts` |
| Consulta a la SEP (no disponible) | `src/features/accreditation/sep-verifier.ts` |
| Servicio | `src/features/accreditation/accreditation.service.ts` |
| Pantalla y aviso en documentos | `src/features/accreditation/components/` , `src/app/(private)/cuenta/page.tsx` |
| API | `GET, POST /api/cuenta/acreditacion` |
| Revisión manual | `scripts/ops/acreditacion.ts` |
| Revisión del operador (tarjeta, ruta y correo) | `src/features/operator/components/user-accreditation-panel.tsx`, `src/app/api/operador/usuarios/[id]/acreditacion/route.ts`, `src/features/notifications/templates/accreditation-request-notice.ts` |
| Pruebas | `tests/accreditation-rules.test.ts`, `tests/accreditation-notice-render.test.tsx`, `tests/accreditation-request-notice.test.ts`, `tests/integration/accreditation.integration.ts`, `tests/integration/operator-accreditation.integration.ts` |
