# Pruebas

```bash
pnpm test
```

Tipos: `pnpm typecheck` (genera primero los tipos de las rutas de Next; `tsc` solo falla en una copia recién clonada).

Usa `node:test` a través de `tsx --test`, sobre `tests/**/*.test.ts` y `tests/**/*.test.tsx`. No hay framework adicional.

## Pruebas de integración

Corren contra una base PostgreSQL local, nunca contra producción:

```bash
docker compose -f compose.dev.yml up -d   # PostGIS 18, igual que producción
pnpm exec prisma migrate deploy
pnpm test:integration
```

Corre dos archivos a la vez; `TEST_CONCURRENCY=1 pnpm test:integration` los corre de uno en uno (úsalo si varios agentes comparten la base: sin límite llegaron a reiniciarla). Un `--test-concurrency` escrito después del comando no sirve: queda después de los archivos y node lo ignora.

Leen `DATABASE_URL` de `.env` y se niegan a correr si no apunta a `localhost`. Cada prueba crea su propia organización, usuario y avalúo.

## De punta a punta (HTTP)

`tests/e2e/` prueba la app compilada por HTTP: sin sesión, sesiones vencidas o revocadas, CSRF, la matriz de permisos de cada ruta con los cuatro roles, que un despacho no pueda leer, escribir, exportar ni enviar avalúos de otro, y el flujo completo de un avalúo (captura, enfoques, importación, conclusión, reapertura).

```bash
pnpm build
APP_URL=https://valuaxis.e2e.test pnpm start &   # la app rechaza un APP_URL localhost en producción
pnpm test:e2e
```

Crean sus propios despachos y sesiones en la base local. CI corre este paso después de compilar.

`maps-style-nonce.e2e.ts` abre además un navegador (con `E2E_BROWSER` o `CHROMIUM_PATH` apuntando a Chrome o Chromium, y el servidor con `GOOGLE_MAPS_API_KEY`; sin ellos se omite): va de Comparables «Lista» a «Mapa» sin recargar y comprueba que ningún estilo de Google quede bloqueado por la CSP (V7.3-08). Por ejemplo: `E2E_BROWSER="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" pnpm test:e2e`.

`cookie-consent.e2e.ts` abre el sitio en un navegador (mismas condiciones, y el servidor arrancado con `META_PIXEL_ID` y `GOOGLE_TAG_ID` de prueba; sin ellos se omite) y comprueba que antes de «Aceptar» no sale ninguna petición a Meta ni a Google, que «Rechazar» se respeta al recargar, que «Preferencias de cookies» del pie cambia la elección y que con «Aceptar» se cargan el píxel y la etiqueta. Las peticiones a Meta y Google se contestan en la prueba con un script vacío: nunca llegan a ellos.

`tutorials.e2e.ts` abre «Tutoriales» en un navegador (mismas condiciones): la página lista los 14 videos sin una sola petición a otro host, a 1440 y a 390 px; desde el editor, «Tutoriales» del pie abre otra pestaña. Si el servidor arrancó con `TUTORIALS_EMBED_ENABLED=true`, «Ver aquí» monta el iframe de `youtube-nocookie.com` sin que la CSP lo bloquee, el mismo iframe en `/soporte` queda bloqueado y quien llega navegando dentro de la app recibe una carga completa antes de reproducir; apagado, comprueba que no hay «Ver aquí» y que la CSP bloquea el iframe también ahí. Las peticiones a YouTube se contestan en la prueba con una página vacía: nunca llegan a él.

`croquis-generator.e2e.ts` maneja el generador de croquis con el ratón en un navegador (mismas condiciones; la llave puede ser cualquiera): como Google rechaza `localhost`, la página recibe un sustituto de la API de Maps (`google-maps-stub.ts`) y lo demás (componente, panel, servidor e imagen guardada) es lo real. `E2E_SHOTS=<carpeta>` guarda las capturas. No cubre los mosaicos, el arrastre táctil ni los estilos de Google. Desde el 15 dic 2026 comprueba también que ubicar el inmueble no resalta calles por su cuenta: al buscar una ciudad queda el pin solo, al buscar una dirección solo la calle de frente, las pintadas a mano siguen al mover el pin y «Quitar todas» se deshace (la búsqueda y las calles se contestan en la prueba con datos inventados).

