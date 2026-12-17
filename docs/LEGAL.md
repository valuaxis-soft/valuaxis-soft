# Documentos legales, aceptaciones y consentimientos

Los documentos del abogado (We Law: versión 1 del 15 nov 2026, versión 2 del 9 dic 2026, versión 3 de tres documentos, recibida el 16 dic y fechada el 17 dic 2026) y lo que la plataforma hace con ellos, según la «Matriz de implementación» (que no se publica). La investigación fundatoria y la matriz **no** están en el repositorio.

## Documentos

| Clave | Documento | Se acepta |
|---|---|---|
| `terminos` | Términos y condiciones de uso | Casilla T |
| `licencia` | Licencia de uso del software (capítulo 17 de los Términos) | Casilla T, en el mismo acto |
| `politicas-comerciales` | Políticas comerciales | Casilla T |
| `anexo-ia` | Anexo de inteligencia artificial y uso de comparables | Casilla T |
| `privacidad-simplificado` | Aviso de privacidad simplificado (Parte I y textos de las casillas, Parte II) | Casilla 1, mostrado completo en el registro |
| `privacidad-integral` | Aviso de privacidad integral | Casilla 1, por enlace desde el simplificado |
| `informacion-disociada` | Política de información disociada | No se acepta; solo se publica |

- **Fuente:** `docs/legal/<clave>.md` es el texto más reciente de We Law de cada documento, el que se publica: hoy la **versión 3, del 17 de diciembre de 2026**, de `terminos`, `licencia` y `anexo-ia`, y la **versión 2, del 9 de diciembre de 2026**, de los otros cuatro (no cambiaron y no tienen versión 3). Es el texto literal del PDF (sin portada, encabezados, pies ni números de página) en markdown, con un encabezado `---` (documento, título, versión, fecha); las tablas (estados de la Cuenta en los Términos, prueba gratuita en las Políticas comerciales y las tres del aviso integral) son tablas de markdown, y los títulos de los incisos («**1.1 Proveedor.**») van en negritas, como en la versión 1. Las versiones anteriores se guardan sin cambios en `docs/legal/v<n>/` (`docs/legal/v1/`: los borradores del 15 nov 2026; `docs/legal/v2/`: la versión 2 de los tres documentos que cambiaron en la 3). La versión de cada documento la dice su encabezado (`version:`), no la carpeta. Una prueba revisa que `docs/legal/v1/` sea, palabra por palabra, lo que siembra la migración 064; otra, que la versión 2 tenga sus siete documentos (en `docs/legal/v2/` o, si no cambió, en `docs/legal/`), fecha 2026-12-09 y ningún espacio en blanco; otra, que solo esos tres tengan versión 3, con fecha 2026-12-17.
- **Diferencias de la versión 2 con el PDF:** solo una corrección de We Law del 12 dic 2026: el proveedor de mensajería SMS es estadounidense, no mexicano. Dice «proveedor estadounidense de mensajería SMS» donde el PDF del 9 dic dice «proveedor mexicano de mensajería SMS» (Licencia 17.7, punto 4; aviso integral 6.1 y su tabla de terceros, cuyo renglón dice además «Fuera de México» en lugar de «México»; aviso simplificado). Todo lo demás es el PDF palabra por palabra (se cotejó contra el texto extraído del PDF).
- **Versión 3 (PDF de We Law recibido el 16 dic 2026):** el PDF trae los siete documentos, pero solo cambian tres; los otros cuatro son, palabra por palabra, la versión 2 y no llevan versión nueva. Lo que cambia:
  - **Términos:** 1.3, puntos 1 y 2 (la plataforma incluye dos tablas de referencia editables: estado de conservación Ross-Heidecke y tasas de capitalización «Bravo Armejo»; el usuario las usa, las modifica o las sustituye); 4.2 («el Reporte que la lleva no tiene validez oficial»); conductas prohibidas, punto 2 («como si tuviera validez oficial»); 10.1 (el encabezado del Reporte lleva la fecha en que se genera y no puede salir con una fecha anterior a la de ese día).
  - **Licencia (17.7):** «Solo incluye las tablas de referencia editables de estado de conservación y de tasas de capitalización que describe la sección 1.3, punto 2, cuyas fuentes se citan en la página «Avisos de terceros».»
  - **Anexo de IA:** 1.2, punto 1, y 4.5 (las tablas de referencia editables no son una propuesta de la plataforma ni de la IA).
  - **Fecha:** el PDF sigue diciendo «Versión 9 de diciembre de 2026», pero es un texto nuevo; por decisión del operador la fecha es la del día en que se actualiza en la plataforma: `version: 3`, `fecha: 2026-12-17`.
  - **Diferencias deliberadas con el PDF (dos):** (1) Licencia 17.7, punto 4: se conserva «proveedor estadounidense de mensajería SMS» (corrección de We Law del 12 dic 2026) donde el PDF nuevo volvió a decir «mexicano». (2) Términos 1.3, punto 2: el PDF dice «(DATO PENDIENTE: Álvaro confirma el nombre completo del autor y la fuente de la tabla «Bravo Armejo»)»; ese paréntesis se sustituyó por el espacio en blanco «(______)». Se cotejó palabra por palabra contra el texto del PDF (sin encabezados, pies ni números de página; la tabla de estados de la Cuenta, como bolsa de palabras): no hay otra diferencia.
  - **Pendiente:** el autor y la fuente de la tabla «Bravo Armejo», que confirma Álvaro. Mientras falten, **los Términos v3 no se pueden publicar** (`pnpm legal:publish` rechaza el «______») y «Avisos de terceros» la cita sin autor ni edición (no se inventa). Al llegar: se escribe el dato en el paréntesis de `docs/legal/terminos.md` y en `BRAVO_ARMEJO_TABLE_SOURCE` (`third-party-notices.ts`), las dos a la vez (hay prueba). La Ross-Heidecke se cita como «Método de depreciación de Ross y Heidecke, de uso común en valuación», sin datos bibliográficos que no estén verificados.
  - **Sin nueva aceptación:** el operador y el cliente decidieron que estos cambios son aclaraciones que no tocan derechos ni obligaciones: se publican con `--sin-nueva-aceptacion`, sin el aviso de 30 días y sin pedir que se acepten de nuevo. La Licencia y el Anexo de IA pueden publicarse ya; los Términos, cuando se llene el dato.
