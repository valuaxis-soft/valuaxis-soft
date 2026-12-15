# Sistema visual

Valuaxis Soft es una herramienta de trabajo para valuadores: se usa horas seguidas, con cifras que se firman. El diseño busca **confianza** (el marino del logo), **calma** (un papel gris azulado muy claro, sin manchas de color), **precisión** (cifras tabulares, alineadas) y un poco de **vida** (el azul y el cian del logo, líneas topográficas, movimiento discreto). Todo vive en `src/app/globals.css`; ninguna pantalla debería escribir colores sueltos.

## Marca

El nombre es **Valuaxis Soft** (`SITE_NAME`, `src/app/_lib/site.ts`); el dominio sigue siendo valuaxissoft.com y los nombres internos (código, tablas, variables) no cambian; las cookies sí llevan el nombre del producto (`valuaxis_session`, ver SECURITY.md). El logo es el del cliente (noviembre de 2026, video 6.3): una «V» facetada en degradado de cian a marino, «VALUA» en marino, «XIS» en azul y «SOFT» espaciado entre dos líneas. No se redibuja ni se recolorea fuera de las variantes de abajo.

| Archivo | Qué es | Dónde se usa |
|---|---|---|
| `public/brand/valuaxis-soft.png` (1614 × 513) | Logo horizontal completo, el original del cliente sin el fondo blanco (antialias conservado, márgenes recortados) | JSON-LD (`Organization.logo`), descargas |
| `public/brand/valuaxis-soft.webp` (480 × 153) | El mismo, para pantalla | Encabezados, pie, acceso, páginas de error (fondo claro) |
| `public/brand/valuaxis-soft-oscuro.png` / `.webp` | Variante para fondo oscuro: «VALUA» en blanco, «XIS», «SOFT» y las líneas en azul claro `#6eb2ff`, y la «V» con sus sombras más bajas aclaradas para que no se pierdan en el marino | Panel de marca del acceso, modo oscuro, imagen para redes |
| `public/brand/valuaxis-v.svg` / `-oscuro.svg` | La «V» sola, recreada en SVG: siete polígonos con sus degradados, trazados sobre el original | `variant="mark"` |
| `src/app/icon.svg` | La «V» como favicon; en pestañas oscuras (`prefers-color-scheme: dark`) aclara su punta marino | Favicon |
| `public/brand/apple-touch-icon.png` (180), `icon-192.png`, `icon-512.png`, `icon-maskable-512.png` | La «V» sobre blanco (la maskable con la «V» dentro de la zona segura) | iOS, manifest de la PWA |

La versión con resplandor que mandó el cliente (fondo negro con brillo azul) no se usa en la interfaz: en ella «VALUA» queda en marino sobre negro y no se lee, menos en tamaños chicos. Para fondo oscuro se hizo la variante limpia de arriba. `ValuaxisLogo` (`src/components/brand/valuaxis-logo.tsx`) dibuja el logo completo o solo la «V» (`variant`), para fondo claro, oscuro o según el tema (`tone="auto"`: las dos imágenes, la oculta con carga diferida); su texto alternativo es «Valuaxis Soft». Se dimensiona por altura (`h-9` en encabezados, `h-12` en acceso y errores).

Alrededor del logo:

- **Curvas de nivel** (`src/components/brand/contour-lines.tsx`): el motivo de fondo. Remite a terreno, levantamiento y croquis. Se usa con opacidad de 6 a 8 % sobre las bandas de tinta, nunca detrás de texto largo.
- **Imagen para redes** (`src/app/opengraph-image.tsx`): 1200 × 630, marino del logo a azul profundo, logo para fondo oscuro y el precio en una píldora azul del logo.

## Paleta

**La aplicación es siempre clara, con los colores de Valuaxis: no hay modo oscuro** (decisión del 23 nov 2026). `ThemeProvider` fuerza el tema claro (`forcedTheme="light"`), sin importar el sistema ni lo que el navegador tuviera guardado, y no hay ningún control para cambiarlo. No se agregan estilos `dark:` nuevos ni se prueba en oscuro. Los tokens de `.dark` siguen en `globals.css` solo porque componentes heredados los nombran; no se usan.

Tokens de shadcn en oklch, claro en `:root` y `.light`, oscuro en `.dark`. El documento del avalúo (vista previa, dictamen, PDF) va dentro de `.light` y siempre se ve claro.

Los tonos salen del logo, muestreados del PNG del cliente: **marino** `#011541` (las letras «VALUA»), **azul** `#005bea` («XIS», «SOFT» y la cara media de la «V») y **cian** `#05b4fd` (la punta iluminada de la «V»). El marino es el ancla (`primary`, `ink`): botones de la interfaz, bandas oscuras, texto de marca. El azul es el acento de marca (`brand`): la llamada principal de la página pública y del precio, el resaltado de la sección activa y lo que antes iba en el verde de la marca anterior. El cian (`brand-sky`) es el segundo acento, discreto: solo sobre la tinta (titular del hero y del acceso, palomitas, etiquetas) o como relleno, nunca como texto sobre papel (2.2:1).

