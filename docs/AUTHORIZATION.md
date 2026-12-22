# Autorización

## Fuente de verdad

Los permisos viven en la base de datos: `Rol`, `Permiso` y `PermisoRol`. Las migraciones 004 y 028 siembran los roles `ADMINISTRADOR`, `VALUADOR`, `REVISOR` y `CONSULTA` con sus permisos. Los roles son datos editables; el código no depende de sus nombres.

Al resolver la sesión, `getCurrentUser()` devuelve el usuario con `role` y `permissions`: los permisos activos de su rol en la organización activa.

Las claves están en `AUTH_PERMISSIONS` (`src/features/auth/model.ts`):

| Clave | Permiso |
|---|---|
| `viewValuations` | `AVALUO_VER` |
| `createValuations` | `AVALUO_CREAR` |
| `editValuations` | `AVALUO_EDITAR` |
| `reviewValuations` | `AVALUO_REVISAR` |
| `concludeValuations` | `AVALUO_CONCLUIR` |
| `exportValuations` | `AVALUO_EXPORTAR` |
| `purgeValuations` | `AVALUO_ELIMINAR_DEFINITIVO` (migración 059; solo `ADMINISTRADOR`) |
| `manageUsers` | `USUARIO_ADMINISTRAR` |

## Cómo se aplica

- **Rutas de API:** `requireApiUser(permiso)` de `src/security/guards/api-guard.ts` al inicio de cada handler. Responde 401 sin sesión y 403 sin permiso.
- **Páginas privadas:** `requireSession()` de `src/security/guards/require-session.ts` redirige a `/iniciar-sesion` sin sesión. El workspace además exige `AVALUO_CREAR` para crear y `AVALUO_VER` para abrir un avalúo.
- **Servicios de imágenes:** validan permiso de ver o editar, que el avalúo sea de la organización del usuario y que no esté bloqueado.
- **Guardado de avalúo:** exige `AVALUO_EDITAR` y rechaza avalúos bloqueados, además de la validación de la ruta.
- **Interfaz:** `canEditProject` y `canExportProject` deciden qué controles se muestran. Es solo presentación: la seguridad está en el servidor.

| Ruta | Permiso |
|---|---|
| `GET /api/avaluos`, `GET /api/avaluos/[id]` | `AVALUO_VER` |
| `POST /api/avaluos` | `AVALUO_CREAR` |
| `PUT` y `DELETE /api/avaluos/[id]`, `PUT /api/avaluos/[id]/full`, `POST /api/uploads` | `AVALUO_EDITAR` |
| `/api/plantillas`, `/api/plantillas/[id]` (todos los métodos) y la página `/organizacion/plantillas` | `AVALUO_EDITAR` |
| `POST /api/avaluos/[id]/candado` y `/api/plantillas/[id]/candado` (candado de edición) | `AVALUO_EDITAR`; `liberar`, además, `USUARIO_ADMINISTRAR` |
| `PUT /api/avaluos/[id]/nombre` y `PUT /api/avaluos/[id]/estado` | `AVALUO_EDITAR` |
| `GET /api/organizacion/despacho/identificacion-avaluos` | `AVALUO_VER` |
| `PUT /api/organizacion/despacho/identificacion-avaluos` y `PUT /api/organizacion/despacho/estados-avaluos` | `USUARIO_ADMINISTRAR` |
| `POST /api/avaluos/[id]/conclude` | `AVALUO_CONCLUIR` |
| `GET /api/avaluos/[id]/export` | `AVALUO_EXPORTAR` |
| `GET /api/exportar/avaluos` («Exportar a Excel» de la lista), `GET /api/avaluos/[id]/historial` | `AVALUO_VER` |
| `GET /api/avaluos/[id]/historial/pdf/[fileId]` y `/avaluos/<uuid>/dictamen?version=<n>` (versión anterior en solo lectura) | `AVALUO_EXPORTAR` |
| `POST /api/avaluos/[id]/restaurar` (papelera) | `AVALUO_EDITAR` |
| `DELETE /api/avaluos/[id]/definitivo` («Eliminar definitivamente») | `AVALUO_ELIMINAR_DEFINITIVO` |
| `POST /api/avaluos/[id]/revision`: `enviar` | `AVALUO_EDITAR` |
| `POST /api/avaluos/[id]/revision`: `aprobar` y `regresar` | `AVALUO_REVISAR` |