- **Una versión nueva de We Law:** antes de copiarla, la versión vigente de `docs/legal/<clave>.md` se mueve tal cual a `docs/legal/v<n>/`; luego se escribe la nueva con el mismo modelo y se ajusta la prueba de la versión.
- **Almacén:** `devpware_documentos_legales` (migración 064). Cada versión es una fila con el texto íntegro y su SHA-256; **nunca se cambia ni se borra** (CCom art. 49; Términos 15.2): una corrección es otra versión. `BPublicable` distingue la versión liberada por el abogado de un borrador. `BRequiereAceptacion` dice si quien aceptó una versión anterior debe aceptar esta (Términos 15.2: solo los cambios que afectan sus derechos u obligaciones).
- **Borradores:** la migración 064 siembra la versión 1 de cada documento **sin publicar**, con espacios en blanco («______»): domicilio, correos, teléfono y WhatsApp, sitio web, banco, CLABE, titular y plazo de abono. En pantalla se ven marcados. La versión 2 ya no se siembra con migración: la publica una persona (abajo).
- **En pantalla** los párrafos y las listas van **justificados** (Álvaro, 4 dic 2026); los títulos y las celdas de las tablas, alineados a la izquierda (`legal-text.tsx`).
- **Llenado de los espacios en blanco** (`legal-blanks.ts`, `pnpm legal:fill --datos <archivo.json>`): cada «______» se reconoce por las palabras que lo preceden y se llena con el dato del Proveedor; nada más del texto cambia (hay prueba). Sirvió para los borradores de la versión 1; **la versión 2 llegó con todos los datos escritos por We Law y no tiene ningún espacio en blanco** (hay prueba), así que para ella no hace falta.

  | Llave | Dato | Versión 2 (9 dic 2026) |
  |---|---|---|
  | `domicilio` | Domicilio | Lo escribió We Law (Términos 1.1, aviso integral 1, aviso simplificado, información disociada) |
  | `sitio` | Sitio web | Lo escribió We Law: `valuaxissoft.com` |
  | `correoAtencion` | Correo electrónico de atención | Lo escribió We Law: `contacto@valuaxissoft.com` |
  | `correoPrivacidad` | Correo para privacidad y derechos ARCO | Lo escribió We Law: el mismo `contacto@valuaxissoft.com` («Mi cuenta» → «Privacidad» lo lee del aviso integral vigente) |
  | `telefono` | Teléfono y WhatsApp de atención | Lo escribió We Law |
  | `banco`, `clabe`, `titular`, `plazoAbono` | Pago por transferencia o depósito | Ya no aplican: en la versión 2 las Políticas comerciales solo admiten pago con Stripe |