**Papel azulado, no beige** (23 nov 2026: el cliente pidió toda la plataforma «con los azules de Valuaxis, viva»; el papel crema se leía café). Los neutros (`background`, `card`, `secondary`, `muted`, `border`, `input`, `sidebar`) pasaron del tono 80–85 (arena) al 255, el del marino, con la misma claridad y poco croma: se ven blanco azulado, no azul. El acento (`accent`) es hielo un poco más marcado para el hover y lo seleccionado. Los **botones** de la interfaz (variante `default` de `Button`) van en el azul del logo con texto blanco; el marino queda para títulos, bandas oscuras y texto de marca. Lo seleccionado (casillas, calendario, deslizador, barra de progreso, pestaña de línea, navegación activa) también va en `brand`.

**Las superficies azules no se quedaron** (video 10.1, 7 dic 2026, y video 10.3, 8 dic 2026). El 7 dic la página, las tarjetas y los rellenos pasaron a azules del marino; al día siguiente el cliente pidió volver: «al poner el fondo azul… los colores de los bloques ya no están blancos… mejor como lo teníamos, definitivamente». Los neutros (`background`, `card`, `popover`, `secondary`, `muted`, `muted-foreground`, `accent`, `destructive`, `border`, `input`, `sidebar`) regresaron a los valores de la tabla de abajo, los del papel azulado del 23 nov. De aquel cambio se quedan: los **campos** (`Input`, `Textarea`, `NativeSelect`, `Select`, `Checkbox`) con su token `field`, blanco; la flecha de lo que se pliega (abajo); y las barras «Estás en» opacas.

**Intercalado de colores en el editor** (video 10.3: «intercálenos de color porque me pierdo», en todas las secciones). Bloques, subbloques y los marcos que van dentro alternan dos superficies: blanco (`card`) y un azul suave (`surface-tint`, `oklch(0.958 0.02 258)` ≈ `#e9f2ff`). Los bloques de una sección van blanco, azul, blanco… (por su lugar en pantalla: en un mercado, entre los bloques de la pestaña abierta; en la carátula, el encabezado cuenta como el primero); el primer subbloque de un bloque toma el otro tono y sus hermanos alternan desde ahí; el marco de una tabla y el de los recuadros de valores toman el tono contrario de la superficie en que están. Así se distingue el vecino y lo anidado en Datos, Info terreno, Construcciones, las secciones de cálculo (Costos, Mercados, Ingresos, Métodos alternativos, Conclusión), los anexos y las secciones propias. Lo decide `surface-tone.tsx` (`blockTone`, `siblingTone`, `useNestedTone`); cada superficie lleva `data-surface-tone` (`tests/e2e/surface-alternation.e2e.ts`). Un tono nuevo se agrega como token, nunca como `bg-brand/[…]` sobre la superficie de abajo: con transparencias, todo se veía del mismo azul.

**La página pública conserva sus campos.** La portada, el blog (y su vista previa) y los textos legales llevan `.vx-site-paper`, que deja `field` transparente como se aprobó; el documento del avalúo y la memoria fijan también `field` transparente.

**El verde deja de ser color de marca.** Queda solo como color semántico (`success`): terminado, aprobado, calculado, acreditado.