`preview-section-in-view.e2e.ts` se desplaza en un navegador por la vista previa de tres secciones unidas («Continuar donde terminó»): el nombre sigue a la que se ve y se olvida al mostrar otra (mismas condiciones, sin llave de Maps).

`formula-cells.e2e.ts` maneja en un navegador las celdas de la tabla de instalaciones especiales de Costos como en Excel (videos 9.2 y 9.3): una fórmula que lee una columna borrada da `#REF!` y ningún valor, y Ctrl+Z lo regresa; «Insertar columna» del clic derecho de una celda; un clic y escribir reemplaza la cifra, doble clic va al final; un valor escrito sobre la fórmula del sistema la ofrece en la barra (mismas condiciones).

`preview-window-sync.e2e.ts` abre la vista previa en su ventana aparte con el editor solo (sin «2 pantallas») y comprueba que lo que se escribe en un concepto llega a la ventana (videos 9.7 y 9.11; mismas condiciones).

`first-visit-navigation.e2e.ts` crea un avalúo desde «Nuevo avalúo» con la plantilla por defecto (video 9.2): el menú de secciones no salta ningún número romano y muestra los mismos que imprime el dictamen; la primera visita a Costos, Mercado venta, Mercado rentas, Métodos, Conclusión e Ingresos no marca «Cambios pendientes» ni guarda; «Vista previa» guarda lo que el editor muestra y, al volver a abrirlo, el menú es el mismo (mismas condiciones). Desde el 15 dic 2026 «ENF. INGRESOS» ya tiene su número al abrir el avalúo y visitarla no renumera nada; una segunda prueba crea otro avalúo, no entra a Ingresos y comprueba que «Vista previa» imprime el capítulo «ENFOQUE DE INGRESOS» con el número del menú.

`conclusion-boxes-polish.e2e.ts` (mismas condiciones, a 1512 px; `E2E_SHOTS=<carpeta>` guarda las capturas): en Rentas, las etiquetas largas de los recuadros se leen en un renglón en el editor y en la vista previa y el marco grueso tiene el mismo color en los dos; la barra de fórmulas de una cifra de «Determinación del valor» de Ingresos lleva el nombre de su renglón; y en Costos un clic seguido de lo que se escribe, sin pausa, deja exactamente lo escrito.

`ai-search-live-confirmation.e2e.ts` (mismas condiciones, y el servidor con «Buscar con IA» encendida: `ANTHROPIC_API_KEY` y `AI_COMPARABLE_SEARCH_ENABLED=true`; apagada, se omite; no llama a la IA: la búsqueda se guarda antes en el historial): en «Buscar con IA» de un avalúo de automóvil, el tipo de bien empieza en «Automóvil»; el anuncio cuya página nadie pudo leer dice «No se pudo confirmar que siga publicado», no se elige ni con «Elegir todos» y se elige al marcar «Lo abrí y sigue publicado»; «Crear ofertas» lo agrega con marca, modelo, año y precio (QA del 4 dic 2026, video 9.10.5). El anuncio guardado trae nombre, agencia y teléfono del anunciante, como los de antes del 12 dic 2026: ni la fila ni la oferta los muestran, solo los datos del bien y el portal (Anexo de IA, secciones 3.1 y 3.3).

`stacked-subbloques.e2e.ts` (mismas condiciones, a 1512 px; `E2E_SHOTS=<carpeta>` guarda las capturas) arrastra en la carátula un subbloque a la izquierda de otro y uno más debajo del corto (video 9.7): el lugar se ve y se resalta durante el arrastre, quedan dos apilados junto al largo y la vista previa los imprime igual.

`link-relations.e2e.ts` (mismas condiciones; `E2E_SHOTS=<carpeta>` guarda las capturas): «Vincular con…» encuentra «Cédula profesional» escrito «cedula» (video 9.7); la fecha vinculada al encabezado lleva el ícono de vínculo y el dato de una firma ofrece la misma «Relación»; y «Vínculo» de «Seleccionar conceptos» vincula por completo dos conceptos a la vez.