- **Versión vigente:** la publicada más reciente. Mientras un documento nunca se ha publicado (regla 1 de la matriz: nada se publica hasta que el abogado lo libere, salvo los avisos de privacidad, que deben estar disponibles desde que se recaban datos):
  - **Avisos de privacidad** (`privacidad-simplificado`, `privacidad-integral`): su borrador más reciente se muestra **marcado como borrador** (aviso arriba del texto, «borrador» junto a cada enlace, `noindex`). El simplificado aparece completo en el registro.
  - **Todos los demás** (`terminos`, `licencia`, `politicas-comerciales`, `anexo-ia`, `informacion-disociada`): su página dice **«Se publicará próximamente»**, sin nada del texto, tanto en `/legal/<clave>` como en `/legal/<clave>/v/<n>`. Los enlaces del pie y los cuatro de la casilla T abren esa página hasta que se publiquen (`canShowDraftPublicly`, `legal-documents.ts`).
  - En cuanto un documento tiene una versión publicada, sus borradores ya no se muestran.

### Páginas

- `/legal/<clave>`: la versión vigente, con su número, su fecha de actualización, la huella SHA-256 y la lista de versiones publicadas.
- `/legal/<clave>/v/<n>`: la versión publicada `n` (las anteriores siguen disponibles). Un borrador solo mientras el documento no tiene ninguna publicada, y solo de los avisos de privacidad; los demás dicen «Se publicará próximamente».
- `/legal/avisos-de-terceros`: atribuciones y licencias (`src/features/legal/third-party-notices.ts`).
- El pie de **todas** las pantallas (la página pública, los documentos, las de acceso y las privadas) enlaza, a un clic, Términos y condiciones, Licencia de uso, Políticas comerciales, Anexo de IA, Aviso de privacidad, Información disociada y Avisos de terceros (`legal-links.ts`). En las privadas lo dibuja `PrivateFooter` (`src/app/(private)/layout.tsx`) junto con el correo, el WhatsApp y el horario de soporte; en los editores (`/workspace` y la plantilla), cuyo marco mide una pantalla, va como una línea discreta al fondo.

## Registro (matriz 1.1 y 2)

«Crear cuenta» pide nombre, apellidos, correo, teléfono, **RFC, estado y municipio** (obligatorios, matriz v2 1.1; el RFC de persona física, 13 caracteres, o moral, 12, con fecha válida y nunca el genérico; el estado de la lista de las 32 entidades), cédula profesional (si la tiene), especialidad, organización (no, si llega desde la invitación de un despacho) y contraseña. Debajo, el **aviso simplificado, Parte I, completo** (el borrador marcado, mientras no se publique) (en un recuadro con desplazamiento, con su versión y el enlace al integral), y las casillas, todas **sin marcar** al cargar y cada una por separado:

1. «Declaro que soy mayor de edad.» (Términos 4.1; texto de pantalla, versión 1).
2. **Casilla 1**: el texto literal de la Parte II, casilla 1, de la versión mostrada, con enlace al aviso integral.
3. **Casilla T**: «He leído y acepto los Términos y condiciones de uso de Valuaxis Soft, que incluyen la Licencia de uso del software, las Políticas comerciales y el Anexo de inteligencia artificial y uso de comparables.», literal de la matriz v2 (9 dic 2026), con los cuatro enlaces. Texto de pantalla, **versión 2** (`SCREEN_TEXTS_VERSION`; la versión 1 no decía «de Valuaxis Soft»).
4. **Casillas 2, 3 y 4** (opcionales, en un recuadro aparte): los textos literales de la Parte II.