| Token | Claro | Oscuro | Uso |
|---|---|---|---|
| `background` | `oklch(0.984 0.006 255)` `#f7fafe` papel azulado | `oklch(0.215 0.022 250)` | Fondo de página |
| `foreground` | `oklch(0.215 0.035 250)` `#0c1a29` tinta | `oklch(0.96 0.008 85)` | Texto |
| `card` / `popover` | `oklch(0.998 0.002 255)` `#fdfeff` | `oklch(0.255 0.024 250)` | Superficies |
| `field` | `oklch(1 0 0)` blanco | transparente | Interior de los campos (`Input`, `Textarea`, `Select`, `NativeSelect`, `Checkbox`) |
| `surface-tint` | `oklch(0.958 0.02 258)` `#e9f2ff` azul suave | `oklch(0.29 0.03 258)` | Segunda superficie del editor: bloques, subbloques y marcos alternan con `card` |
| `primary` | `oklch(0.214 0.088 261.1)` = `#011541` marino del logo | `oklch(0.8 0.1 250)` `#8cc3fc` | Títulos (páginas, tarjetas, ventanas), bandas oscuras, texto de marca |
| `brand` / `brand-foreground` | `oklch(0.524 0.228 261.1)` = `#005bea` azul del logo / blanco | `oklch(0.72 0.15 256)` `#61a6ff` / marino | Botones de la interfaz, enlaces, lo seleccionado, indicador de la sección activa, llamada principal de la página pública |
| `brand-sky` | `oklch(0.729 0.158 236.8)` = `#05b4fd` cian del logo | `oklch(0.8 0.13 232)` `#57ccff` | Acento secundario sobre tinta y rellenos |
| `secondary` / `muted` | `oklch(0.948 0.014 255)` `#e8eef7` / `oklch(0.955 0.012 255)` `#ebf1f8` gris azulado | `oklch(0.31 0.022 250)` | Bandas alternas, rellenos |
| `muted-foreground` | `oklch(0.48 0.03 258)` `#535e6f` | `oklch(0.78 0.014 80)` | Texto secundario |
| `accent` | `oklch(0.94 0.035 255)` `#dcedff` azul hielo | `oklch(0.32 0.06 258)` | Hover de botones, menús y listas; navegación activa; estado "calculado" |
| `success` | `oklch(0.649 0.11 165)` = `#40a47e` | `oklch(0.74 0.12 165)` | Solo estados: terminado, aprobado, calculado. Rellenos e íconos |
| `success-strong` | `oklch(0.47 0.1 165)` | `oklch(0.8 0.11 165)` | Verde para **texto** (6:1 sobre papel) |
| `highlight` | `oklch(0.7 0.12 68)` ocre cantera | `oklch(0.79 0.11 72)` | Acento secundario sobrio: un dato a observar, una marca. Nunca para errores |
| `highlight-strong` | `oklch(0.5 0.1 58)` | `oklch(0.83 0.1 72)` | Ocre para texto |
| `ink` / `ink-foreground` | `oklch(0.214 0.088 261.1)` `#011541` / papel | `oklch(0.17 0.06 262)` `#020d29` | Bandas oscuras de marca (hero, CTA, panel de acceso) |
| `destructive` / `destructive-foreground` | `oklch(0.58 0.22 25)` / blanco | `oklch(0.7 0.18 25)` | Errores y borrar; el botón que confirma un borrado es rojo sólido con texto blanco |
| `border` / `input` | `oklch(0.9 0.016 255)` `#d7dfe9` / `oklch(0.85 0.022 255)` `#c4cfdc` | blanco 14 % / `oklch(0.6 0.015 250)` | Bordes; `input` tiene más contraste para los campos |

Los neutros oscuros (`background`, `card`, `muted`… en `.dark`) pasaron del tono 250 al 258 para acercarse al marino del logo; claridad y croma son los mismos. Las sombras van teñidas con el marino del logo (`--shadow-color: 224 70% 16%`).

Contraste medido (WCAG 2, sobre los valores sRGB de cada token, 23 nov 2026): tinta sobre papel 16.7:1 y sobre `secondary` 15.0:1; papel sobre `primary` 17.0:1; `primary` sobre papel 16.9:1 y sobre `card` 17.6:1; blanco sobre `brand` 5.7:1 (botón azul); `brand` como texto sobre papel 5.5:1, sobre `card` 5.7:1 y sobre `accent` 4.8:1; `brand` sobre `ink` 3.1:1 (borde del botón azul en las bandas, mínimo de 3:1 para componentes); `brand-sky` sobre `ink` 7.6:1; marino sobre `accent` 14.9:1; `muted-foreground` sobre papel 6.2:1, sobre `card` 6.5:1, sobre `muted` 5.7:1, sobre `secondary` 5.6:1 y sobre `accent` 5.5:1; `success-strong` sobre papel 6.2:1; `highlight-strong` sobre papel 5.9:1; blanco sobre `destructive` 4.8:1; el foco (`ring`) sobre papel 5.5:1. El borde de los campos (`input`) queda en 1.6:1 sobre `card`, como antes (1.5:1): el campo se identifica por su etiqueta y su relleno. En oscuro: marino sobre `primary` 9.6:1 y `primary` sobre el fondo 9.4:1; marino sobre `brand` 7.1:1 y `brand` sobre el fondo 7.0:1 (sobre `card`, 6.3:1); `brand-sky` sobre `ink` 10.5:1; `muted-foreground` sobre `muted` 6.6:1. El cian **no** pasa AA como texto sobre papel (2.2:1) ni el verde (2.9:1): para texto sobre papel se usan `brand` y `success-strong`.

Las superficies azules del 7 dic 2026 se retiraron el 8 dic; sus contrastes ya no aplican. Sobre `surface-tint`: tinta 15.6:1, `muted-foreground` 5.8:1, `brand` como texto 5.1:1 y `primary` 15.7:1 (mismo método, 8 dic 2026).

### El documento no cambia de colores

El documento del avalúo conserva la paleta con que se aprobó: en `globals.css`, cada página (`article[data-document-page]`), la copia de medición (`[data-document-pagination]`) y los `.light` dentro de ellas fijan los valores anteriores de los tokens que se movieron (`primary` `#014069`, `accent` menta, `ring`, `ink`, `chart-1`, sombras). El papel azulado del 23 nov 2026 se fija aparte, en un bloque que también cubre la memoria de cálculo (`[data-print-memory]`): ahí `background`, `card`, `secondary`, `muted`, `muted-foreground`, `border`, `input`, `sidebar` y los textos sobre color conservan sus valores cálidos (y la memoria, el `accent` hielo que ya tenía). Si un token cambia otra vez, se agrega ahí con su valor actual; `tests/popup-look.test.tsx` revisa que los neutros sigan fijados. Al pasar al papel azulado se comprobó píxel a píxel: las 16 páginas del dictamen, la vista previa del editor y la memoria de cálculo salieron idénticas antes y después. Se comprobó píxel a píxel: las 16 páginas del dictamen, la impresión del dictamen, la vista previa del editor y la memoria de cálculo salen idénticas antes y después del cambio de marca (en la memoria solo cambia la hora de generación). Las maquetas de la página pública que imitan el dictamen (`dictamen-mockup.tsx`, pines de `map-mockup.tsx`) siguen en `#014069` porque el documento real sigue en ese color.