`link-search-sem10c.e2e.ts` (mismas condiciones; `E2E_SHOTS=<carpeta>` guarda las capturas, con el prefijo `E2E_SHOT_PREFIX`): «Buscar un valor del avalúo (número)» ofrece una superficie escrita «250.00 m²» en un concepto de tipo Texto, de Info terreno y de la carátula, «sup const» la encuentra y la fórmula lee 250; un concepto eliminado sale al momento de «Usar concepto existente» y de «Buscar valor», «Deshacer» lo regresa a las dos y «Rehacer» lo vuelve a quitar; «frente» lista primero los conceptos que se llaman así; y «Vincular con…» toma el dato del concepto elegido (video 10.4).

`signature-lines.e2e.ts` (mismas condiciones; `E2E_SHOTS=<carpeta>` guarda las capturas): en «Firmas» de la carátula nombra la cédula («Cédula federal»), agrega un dato propio, sube la especialidad y la pone en negritas con el clic derecho (videos 9.6 y 9.7); la vista previa los imprime en ese orden, con los dos puntos después de la cédula y la especialidad en un renglón.

`caratula-cover-sem9.e2e.ts` (mismas condiciones; `E2E_SHOTS=<carpeta>` guarda las capturas): el zoom de «Encuadre en la carátula» sigue al ratón de 100 % a 150 % sin regresarse y el panel no se mueve; el título del bien se imprime como se escribió; «Encabezado del documento» muestra los datos del despacho; una leyenda toma negrita con Ctrl+B y cursiva con el clic derecho y así se imprime; «Datos del despacho» avisa lo que no se ha guardado, guarda al primer clic y el encabezado del avalúo lo lee; y «Diseño del subbloque» explica cuándo sirve la lista de una columna (videos 9.6 y 9.7).

`header-firm-data-dic07.e2e.ts` (mismas condiciones; `E2E_SHOTS=<carpeta>` guarda las capturas, con el prefijo `E2E_SHOT_PREFIX`): «Datos del despacho» se guarda con un RFC inventado y sin RFC; un avalúo nuevo y uno de antes muestran la dirección nueva del despacho; «Encabezado del documento» lista el nombre y el RFC con su «Imprimir» y el RFC oculto sale del encabezado; la dirección y el teléfono vaciados se quedan vacíos, «Usar la del despacho» la regresa, y todo sigue igual al guardar y abrir de nuevo (video 10.1).

`calculo-sem9d.e2e.ts` (mismas condiciones, a 1512 px; `E2E_SHOTS=<carpeta>` guarda las capturas; videos 9.16 y 9.17): en Costos de maquinaria las cifras del cálculo se escriben encima, el cálculo sigue con ellas y vacías vuelven a su fórmula, y una cifra gris de cualquier tabla del cálculo también; los recuadros de una tabla se quitan con su bote y el grupo vacío se reduce a «Agregar recuadro de valores»; una fórmula se guarda solo con su leyenda; «Cifra en letras» no sale del margen; «Alineación» de «Seleccionar conceptos» lleva un concepto a la derecha; «Con sombra» se ve en todos los recuadros; con «Con fondo tenue» el menú del renglón lo dice; un renglón del cálculo se arrastra a otro grupo de recuadros y el «=» toma su cifra; y «Duplicar» de una tabla del cálculo hace una copia propia en la que una columna nueva toma «( X )».

`value-boxes-alignment-dic15.e2e.ts` (mismas condiciones, a 1512 px; `E2E_SHOTS=<carpeta>` guarda las capturas; video del 15 dic 2026) maneja con el ratón los «Recuadros de valores» de «A) Terreno en estudio» de Costos: el grupo de arriba de la tabla tiene los mismos controles que el de debajo (agrega un recuadro arriba y quita solo los de arriba); al arrastrar un renglón salen las zonas, el renglón se une a otro recuadro y vuelve a salir a uno propio; un recuadro solo en su renglón va al centro, regresa a la izquierda y va a la derecha; el marco y el ancho de un grupo no cambian los del otro; «Alineación del recuadro» lo lleva a la derecha y a la izquierda con «Repartir el renglón» y con «Ajustar al contenido», y al centro; «Alineación del texto» pone el contenido a la izquierda y al centro; la «Alineación» de una celda donde el cálculo captura se ve en su campo; y la vista previa imprime lo mismo (lugar, marco de cada grupo y texto). En Mercado rentas repite las dos alineaciones, en el editor y en la vista previa. `boxes-v915.e2e.ts` centra el destino antes de arrastrar: al pie de la ventana el editor se desplazaba durante el arrastre y la prueba fallaba.