«Crear cuenta» y «Continuar con Google» se activan solo con la edad, la casilla 1 y la casilla T; pulsar uno es el acto de aceptación. Mientras un documento de la casilla T no está publicado, su enlace abre «Se publicará próximamente» y la aceptación se registra con esa versión como borrador (`publicable: false`). Si una versión cambió mientras se llenaba el formulario, se rechaza y se pide revisar la nueva. Con Google, las casillas y el perfil viajan con la solicitud OAuth (`devpware_solicitudes_oauth.JRegistro`) y se registran al crearse la cuenta. Entrar con Google desde «Iniciar sesión» sin cuenta previa no registra aceptación: esa cuenta pasa por `/aceptar-documentos` en cuanto la aceptación sea obligatoria.

El registro siempre pide las casillas 1 y T, haya o no documentos publicados: no bloquea a nadie y deja la constancia. Lo que cambia con la publicación es solo si las cuentas que no aceptaron las versiones publicadas quedan detenidas (abajo).

El teléfono se guarda en `devpware_usuarios.STelefono` (sin verificar) y la cédula y la especialidad en `devpware_usuarios.JPerfilProfesional` (migración 064).

## Bitácora (matriz 3.2 y 2.1)

`devpware_bitacora_consentimientos`, un renglón por aceptación o cambio de casilla:

| Campo | Contenido |
|---|---|
| `SEvento` | `ALTA`, `ACEPTACION_USUARIO_PREVIO`, `NUEVA_ACEPTACION` o `CAMBIO_CASILLAS` |
| `IdUsuario`, `SCorreo` | La cuenta y su correo en ese momento |
| `SMetodo` | `LOCAL` (correo y contraseña), `GOOGLE` o `CUENTA` (con sesión) |
| `JDocumentos` | Cada documento con su versión, si estaba publicado o era borrador, su SHA-256 y su id; más `textos-de-pantalla` (casilla T y edad) |
| `JCasillas` | Todas las casillas, marcadas y no: `privacidad`, `terminos`, `mayorDeEdad`, `comercial`, `boletin`, `estadistica` |
| `JFormulario` | En el alta: nombre, apellidos, correo, teléfono, cédula, especialidad y organización (nunca la contraseña) |
| `DFechaEvento`, `SZonaHoraria` | Reloj de la base de datos, con su zona horaria |
| `SDireccionIP`, `SAgenteUsuario` | IP y navegador del acto |
| `SCookieSesionHash` | SHA-256 de la cookie de la sesión de registro (`valuaxis_registro`, 1 h, solo en `/registro`) o, con sesión, de `valuaxis_session` (la misma huella que `devpware_sesiones.STokenHash`) |

- **Solo se agrega.** El código no actualiza ni borra renglones de la bitácora ni de las versiones; una prueba lo revisa. No tiene llave foránea a la cuenta, para que ninguna baja la arrastre.
- **Conservación: diez años** (CCom art. 49; aviso integral 8.3, punto 2). Ningún proceso la depura; si algún día se depura, solo lo que pase de diez años.
- **Sello NOM-151:** apagado (matriz 3.2, regla 4).
- Una aceptación con borradores (`publicable: false`) **no** cuenta como aceptación de una versión publicada.

## Cuentas previas y cambios (matriz 1.2 y 3.1)

Con `LEGAL_ACCEPTANCE_REQUIRED=true`, `requireSession` revisa en cada página privada si la cuenta debe algo: por cada documento de la casilla 1 y de la casilla T, la versión publicada más reciente que pide aceptación. Si no la aceptó (ni una posterior), la página lleva a `/aceptar-documentos`: el aviso simplificado completo, la lista de lo que cambió, la casilla 1, la casilla T y, si nunca la declaró, la edad. No llega a ninguna otra página interna sin aceptar; siempre puede cerrar sesión. Las casillas 2 a 4 no se piden ahí: se quedan como estaban. Aceptar registra `ACEPTACION_USUARIO_PREVIO` (primera vez) o `NUEVA_ACEPTACION`.

Con la variable apagada (por omisión) nadie queda detenido, aunque haya documentos publicados.

Las rutas de API no revisan la aceptación (solo las páginas): una cuenta detenida no tiene pantallas para usarlas.

## «Mi cuenta» → «Privacidad» (matriz 1.10)

