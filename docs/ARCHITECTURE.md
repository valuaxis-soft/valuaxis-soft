# Arquitectura

Monolito modular con Next.js 16 (App Router), React 19, TypeScript, Prisma 6 y PostgreSQL con PostGIS. Gestor de paquetes: pnpm.

## Capas

| Carpeta | Contenido | Puede depender de |
|---|---|---|
| `src/app` | Páginas, layouts y route handlers | `features`, `components`, `security`, `lib` |
| `src/features` | Módulos de dominio: auth, valuations, files, dashboard, reports, notifications | `infrastructure`, `security`, `components/ui`, `lib` |
| `src/infrastructure` | Adaptadores técnicos: Prisma, almacenamiento, email | `lib` |
| `src/security` | Guards, hashing de tokens, validación de redirecciones | `features/auth` |
| `src/components/ui` | Componentes shadcn/ui sobre Base UI | nada de dominio |
| `src/lib` | Utilidades compartidas, cliente de API, variables de entorno | — |

`infrastructure` no contiene reglas de negocio. `components/ui` no depende de ningún módulo de dominio.

## El editor de avalúos

`ValuationWorkspace` coordina el estado del editor: metadatos, secciones y carátula, con deshacer y rehacer propios. Delega en la barra superior, la navegación de secciones, el panel del editor y el panel de vista previa. Guarda manualmente con `PUT /api/avaluos/[id]` y `PUT /api/avaluos/[id]/full`.

El documento tiene dos capas de presentación, guardadas en formato v2. Un nodo sin layout guardado recibe uno generado a partir de su contenido:

- **Content layout:** acomodo de conceptos, tablas e imágenes en filas de hasta 3 columnas.
- **Block flow:** orden intercalado de filas de contenido y apartados dentro de un bloque.

La vista previa pagina midiendo el DOM real en tamaño carta. El PDF (`src/features/reports/services/pdf-generator.ts`) todavía no comparte ese motor.

## Deuda conocida

- `valuation-workspace.tsx` ya es solo coordinador: el estado y la lógica del editor viven en `components/workspace/hooks/` (historial, guardado, imágenes, ciclo de vida, vista externa) y `components/workspace/model/` (hidratación, payload de guardado, numeración). `valuation-workflow.service.ts` es un barrel sobre `services/valuation-workflow/`. Los hooks de mutaciones (`use-block-mutations`, `use-image-mutations`) siguen siendo grandes.
- Quedan errores de lint de las reglas de React 19 (refs y `setState` durante el render) en el editor y la vista previa.

## Dos pestañas o dos personas en el mismo avalúo

**Una sola persona edita a la vez** (1 dic 2026, `src/features/edit-lock`). La página que edita un avalúo o una plantilla tiene un candado en `devpware_candados_edicion` (069) mientras late (cada 20 s; a los 2 minutos sin latido queda libre). Se toma con un solo `INSERT … ON CONFLICT … WHERE`, así que de dos peticiones simultáneas entra una. Quien llega después ve «Acceso denegado…» con quién está y desde cuándo, sin editor; la misma persona en otra pestaña o equipo puede «Continuar aquí»: en el mismo navegador la otra pestaña guarda antes de pausarse (`BroadcastChannel`), en otro equipo queda en pausa con lo escrito en la página y en su borrador. Al salir la fila se queda con el latido en el pasado: así una página que vuelve de una suspensión sabe si alguien más entró (entonces pide cargar lo más reciente). Las rutas que escriben en el avalúo llaman `valuationEditRefusal` y responden 409 `EDIT_LOCKED` a quien no está dentro; una ruta nueva que escriba en el avalúo también. La revisión de comparables, los entregables y las ayudas de IA no lo piden. Concluidos, solo lectura, dictamen y ventana de vista previa no toman candado. Una hora sin tocar el editor deja de latir. Las marcas de guardado siguen debajo: cubren el guardado que iba en camino cuando el candado cambió de página.

Cada parte que se guarda completa (el documento y cada cálculo: costos, ingresos, conclusión, maquinaria, ajustes de cada mercado y métodos alternativos) lleva una marca en `devpware_guardados_partes` (migración 068, `services/save-marks*.ts`): un número que solo crece, quién, cuándo y desde qué pestaña. Cada guardado deja una fila mientras dura y otra al terminar, cuyo id es la marca (se toma después de confirmar lo guardado, dure lo que dure). **Guardar una parte nunca espera a otra:** la tabla no tiene llaves foráneas y el apartado usa un candado consultivo por avalúo y parte en una transacción de dos instrucciones; no se bloquea ni se escribe la fila del avalúo ni de su versión. Si las marcas fallan (o falta la migración), el guardado sigue sin la pregunta y queda en la bitácora del servidor (`[SAVE_MARKS]`). Un guardado que murió a medias deja de contar a los 3 minutos. La pestaña manda la marca que leyó (`x-valuaxis-base`, `x-valuaxis-pestana`); si otra guardó después, la ruta (`withSaveMark`) responde 409 `STALE_SAVE` sin escribir y el editor pregunta (`save-conflict-dialog.tsx`): «Ver lo guardado», «Cargar lo guardado», «Guardar lo mío de todos modos» o «Ahora no». El autoguardado pregunta una vez y se detiene. Los comparables se guardan uno por uno y no llevan marca.