`table-page-break-sem10c.e2e.ts` (mismas condiciones; `E2E_SHOTS=<carpeta>` guarda las capturas; video 10.6): una tabla larga que la página parte empieza completa en la página siguiente con «Iniciar en nueva página» (el control «Salto de página» de su barra y el clic derecho), una tabla del cálculo conserva la elección al guardar y volver a abrir, y los recuadros se llaman «Recuadros de valores».

`comparable-table-widths.e2e.ts` (mismas condiciones; `E2E_SHOTS=<carpeta>` guarda las capturas, con el prefijo `E2E_SHOT_PREFIX`; video obs1): a 1920 y a 1366 px la tabla de comparables de un mercado con cinco comparables de características largas cabe sin desplazarse y «Ver ficha» queda a la vista; «Ancho de columna…» abre la ventana de la aplicación (ningún aviso del navegador), rechaza el campo vacío y fija el ancho exacto, que sigue igual al escribir, cambiar de sección, guardar y volver a abrir; «Autoajustar ancho de columna» lo suelta y un Ctrl+Z lo regresa; «Autoajustar todas las columnas» sale en el clic derecho de una celda; «Ajustar al contenido» angosta la tabla; y con una tabla más ancha que la pantalla las acciones de la fila siguen visibles.

`empty-column-width.e2e.ts` (mismas condiciones, a 1512 px; `E2E_SHOTS=<carpeta>` guarda las capturas, con el prefijo `E2E_SHOT_PREFIX`): en un avalúo creado con la plantilla base «Equipo y maquinaria», la columna «Dato» de «Datos Generales» («Ajustar al contenido», con los datos vacíos) mide al menos 160 px y la tabla no llega al ancho de la página; con el primer dato escrito conserva ese espacio; con todas sus celdas llenas mide lo que contiene (angosta con datos cortos, ancha con una dirección), y las tablas al ancho de la página de la sección no cambian.

`integrado-sem10c.e2e.ts` (mismas condiciones; `E2E_SHOTS=<carpeta>` guarda las capturas; videos 10.3–10.6): un concepto nombrado como una superficie en hectáreas ofrece «¿Vincularlo?» con el dato como se ve («00-38-57.50 ha», no el 0.38575 guardado) y «Vincular» lo toma; una tabla con «Iniciar en nueva página» al lado de otra se imprime, con la otra, arriba de la página siguiente de la vista previa.

`calc-rows-delete-sem10b.e2e.ts` (mismas condiciones, a 1512 px; `E2E_SHOTS=<carpeta>` guarda las capturas; video 10.2): en Costos de un terreno con cinco obras en INFO TERRENO, cuatro filas de «Partidas de instalaciones especiales» elegidas por su número se quitan con «Eliminar filas (4)» tras confirmar, todas salen del cálculo y «Deshacer» las regresa; dos se quitan sin preguntar.

`cost-links-sem10c.e2e.ts` (mismas condiciones, a 1512 px; `E2E_SHOTS=<carpeta>` guarda las capturas; video 10.5): la «Tabla configurable» de tipos de INF. CONSTRUCCIÓN entra sola a B); B) y C) ofrecen «Vincular con la tabla…» con una tabla de INFO TERRENO, la muestran vinculada igual que la tabla y se desvinculan con «Deshacer»; las instalaciones agregadas desde Costos y desde la tabla llegan al otro lado y «Deshacer en este cálculo» las quita; y con C) eliminado del dictamen, «Agregar apartado de instalaciones…» lo regresa con el renglón nuevo.