- Casillas 2, 3 y 4 con sus textos literales: marcarlas o desmarcarlas aplica en ese momento y deja un renglón `CAMBIO_CASILLAS` con todas las casillas. Hoy la plataforma no envía información comercial ni boletín ni arma estadísticas; cuando lo haga, debe leer `getOptionalConsents` en el momento del envío.
- Cada aceptación y cambio con su fecha (hora del centro de México) y las versiones, cada una con su enlace.
- Derechos ARCO: el correo sale del aviso integral vigente (sección 1); mientras tenga el espacio en blanco dice «se publicará con el aviso de privacidad».
- Cookies técnicas (`COOKIE_INVENTORY`): `valuaxis_session` (8 h desde la última actividad, hasta 7 días), `valuaxis_oauth` (10 min, solo al entrar con Google), `valuaxis_registro` (1 h, solo al crear la cuenta) y `valuaxis_cookies` (180 días: recuerda si se aceptaron o rechazaron las de medición). Las de medición de campañas (`CAMPAIGN_COOKIE_INVENTORY`: `_fbp`/`_fbc` de Meta, `_ga`/`_ga_<id>` y `_gcl_au` de Google) solo existen después de «Aceptar»; ver la sección siguiente. La sección muestra las dos listas y el botón «Preferencias de cookies».
- Lo que se guarda en el navegador además de las cookies: `BROWSER_STORAGE_INVENTORY` (`privacy-facts.ts`). El borrador del editor (30 nov 2026) va en `sessionStorage`, dura lo que la pestaña; igual `valuaxis:candado` (1 dic 2026), un identificador de la pestaña sin datos del avalúo. El aviso integral, 9.1, solo nombra cookies técnicas de sesión: pendiente que el abogado decida si menciona este almacenamiento (el de preferencias de pantalla ya existía).

## Conclusión, reporte y exportación (matriz 1.6 y 1.7, versión del 9 dic 2026)

- **Cierre definitivo (Términos 10.1):** un avalúo concluido no se reabre, no se edita, no se usa para otro bien y su folio no se reutiliza. Se quitaron el botón «Reabrir», la ruta `POST /api/avaluos/[id]/reopen`, el servicio y el permiso `reopenValuations` (la fila `AVALUO_REABRIR` del catálogo queda en la base, sin uso). Los avalúos reabiertos antes conservan sus versiones y su historial.
- **±30 % (Anexo de IA 4.4, Términos 12.1):** el intento de concluir con un valor adoptado fuera del rango se rechaza y queda en la auditoría como `VALUATION_CONCLUDE` con resultado `RECHAZADO` ([MOTOR-CALCULO.md](MOTOR-CALCULO.md)).
- **Aviso al exportar (Términos 10.1 y 10.3):** texto literal en `dictamen/export-notice.tsx`, fijo en las pantallas de exportación y en un diálogo antes de cada exportación ([VALUATION_SECTIONS.md](VALUATION_SECTIONS.md)).
- **Leyenda de No Acreditado (Términos 4.2):** texto íntegro en `accreditation-notice.ts`, en la vista previa, en cada documento y en pantalla, sin forma de quitarla ([ACREDITACION.md](ACREDITACION.md)).
- **Leyenda de herramientas e IA (Anexo de IA 6):** opcional, con «para localizar comparables».
- **Regla de impresión 8:** un dictamen concluido antes del 12 dic 2026 se sigue imprimiendo con los textos con que se concluyó (`print-version.ts`).
- **Firmante, firma y logotipo:** se imprimen nombre, cédula y especialidad sobre una línea en blanco para firmar a mano; no se guarda ni se imprime imagen de firma; sin logotipo cargado el reporte sale sin logotipo (nunca el de Valuaxis). Hay prueba (`tests/report-closure-legal-v2.test.tsx`).

## Cookies y píxeles de medición (aviso integral 9.1, matriz 1.10)

Desde el 12 dic 2026 (versión 2 de los documentos). El aviso integral, 9.1, distingue las cookies técnicas (sin consentimiento) de las **cookies y píxeles de medición de campañas**: el píxel de Meta y las etiquetas de Google, que registran la visita a las páginas y los eventos estándar de registro completado, inicio de pago y pago completado, y **solo se activan si el usuario los acepta** en el aviso de cookies de su primera visita; puede rechazarlos o cambiar su elección en cualquier momento desde «Preferencias de cookies» del pie de página, y rechazarlos no afecta el uso de la plataforma.