Las rutas que escriben en un avalúo (o en el documento de una plantilla) responden además 409 `EDIT_LOCKED` a quien no está dentro de él (ver ARCHITECTURE.md).

### Papelera y revisión (AUD-14, 13 nov 2026)

- **Eliminar** (`AVALUO_EDITAR`) manda el avalúo a la papelera: sale de toda lista, búsqueda, mapa, conteo y de la base de comparables, y ninguna ruta lo abre ni lo edita (todas filtran `BActivo` y `DFechaEliminacion`). Se restaura durante 30 días con el mismo permiso. **Eliminar definitivamente** exige `AVALUO_ELIMINAR_DEFINITIVO`, que la migración 059 da solo a `ADMINISTRADOR`, y que la persona escriba el folio. Abrir la papelera elimina definitivamente los que pasaron sus 30 días.
- **Revisión:** quien edita (`VALUADOR`, `ADMINISTRADOR`) envía a revisión; quien revisa (`REVISOR`, `ADMINISTRADOR`) aprueba o regresa a edición con motivo. El sistema avisa y no impide: el valuador puede seguir editando un avalúo en revisión, y concluir sigue dependiendo solo de `AVALUO_CONCLUIR` (aprobado o no). Reabrir borra la aprobación: la versión nueva se revisa otra vez.

El aislamiento entre organizaciones sigue dependiendo de que cada consulta filtre por `IdOrganizacion`.

## Equipos

Una organización es `PERSONAL` (la que recibe cada usuario al registrarse, como `ADMINISTRADOR`) o `TEAM`. Los miembros de una organización ven todos sus avalúos; su rol decide qué pueden hacer. El código está en `src/features/team/`.

- **Crear el equipo:** en `/organizacion/equipo`, un administrador pone el nombre del despacho y su espacio personal se vuelve `TEAM`. Sus avalúos se quedan en él. Solo se invita a organizaciones `TEAM`.
- **Invitar:** correo y rol (`ADMINISTRADOR`, `VALUADOR`, `REVISOR` o `CONSULTA`). Se guarda en `InvitacionOrganizacion` (migración 034) con el hash del token; vence en 7 días. Hay una sola invitación pendiente por correo y equipo: reenviar revoca la anterior y el enlace viejo deja de servir. El administrador ve el enlace para compartirlo a mano, y si el correo no sale la invitación se conserva. Máximo 30 invitaciones por equipo y hora.
- **Aceptar:** en `/organizacion/invitaciones/<token>` o desde el aviso del tablero. Exige sesión con una cuenta del mismo correo invitado; como el login exige correo verificado, eso prueba que el correo es suyo. Crea o reactiva la membresía con el rol y cambia la sesión al equipo.
- **Administrar:** cambiar el rol o dar de baja. Nadie cambia su propio acceso, el propietario (`IdUsuarioPropietario`) no se puede cambiar, y siempre queda al menos un administrador. La baja desactiva la membresía: la sesión valida la membresía en cada petición, así que el acceso se pierde en ese momento.
- **Inicio de sesión:** abre el primer equipo del usuario; si no tiene, su espacio personal. El selector del encabezado cambia entre los dos.

| Ruta | Permiso |
|---|---|
| `GET` y `PATCH /api/organizacion/equipo`, `POST /api/organizacion/equipo/invitaciones`, `POST` y `DELETE /api/organizacion/equipo/invitaciones/[id]`, `PATCH` y `DELETE /api/organizacion/equipo/miembros/[id]` | `USUARIO_ADMINISTRAR` |
| `GET` y `POST /api/organizacion/invitaciones` | Sesión; solo invitaciones al correo del usuario |
| `GET /api/notificaciones`, `POST /api/notificaciones/leidas`, `GET` y `PATCH /api/cuenta/preferencias` | Sesión; solo las notificaciones y preferencias de la propia persona, en el despacho abierto o personales |
| `GET` y `PATCH /api/cuenta/consentimientos`, `POST /api/cuenta/consentimientos/aceptar` | Sesión; solo las casillas y aceptaciones de la propia persona ([LEGAL.md](LEGAL.md)) |

## Operador de la plataforma