### Paleta del dictamen

Lo anterior fija los tokens de la interfaz dentro del documento. Aparte, cada avalúo puede elegir los **colores de su dictamen**: un color fuerte y un color pastel (la pestaña «Configuración» del avalúo; predeterminada del despacho en «Despacho › Colores del dictamen»). Detalle en [VALUATION_SECTIONS.md](VALUATION_SECTIONS.md#colores-del-dictamen).

- El documento ya no escribe sus azules de marca como hex fijos: los lee de variables CSS con el valor de siempre como respaldo (`var(--caratula-dark-blue,#00285A)`, `var(--doc-pastel,#BDD7EE)`, `var(--doc-apartado,#2F5495)`…). Un color nuevo de marca en el documento se escribe igual, nunca como hex suelto. Los grises, los avisos y los colores semánticos siguen fijos.
- Sin paleta (o con «Azul clásico») el documento se imprime idéntico: se comprobó comparando imágenes de las 20 páginas del dictamen, la vista previa del editor, la memoria de cálculo y los dos PDF del servidor antes y después del cambio (en la memoria solo cambia la hora de generación).
- Las diez paletas listas cumplen AA (blanco sobre el fuerte, texto oscuro sobre el pastel y el fuerte sobre el pastel, 4.5:1 o más; lo verifica `tests/document-palette.test.tsx`). Con «Personalizada» el sistema avisa de un contraste bajo y ajusta solo el texto (blanco u oscuro) sobre cada color; no impide la elección.
- La interfaz no toma estos colores: sigue con los tokens de `globals.css`. Las únicas piezas de la aplicación que los leen son las tablas de captura del cálculo en modo claro (que imitan al dictamen) y la muestra del selector.

Las gráficas usan `chart-1` (azul del logo), `chart-2` (verde), `chart-3` (ocre), `chart-4` (violeta) y `chart-5` (terracota).

### Ventanas emergentes

**Toda ventana emergente usa el aspecto compartido de `Dialog`, `AlertDialog` (en `src/components/ui/`) y, para las que no son una ventana centrada, sus mismas clases** (`POPUP_SURFACE_CLASS`, `POPUP_OVERLAY_CLASS`, `POPUP_TITLE_CLASS` de `dialog.tsx`): la paleta de comandos y el menú lateral las importan. Ninguna pantalla les pone fondo, velo, sombra, radio o tamaño de título propios; solo el ancho y el alto que su contenido necesita (el generador de croquis ocupa la pantalla).

- **Superficie:** `rounded-2xl`, `bg-popover`, sombra `shadow-float` (teñida de marino) y anillo `ring-primary/10`.
- **Encabezado de marca:** la regla de Valuaxis (`brand-popup`: 4 px de marino → azul → cian en el borde de arriba, y un lavado de `accent` que se desvanece en 112 px detrás del título). Es imagen de fondo: no se desplaza con el contenido.
- **Título** en `font-display` 20 px, `text-primary`; descripción en `muted-foreground`.
- **Velo** `bg-primary/30` con desenfoque de 3 px.
- **Pie:** separado por una línea (`border-t`), acciones a la derecha. La acción principal es `brand` (variante por omisión); la que confirma un borrado es `AlertDialogAction variant="destructive"`: rojo sólido con texto blanco (4.8:1). Cancelar es `outline`.
- **Menús, listas y popovers** (`DropdownMenu`, `ContextMenu`, `Select`, `Popover`): `shadow-lift` y `ring-primary/10`; el elemento resaltado en `accent`. **Avisos** (sonner): borde izquierdo de 3 px en `brand` y la misma sombra.
- La misma regla (`brand-rule`, solo la línea) corona el encabezado del área privada y la barra superior del editor.

### Lo que se pliega lleva su flecha

**Todo lo que se despliega o se oculta en su lugar muestra la flecha compartida** (video 10.1: «en todos los lados donde se pueda ocultar o desplegar, que esté la flechita»): `DisclosureChevron` (`src/components/ui/disclosure-chevron.tsx`).

- **Dónde:** primera cosa del encabezado, a la izquierda del título (antes de su ícono, si tiene). En el azul de la marca (`text-brand`), 16 px (14 px en textos chicos).
- **Qué dice:** apunta a la derecha cerrado y hacia abajo abierto (gira 90°). Con un botón, `open` lo dice y el botón lleva `aria-expanded`; dentro de un `<summary>` la sigue su `<details>` por CSS (`details[open] > summary`), y el `<summary>` que la lleva oculta el triángulo del navegador.
- **Movimiento:** el giro es CSS (`rotate`, 0.18 s, `--ease-out-quint`) y solo con `prefers-reduced-motion: no-preference`; con movimiento reducido cambia sin animación.
- **Encabezado plegable:** «Encabezado del documento», «Formato del documento» y los demás `ConfigFold` tienen su renglón de título en `secondary` y `accent` al pasar el mouse, para que se lea como algo que se abre.
- La usan los paneles de configuración (`EditorConfigPanel` con `fold`, `ConfigFold`), «Requiere tu atención», «Más filtros» (avalúos, comparables, búsqueda), la justificación de los factores, la hoja de características, lo leído del anuncio, las calificaciones de costos, el texto de la plantilla por sustituir, el árbol de importar, las tablas del selector de fórmulas, «Firma» del menú de contenido y «Captura y fotos» de la búsqueda con IA. Las preguntas frecuentes de la portada conservan su «+».
- No se usa en menús, listas desplegables ni ventanas: ahí la flecha hacia abajo (`ChevronDown`) es la del propio control. `tests/disclosure-chevron.test.tsx` revisa que todo `<summary>` la lleve.

### Estados del avalúo

Qué estados hay lo dice `src/features/firm/valuation-statuses.ts` (las cinco etapas del sistema y los propios del despacho, que elige nombre, color y orden en Despacho); cómo se ven, `STATUS_COLOR_CLASSES` en `src/features/dashboard/valuation-status.ts`: doce colores con nombre, todos de tokens. La etiqueta es un punto de color más el nombre del estado sobre un tinte del mismo color; el texto siempre va en `foreground`, así que el contraste no depende del tono (14:1 o más en claro, 10:1 o más en oscuro).

| Estado | Color de fábrica | Por qué |
|---|---|---|
| Nuevo | gris (`muted`) | Aún no pasa nada |
| En edición | ocre (`highlight`, punto en `highlight-strong`, 5.3:1) | Un dato a observar, sin alarma |
| En revisión | marino (`primary`) | El paso formal del despacho |
| Terminado | verde (`success`) | Aprobado |
| Cancelado | rojo (`destructive`) | Ya no sigue |

No hay «Reabierto»: nada se reabre; uno que quedara así de una versión anterior se ve «En edición». Para los colores que ningún otro token da se agregaron `status-turquesa`, `status-lima` y `status-rosa`.

### Cómo se nombra un avalúo

Lo que lo identifica (`valuationIdentity`, `src/features/firm/valuation-identity.ts`) va resaltado y lo demás (folio, cliente, municipio) en una segunda línea secundaria: Inicio, lista, Ctrl+K, editor, avisos y mapa. No se arma ese texto a mano en ninguna pantalla.

No se agregaron tokens `warning` ni `info`: con estos alcanza. "Requiere tu atención" usa `primary` para "Por concluir" y `highlight` para "Sin comparables".

## Tipografía

Las tres familias se sirven desde nuestro dominio con `next/font` (se descargan al compilar; la CSP no permite orígenes de fuentes externos).

| Familia | Token | Para qué |
|---|---|---|
| **Fraunces** (variable, eje de tamaño óptico) | `font-display` | Títulos de la página pública, del acceso y de tarjetas destacadas. Serifa cálida con carácter editorial: recuerda al dictamen impreso sin verse anticuada. No lleva cifras tabulares: no se usa en tablas |
| **IBM Plex Sans** (variable, con su cursiva) | `font-sans`, `font-heading` | Toda la interfaz. Se carga también la cursiva: sin ella el navegador inclina las cifras calculadas (en cursiva) y una celda angosta cortaba su último dígito («1.0(»). Diseñada para pantallas técnicas, muy legible en tamaños chicos y con **cifras tabulares por omisión** (todos los dígitos miden lo mismo): las columnas de importes quedan alineadas. Aun así, en tablas y totales se pone `tabular-nums` |
| **Geist** | `font-document` | Solo el documento del avalúo. Se conserva para que un cambio en la interfaz nunca mueva la paginación del dictamen (`[data-print-document]`, `article[data-document-page]`) |
| **Arimo, Open Sans, Carlito, Jost, Tinos y Gelasio** | — | Las letras que un avalúo puede elegir para su dictamen (`src/app/document-fonts.ts`, solo en las páginas con sesión y sin precarga: el navegador baja la que se usa). Todas con licencia SIL OFL |
| **STIX Two Math** (subconjunto local) | — | Solo las fórmulas del dictamen (ver [VALUATION_SECTIONS](VALUATION_SECTIONS.md)) |
| **STIX Two Math**, letras matemáticas (subconjunto local, `unicode-range` U+1D400–1D7FF) | — | Solo las letras de fórmulas pegadas de Word o Excel (𝜏, 𝜑), en el documento y en la interfaz; ningún otro carácter |

Escala: cuerpo 16 px (`text-base`), secundario 14 px, etiquetas 12 px con `tracking-[0.14em]` en mayúsculas. Títulos de sección de la página pública 30 → 44 px; H1 42 → 60 px, `leading-[1.04]`, `text-balance`. Interlineado de párrafo 1.5–1.65. Línea de lectura de 60 a 75 caracteres (`max-w-xl` / `max-w-2xl`).

## Forma, espacio y elevación

- **Radio base** `--radius: 0.625rem` (10 px). Tarjetas `rounded-2xl`, bandas y paneles destacados `rounded-3xl`, controles `rounded-lg`.
- **Espaciado** en múltiplos de 4 px. Secciones de la página pública: `py-20` en móvil, `lg:py-28`. Contenedor `max-w-6xl` con 16 px de margen lateral en móvil (`px-4`), 24 px desde `sm`.
- **Sombras** teñidas con la tinta, no negras: `shadow-soft` (en reposo), `shadow-lift` (hover, paneles flotantes), `shadow-float` (solo la maqueta del hero y el precio). Junto con `ring-1 ring-border`.
- **Áreas táctiles** de 44 px mínimo en la página pública y en el acceso (`h-11`/`h-12`). El panel de acceso sube los campos a 44 px solo dentro de `AuthShell`.

## Movimiento

El movimiento cuenta la historia del producto: un cálculo que se arma, un comparable que cae en el mapa, una cifra que llega al dictamen. No decora. Vive en `src/app/motion.css`; la única pieza de JavaScript es `LandingMotion` (`src/features/marketing/landing-motion.ts`, una isla de cliente que no pinta nada).

### Reglas

1. **Movimiento reducido manda.** Todo está dentro de `@media (prefers-reduced-motion: no-preference)`; con movimiento reducido se ve el estado final, quieto. `LandingMotion` tampoco arranca el ciclo del hero.
2. **Sin JavaScript se ve el estado final.** Los estados de partida («apagado») solo existen cuando `LandingMotion` pone `.vx-motion` en `<html>`, y solo bajo un disparador que aún no se enciende: `[data-vx]:not([data-on])`. `data-vx="in"` se enciende al entrar en pantalla (IntersectionObserver); `data-vx="step"` lo enciende el ciclo del hero en su paso `data-vx-step`. Lo que ya estaba en pantalla al hidratar se queda como está, sin repetir.
3. **Solo `transform` y `opacity`** (y `stroke-dashoffset` en SVG). Dos excepciones de solo pintura, sin layout: el tachado de «Con Excel y Word» (`text-decoration-color`) y el marcatextos del anuncio (`background-size`). La altura de las preguntas frecuentes se anima con `interpolate-size` porque la abre el usuario (no cuenta para CLS).
4. **Nada que retrase el LCP.** El H1 entra palabra por palabra desde una opacidad ya pintada (0.14), sin JavaScript; el texto cuenta para el LCP desde el primer cuadro. El hero no usa `vx-reveal`.
5. **Ciclos acotados (WCAG 2.2.2).** Lo que se repite se detiene antes de 5 s (pulso del pin y del radio: dos vueltas; brillo del botón: dos pasadas) o tiene pausa: el ciclo del hero da dos vueltas y para en el estado final, se pausa fuera de pantalla o con la pestaña oculta, y tiene un botón de pausa / reanudar / repetir. La flotación de las tarjetas y la deriva de las curvas se pausan con él. Nada parpadea.
6. **Cifras que cuentan sin moverse de lugar.** `Odometer` (`src/features/marketing/components/odometer.tsx`) gira una tira 0–9 por dígito con `transform`; el ancho lo da el dígito final invisible, así que no hay CLS. El valor accesible va una vez en `sr-only`; lo animado es `aria-hidden`.

### Duraciones y curvas

| Uso | Duración | Curva |
|---|---|---|
| Hover, presión de botones (`vx-press`, `vx-nudge`) | 0.08–0.3 s | `--ease-out-quint` |
| Aparecer (`vx-seq-fade`, `vx-seq-slide`, `vx-reveal`) | 0.55–0.7 s | `--ease-out-quint` |
| Aparecer con rebote corto (`vx-seq-pop`: palomitas, insignias) | 0.7 s | `--ease-out-back` |
| Cifras (`Odometer`) | 1.2 s + 70 ms por dígito | `--ease-out-quint` |
| Mover piezas grandes (`vx-seq-move`: abanico del dictamen, marcador del rango) | 1 s | `--ease-out-quint` |
| Línea de pasos (`vx-steps-fill`) | 2.2 s | `--ease-in-out-soft` |
| Ciclos lentos (`vx-float`, `vx-drift`) | 6–46 s | `--ease-in-out-soft` |
| Escalonado entre elementos hermanos | 55–260 ms (`--vx-stagger`) | — |

Retrasos: `--vx-base` (en el contenedor o el elemento) + `--vx-i` × `--vx-stagger`. Al apagarse (reinicio del hero) todo regresa en 0.3 s sin retraso.

### Clases

| Clase | Qué hace |
|---|---|
| `vx-reveal` | Entra desde 24 px abajo. Con `animation-timeline: view()` va ligada al scroll (Chrome, Edge); en Safari y Firefox la dispara `LandingMotion` con una transición |
| `vx-seq-fade` / `-slide` / `-pop` / `-move` | Pieza de una secuencia: aparece, se desliza, «brota» o viaja desde `--vx-from` |
| `vx-seq-grow-x` / `-grow-y` | Barras y líneas SVG que crecen desde su base |
| `vx-seq-draw` | Trazo que se dibuja (íconos Lucide; en otros trazos, `pathLength="1"` y `--vx-len: 1`) |
| `vx-seq-strike`, `vx-seq-mark` | Tachado y marcatextos (excepciones de pintura) |
| `vx-seq-drop` | Pin que cae con rebote |
| `vx-draw` | Línea de regresión que se traza con el scroll |
| `vx-float`, `vx-float-delayed`, `vx-drift`, `vx-parallax` | Flotación de 6 px de dos tarjetas del hero, deriva lenta y parallax de las curvas de nivel |
| `vx-pulse`, `vx-breathe` | Pulso del pin sujeto y del radio de búsqueda (dos vueltas) |
| `vx-press`, `vx-nudge`, `vx-shine` | Botones: se elevan 1 px, se hunden al presionar, la flecha avanza; brillo del botón del precio |
| `vx-faq` | Apertura y cierre de `<details>` (`::details-content` + `interpolate-size`; sin soporte, solo se desvanece el contenido) |
| `vx-auth-*` | Acceso: la foto se asienta (zoom de 1.12 a 1.02), las curvas entran a la deriva y el texto del panel y la tarjeta suben a su lugar. Solo CSS, una vez, menos de 5 s |

### Qué se mueve en cada sección

- **Encabezado:** al bajar se compacta (fondo a escala 0.81, fila 6 px arriba, logo al 94 %) y toma sombra; todo con `transform`, así que nada debajo se recorre. El enlace de la sección visible queda marcado (`aria-current="location"`, subrayado azul del logo).
- **Hero:** titular palabra por palabra y subrayado que se dibuja; la maqueta trabaja sola (`src/features/marketing/hero-cycle.ts`): se limpia, entran las cuatro filas con sus factores y el homologado contando, se llenan promedio, mediana y adoptado, el marcador se desliza al rango, aparece «Calculado», el valor concluido cuenta hasta $3,482,000.00 y la cifra en letras se escribe.
- **Cifras, precio:** conteo al entrar.
- **Excel vs Valuaxis Soft:** las ✕ se dibujan y tachan cada línea; luego las ✓ se palomean.
- **Cuatro pasos:** la línea se llena y cada paso se enciende al llegar.
- **Tres enfoques:** barras que crecen, curva de depreciación que se traza, rentas que alimentan el valor capitalizado; al pasar el cursor la tarjeta se eleva y la gráfica se acerca.
- **Dictamen:** las páginas se abren en abanico; al pasar el cursor se separan más.
- **Mapa:** los pines caen con rebote, el radio respira, la ficha del comparable se desliza.
- **IA:** cada fragmento del anuncio se resalta y su campo se llena y se palomea en el mismo orden.

No hay transiciones entre páginas: la View Transitions API de React (`<ViewTransition>`) sigue en canary y la navegación entre la página pública y el acceso es del lado del cliente, donde `@view-transition` no aplica.

## Tono de voz

- Español de México, de tú, como un colega que también valúa. Frases cortas.
- Concreto: "Homologación, factores y estadísticos se recalculan solos", no "Potencia tu productividad".
- **Nunca prometer lo que el sistema no hace** ni cifras inventadas de ahorro. Cada afirmación de la página pública sale de `docs/` (`src/features/marketing/content.ts`).
- El criterio es del valuador: "el sistema calcula y avisa", "tú eliges", nunca "Valuaxis Soft recomienda".
- Precios con IVA dicho explícitamente: "$199 MXN por avalúo, IVA incluido".

## Sí y no

| Sí | No |
|---|---|
| Tokens (`bg-primary`, `text-success-strong`) | Hex sueltos en componentes (salvo el documento impreso y las maquetas que imitan papel) |
| Ventanas con `Dialog` / `AlertDialog` y sus clases compartidas | Ventanas con fondo, velo, sombra o título propios |
| Azul del logo (`brand`) para la llamada principal y los resaltados de marca; verde solo para estados (aprobado, terminado, calculado) | Verde como color de marca o de botón; cian o verde como texto sobre papel (usa `brand` o `success-strong`) |
| Ocre para resaltar un dato | Ocre o verde para errores; para eso está `destructive` |
| `font-display` en títulos | `font-display` en tablas, formularios o cifras alineadas |
| Maquetas con datos inventados y verosímiles | Capturas con datos de clientes reales |
| Movimiento que explica (una línea que se traza, un pin que late, un cálculo que se arma) | Animación de adorno; ocultar el H1 al cargar; carruseles automáticos o ciclos sin pausa |
| Ícono + texto en estados | Comunicar un estado solo con color |

## Imágenes

Las fotos de la página pública y del acceso son de stock con licencia que permite uso comercial sin atribución obligatoria. Aun así se registran aquí. Viven en `public/marketing/`, recortadas al tamaño máximo en que se muestran (2x) y sin metadatos. Se muestran con `next/image` con `sizes` y dimensiones fijas; solo la del panel de acceso se carga de inmediato (`preload`). Se dibujan con `Photo` (`src/components/brand/photo.tsx`, `getImageProps`): mismo optimizador y `srcset` que `next/image`, pero sin JavaScript de cliente. Al agregar una foto: solo de unsplash.com o pexels.com, sin caras reconocibles, placas ni números de casa legibles, y registrarla en esta tabla.

| Archivo | Dónde se ve | Foto original | Autor | Licencia |
|---|---|---|---|---|
| `dictamen-portada.webp` (640 × 373) y `og-fachada.jpg` (520 × 630) | Portada del dictamen de muestra; imagen para redes | https://unsplash.com/photos/a-white-house-with-a-black-door-and-windows-JehgZCrPyuQ (Culiacán, Sin.) | Fotografías inmobiliarias (@fotosinmobiliarias) | Unsplash License |
| `anuncio-casas.webp` (880 × 495) | Anuncio de la sección de IA | https://unsplash.com/photos/a-white-house-with-a-tree-in-front-of-it-sbIdDNixBog (Culiacán, Sin.) | Fotografías inmobiliarias (@fotosinmobiliarias) | Unsplash License |
| `comparable-c2.webp` (400 × 200) | Ficha del comparable en el mapa | https://unsplash.com/photos/a-house-with-a-cactus-in-the-front-yard-wM4g_dRAlN0 (Tulum, Q.R.) | Fito García (@fitogarciaa) | Unsplash License |
| `acceso-fachada.webp` (720 × 1080) | Panel de marca de iniciar sesión, registro y recuperación | https://unsplash.com/photos/a-brick-building-with-potted-plants-and-a-gate-Rf8_KrUfovc (Guadalajara, Jal.) | Jaime García (@arq_jgarcia) | Unsplash License |

Las maquetas siguen usando datos inventados; las fotos solo reemplazan los dibujos.

## Editor del avalúo

Herramienta de trabajo de horas: densa, sin adornos, con la misma paleta que el área privada. El documento (vista previa, dictamen, PDF) no toma nada de esto.

- **Jerarquía** sección › bloque › subbloque › concepto: el nombre de la sección en `font-display` (24 px) sobre una línea; el bloque con su banda del azul de marca al 5 % (`bg-brand/[0.05]`) y título en `text-primary` (marino); el subbloque con una regla izquierda `border-l-brand/50` y, uno sí y uno no, un tinte `bg-brand/[0.05]`; el nombre del concepto sobre gris azulado (`bg-muted/60`) para leerse aparte de su dato.
- **Pestañas de secciones:** franja `bg-secondary`; la activa en `bg-card`, texto `text-primary`, anillo `ring-brand/25` y `shadow-soft`. Sin cambiar el peso de la letra al activarse, para que la franja no se reacomode.
- **Avisos:** ocre (`text-highlight-strong`, recuadros `bg-highlight/10`) para un dato a observar; verde (`text-success-strong`) solo para estados, como «verificado»; información en azul de marca (`bg-brand/5`). «Listo» de «Seleccionar conceptos» es una acción: `bg-brand` con texto blanco (`brand-foreground`). «Cambios pendientes» en `bg-highlight`. El azul de las fórmulas y sus colores de referencia imitan a Excel y se conservan.
- **Tablas de captura del cálculo:** en claro conservan los colores del dictamen a propósito (el valuador las compara con lo impreso) y siguen la paleta que el avalúo eligió; en oscuro usan tokens.
- **Foco:** dentro de `[data-valuation-workspace]` botones, pestañas y menús muestran un contorno de 2 px `--ring` (3:1 o más). El bloque que se edita marca su borde en azul de marca (`focus-within:ring-brand/45`), con transición solo si no hay movimiento reducido.

## Página pública

`src/app/page.tsx` arma las secciones; los textos están en `src/features/marketing/content.ts` y las maquetas en `src/features/marketing/components/`. Son componentes de servidor; el único JavaScript propio es la isla `LandingMotion` (encabezado, disparadores de movimiento y ciclo del hero: 3.4 KB, 1.3 KB con gzip). Las preguntas frecuentes usan `<details>`. El precio vive en `PRICE_PER_VALUATION_MXN` y debe coincidir con el paquete `AVALUO_1` ([COBRO.md](COBRO.md)). El JSON-LD (`SoftwareApplication` con la oferta en MXN, `Organization` y `FAQPage`) sale de `structured-data.ts` y lleva el nonce de la CSP.