- **Banner** (`src/features/legal/components/cookie-consent.tsx`, en el layout raíz): un título, una frase que remite al aviso integral 9.1 y los botones «Rechazar» y «Aceptar» con el mismo tamaño, color y peso (misma clase; hay prueba). No es modal: la página se usa igual mientras no se elige. Aparece en la primera visita en todas las páginas, públicas y de la app, **menos los documentos impresos** (dictamen, memoria de cálculo y vista previa en segunda ventana), que no cargan nada externo, y nunca se imprime. La entrada es CSS (`motion-safe:`); con movimiento reducido aparece quieto.
- **Sin identificadores no hay nada que aceptar:** sin `META_PIXEL_ID` ni `GOOGLE_TAG_ID` (OPERACION.md, sección 25) no se muestra el banner, no aparece «Preferencias de cookies» y la CSP no cambia. Así está hoy, hasta que el dueño de la cuenta entregue los identificadores.
- **La elección** se guarda en la cookie propia `valuaxis_cookies` (`aceptadas` o `rechazadas`, 180 días, `SameSite=Lax`, `Secure` en producción). «Preferencias de cookies» está en el pie del sitio público y de las páginas de acceso, y en «Mi cuenta» → «Privacidad»; vuelve a abrir el banner con la elección actual.
- **Nada sale antes de «Aceptar»:** el código que escribe los scripts de Meta y Google en la página (`src/features/legal/campaign-tags.ts`) es el único que los nombra (hay prueba que lo revisa en todo `src/`) y vuelve a leer la cookie antes de cargarlos. Sin «Aceptar» no se inserta ningún script ni se hace ninguna llamada; los eventos que ocurran sin aceptar se descartan.
- **Al rechazar** después de haber aceptado se borran las cookies de Meta y Google del sitio y la página se recarga, porque un script cargado no se puede descargar. Al aceptar en una página que se sirvió después de un «Rechazar» también se recarga, porque su CSP no tenía los orígenes.
- **Qué se mide:** la visita a cada página (PageView / `page_view`, la dirección sin su consulta) y tres eventos estándar: registro completado (`CompleteRegistration` / `sign_up`: al crear la cuenta con correo o con Google), inicio de pago (`InitiateCheckout` / `begin_checkout`: al pulsar el pago con tarjeta o una suscripción en «Plan y facturación») y pago completado (`Purchase` / `purchase`: cuando Stripe confirma la compra o la suscripción al volver). Los eventos de pago van con moneda MXN y sin monto. Los eventos automáticos de Meta (clics, metadatos) van apagados (`autoConfig`), y una página cuya dirección lleva un secreto o una referencia (`token`, `invitacion`, `session_id`, `code`, `state`) no carga nada ni reporta su visita, porque el píxel envía la dirección completa.
- Meta y Google están en la tabla de terceros del aviso integral (6.1, «Medición de campañas», fuera de México).

## Tutoriales y YouTube (15 dic 2026)

«Tutoriales» (`/tutoriales`) lista los videos oficiales del canal de YouTube del Proveedor (`src/features/tutorials/tutorial-catalog.ts`; para agregar, renombrar o cambiar un video se edita `TUTORIALS` ahí y nada más: id del video, número, título, duración, tema y una línea de descripción; los temas son `TUTORIAL_TOPICS`). Cada video tiene «Ver en YouTube», un enlace que abre YouTube en otra pestaña: la Plataforma no envía ni carga nada, igual que cualquier enlace a un sitio externo.

**El reproductor dentro de la página está apagado** (`TUTORIALS_EMBED_ENABLED`, por omisión `false`) porque los documentos vigentes (versión 2, 9 dic 2026) no lo cubren:

- Aviso integral **6.1** (tabla de terceros): nombra a Google solo por «Google Maps», «inicio de sesión» y «etiquetas de Google» (medición de campañas). YouTube no aparece.
- Aviso integral **6.3**: «Valuaxis Soft no transfiere datos personales a terceros distintos de los proveedores de la sección 6.1».
- Aviso integral **9.1**: «La Plataforma utiliza dos tipos de cookies y tecnologías similares» (técnicas y de medición de campañas). El reproductor de YouTube, aun en su dominio de privacidad mejorada, recibe la IP y los datos del navegador de quien lo reproduce y puede guardar datos en el almacenamiento del navegador bajo su propio dominio: un tercer caso que el aviso no describe.
- Términos **1.5** («Servicios de terceros integrados»): solo Google Maps y OpenStreetMap.
- Aviso simplificado, sección 4, último párrafo: la misma lista de terceros, sin YouTube.