El operador es quien opera la instalación (el dueño del servicio), no un rol de un despacho. No existe en la base: sale de la variable `OPERATOR_EMAILS` (correos separados por comas, sin distinguir mayúsculas). Sin ella nadie es operador. El operador sigue siendo un usuario normal de sus propios despachos, con su rol en cada uno; ser operador **solo** abre las páginas y rutas de `/operador/**`, nunca los avalúos de otros. Además recibe por correo el aviso de cada solicitud de acreditación nueva, para resolverla desde la página de la persona ([ACREDITACION.md](ACREDITACION.md#revisión-desde-el-panel-del-operador)). Código: `src/features/operator/` y `src/security/guards/operator-guard.ts`.

Por indicación del abogado del cliente, el operador puede saber **quién** es cada persona (si una autoridad pregunta quién hizo un avalúo), pero **no** tiene acceso a sus avalúos ni a su contenido. Por eso el registro solo lee de los avalúos dos conteos (creados y concluidos); ni títulos, ni clientes, ni folios, ni enlaces.

- **Cómo se verifica:** en el servidor, en cada petición: sesión válida, correo verificado y correo en `OPERATOR_EMAILS`. La interfaz solo decide si muestra «Usuarios de la plataforma» en el menú de la cuenta.
- **Quien no es operador recibe 404**, no 403, para no revelar que la página existe; su intento queda en la auditoría (`ACCESO_DENEGADO`, acción `OPERATOR_ACCESS_DENIED`).
- **Auditoría:** cada vista y cada exportación se registran con quién, cuándo, IP, navegador y lo que se buscó (`EXPORTACION`, acciones `OPERATOR_USER_DIRECTORY_VIEW` y `OPERATOR_USER_DIRECTORY_EXPORT`). La consulta está en [OPERACION.md](OPERACION.md) §14.
- **Límite:** 5 exportaciones por operador por minuto.

| Ruta | Permiso |
|---|---|
| `/operador/usuarios`, `GET /api/operador/usuarios/exportar` | Operador (`OPERATOR_EMAILS`); cualquier otra persona, 404 |
| `/operador/cuentas`, `POST /api/operador/cuentas` (bajas y suspensiones, [CUENTAS.md](CUENTAS.md)) | Operador (`OPERATOR_EMAILS`); cualquier otra persona, 404 |
| `/operador/usuarios/<id>`, `POST /api/operador/usuarios/<id>/beneficios` (regalos y descuentos, [COBRO.md](COBRO.md#regalos-y-descuentos-del-operador)) | Operador (`OPERATOR_EMAILS`); cualquier otra persona, 404 |
| `POST /api/operador/usuarios/<id>/acreditacion` (aprobar, rechazar o revocar la acreditación, [ACREDITACION.md](ACREDITACION.md#revisión-desde-el-panel-del-operador)) | Operador (`OPERATOR_EMAILS`); cualquier otra persona, 404. 30 decisiones por operador por minuto; cada una en la auditoría (`OPERATOR_ACCREDITATION_*`) |

## Quien publica el blog

El blog del sitio ([BLOG.md](BLOG.md)) lo lee cualquiera, sin sesión. Lo escribe solo quien está en `BLOG_PUBLISHER_EMAILS` (correos separados por comas, sin distinguir mayúsculas; vacía, nadie), con sesión y correo verificado. Es una lista aparte de `OPERATOR_EMAILS`: publicar no abre ninguna página del operador ni datos de usuarios o avalúos, y un operador no publica salvo que también esté en la lista. Se revisa en el servidor en cada petición (`src/security/guards/blog-publisher-guard.ts`); quien no está recibe 404 y queda en la auditoría (`ACCESO_DENEGADO`, acción `BLOG_ACCESS_DENIED`).

| Ruta | Permiso |
|---|---|
| `/publicaciones/**`, `/api/publicaciones/**`, la portada de un borrador en `/api/blog/portadas/<id>` | Quien publica (`BLOG_PUBLISHER_EMAILS`); cualquier otra persona, 404; sin sesión, las páginas llevan a iniciar sesión |
| `/blog`, `/blog/<slug>`, `/blog/rss.xml`, la portada de una publicación visible | Pública |

## Pendiente

- **Mandar a la papelera** exige `AVALUO_EDITAR`, igual que antes; solo eliminar definitivamente tiene permiso propio (`AVALUO_ELIMINAR_DEFINITIVO`). Si el despacho quiere restringir también la papelera, se usa ese mismo permiso con otra migración.
- **Planes y límites de uso** (`Plan`, `FuncionalidadPlan`, `Suscripcion`) no se aplican. Se implementan con el cobro en Stripe.