`machinery-conclusion-v917.e2e.ts` (mismas condiciones): en un avalúo de maquinaria con el ejemplo del libro, el resumen de valores muestra 933,000 por costos y 980,000 por mercado (no «Sin calcular»), la ponderación es una opción más de la misma tabla, «Mostrar» y «Concluir con este» guardan la elección y el valor concluido queda en 980,000; el valor concluido se ve enmarcado en el editor; y en Costos una tabla oculta muestra la franja «Tabla oculta: no sale en el dictamen» con «Mostrar en el dictamen» (video 9.17, obs. 2, 13, 15, 17 y 18).

`photo-rows.e2e.ts` (mismas condiciones, a 1512 px; `E2E_SHOTS=<carpeta>` guarda las capturas; video del 15 dic 2026): cuatro fotografías del sujeto guardadas cada una en su renglón abren de dos en dos en el editor; se arrastra la segunda debajo de la primera y el dictamen imprime dos fotos una debajo de la otra y dos lado a lado; guardado y vuelto a abrir queda igual, y dos fotos subidas juntas llegan lado a lado.

`configuracion-dic16.e2e.ts` (mismas condiciones; `E2E_SHOTS=<carpeta>` guarda las capturas; QA del 16 dic 2026): las opciones de un concepto «Lista» escritas en su menú ⋮ se conservan al cerrarlo con Esc; «Marco de las tablas» sigue elegido después de recargar la página; con «Vista en 2 pantallas» recordada, recargar con la ventana abierta no dice nada, y abrir el editor sin su ventana no muestra el error de ventanas emergentes sino «Abrir la segunda pantalla», que la abre con un clic (Chrome sin interfaz no bloquea ventanas: la prueba le pone la regla de Chrome).

Los usuarios que crea `tests/e2e/support.ts` (`createActor`) tienen el **teléfono verificado** (un número inventado y único), para que las pruebas pasen también con Twilio configurado, donde concluir lo pide; la que prueba el teléfono (`cuenta-cobro-sem9d.e2e.ts`, A1) se lo quita. Para correrlas con Twilio, el servidor apunta a `tests/support/fake-twilio-verify-server.ts` (`TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_VERIFY_SERVICE_SID` y `TWILIO_API_BASE_URL`; código 123456). `comparable-search-dialog.e2e.ts` también abre «Buscar comparables» de un avalúo de maquinaria: los filtros de una máquina (tipo de bien, marca, años, operación) en un renglón, el mismo mapa con «Venta» y «Renta», y un pin que entra como oferta.

## Avalúo de demostración

`scripts/demo/load-demo-valuation.ts` carga un avalúo completo en la base local, a través de la API igual que el editor: crea organización, administrador con sesión y avalúo, sube las imágenes y guarda el documento. Sirve para revisar el dictamen con datos reales:

```bash
pnpm build && pnpm start -p 3100
pnpm exec tsx --env-file=.env scripts/demo/load-demo-valuation.ts docs/fase0/dump/REAL_ARANDAS/demo/arandas.json http://localhost:3100
```

Imprime la cookie de sesión y la URL del dictamen. El caso Arandas (`docs/fase0/dump/REAL_ARANDAS/demo/`, fuera de git porque son datos del cliente) se genera con `python3 build.py` desde el volcado del Excel. Con almacenamiento local, `next start` solo sirve los archivos de `public/` que existían al compilar: vuelve a compilar después de cargar para ver las imágenes, o usa `pnpm dev`.

## Convenciones

- Las pruebas verifican **comportamiento**: entradas, salidas y HTML renderizado. No se aceptan pruebas que lean el código fuente como texto y busquen patrones; se rompen con cualquier refactor.
- Los componentes se prueban con `renderToStaticMarkup`. Si el componente usa portales, importa `tests/support/ssr-portal-shim.ts`.
- `tests/support/expect.ts` ofrece un `expect()` mínimo sobre `node:assert` para las pruebas migradas de vitest.
- Un bug conocido que todavía no se corrige se marca con `{ todo: "BUG: ..." }`. La suite sigue en verde y el bug queda visible.

## Validación de la metodología

Los scripts de `docs/fase0/metodologia/` recalculan los enfoques del Excel del despacho y los comparan contra los valores de referencia. Ver [fase0/README.md](fase0/README.md).