Para encenderlo hace falta, en este orden: (1) que We Law agregue YouTube a esos textos; (2) copiar la versión nueva a `docs/legal/` y publicarla (`pnpm legal:publish`); (3) agregar a `third-party-notices.ts` la entrada «YouTube» (uso: «Reproductor de los tutoriales en video, solo cuando el Usuario pulsa "Ver aquí"»; aviso: sujeto a los Términos del Servicio de YouTube y a la Política de Privacidad de Google; `https://www.youtube.com/t/terms`) y ajustar la prueba de `tests/tutorials.test.tsx` que hoy exige que no esté; (4) `TUTORIALS_EMBED_ENABLED=true` en `production.env` y reiniciar ([OPERACION.md](OPERACION.md) §27). El diseño ya es de «clic para cargar»: nada sale a YouTube antes de «Ver aquí», y el aviso previo está en pantalla ([SECURITY.md](SECURITY.md)).

## Plantillas base y plantillas del usuario (matriz 1.5 bis)

Términos 1.3 y 1.6; Licencia 17.3 y 17.6. Detalle en [VALUATION_SECTIONS.md](VALUATION_SECTIONS.md#plantillas-base-del-proveedor).

- Dos plantillas base: «Terreno urbano con construcción» y «Equipo y maquinaria» (`base-templates.ts`). Son solo estructura: secciones, bloques, subbloques, conceptos y columnas y su orden, sin información, imágenes, valores ni datos (`base-template-document.ts`, que vacía todo lo que traiga). Las elabora Álvaro; mientras tanto son la estructura del sistema vacía.
- Al crear un avalúo, «¿Con qué plantilla empiezas?» ofrece las dos y, si las hay, las del usuario, con el texto literal «Esta plantilla es solo una estructura para empezar. Adáptela y capture en ella su propia información.» Lo que se crea es un avalúo como cualquiera: todo se cambia, se quita o se agrega.
- Plantillas del usuario: con o sin datos, a su elección («Guardar como plantilla»); sin datos no conservan ninguno del avalúo de origen; son de su organización y no se ven ni se usan desde otra cuenta (404 / `TEMPLATE_MISSING`).
- Prueba: `tests/base-templates.test.ts` y la última prueba de `tests/integration/valuation-templates.integration.ts`.

## Publicar (lo hace una persona)

Ver [OPERACION.md](OPERACION.md) §19. En resumen:

1. We Law libera la versión publicable de cada documento: la versión 2 (9 dic 2026) ya está publicada; la versión 3 de `licencia` y `anexo-ia` está lista en `docs/legal/<clave>.md`, y la de `terminos` espera el dato de «Bravo Armejo» (arriba, «Versión 3»).
2. Simulación con `pnpm legal:publish <clave> docs/legal/<clave>.md` (en el servidor, dentro del contenedor y con el archivo copiado, OPERACION §19): dice la fecha, la huella, si quedan espacios en blanco y **con qué número se guardará**. La base numera las versiones publicadas en orden (1, 2, …) sin contar los borradores: como ninguna se ha publicado, la versión 2 de We Law se guarda como la **versión 1 publicada** de la plataforma (la página la muestra así; el borrador sembrado sigue en la base sin cambios y no cuenta como publicado).
3. `pnpm legal:publish <clave> <archivo> --apply`. El script rechaza un texto con «______». Primero los dos avisos de privacidad (se publican desde que se recaban datos), los demás cuando la plataforma ya hace lo que describen (regla 1 de la matriz).
4. Con los seis documentos de la aceptación publicados, `LEGAL_ACCEPTANCE_REQUIRED=true` y recrear la app: cada cuenta previa los acepta en su siguiente acceso.
5. Un cambio posterior: nueva versión con `pnpm legal:publish`; con `--sin-nueva-aceptacion` si no toca derechos ni obligaciones (así va la versión 3: `licencia`, `anexo-ia` y, ya con el dato, `terminos`). Los avisos por correo de los cambios (Términos 15.2, aviso integral 9.2) todavía no son automáticos: se mandan a mano.
