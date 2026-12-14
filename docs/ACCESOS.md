# Accesos, cuentas y llaves de la operación

Quién tiene qué acceso a la infraestructura (servidor, AWS, Backblaze, Hostinger, correo) y cómo se guardan y rotan las llaves. No trata de las cuentas de los usuarios de la app: eso está en [CUENTAS.md](CUENTAS.md). Quién es dueño de cada cuenta está en [INFRAESTRUCTURA.md](INFRAESTRUCTURA.md), «Propiedad de las cuentas».

Este documento nombra roles, no personas: **el dueño** (dueño de las cuentas y de la empresa), **el operador** (operador de infraestructura; durante el proyecto, el equipo de Aron) e **imSoft** (desarrollo de la aplicación). Nunca se escriben aquí, en el repositorio ni en un chat contraseñas, llaves, códigos de respaldo ni correos de recuperación.

## 1. Reglas

1. **Las cuentas son de la empresa.** Se registran con el correo de la empresa, nunca con un correo personal ni con uno del operador.
2. **El correo raíz es la llave de todo.** Casi todas las cuentas se recuperan por correo, y quien controle la cuenta de Hostinger controla el buzón, el VPS, sus respaldos y el dominio. Las dos llevan verificación en dos pasos por app (TOTP) y códigos de respaldo impresos.
3. **El dueño guarda todas las llaves.** El operador e imSoft reciben solo lo que necesitan para su tarea, con su propio usuario, y se les retira al terminar.
4. **El servidor no guarda nada que abra o borre respaldos.** Solo la llave pública de `age` y una llave de B2 que solo sube archivos ([RESPALDOS.md](RESPALDOS.md)).
5. **Cada persona, su usuario y su llave.** Nada de llaves compartidas: usuarios IAM nominales con MFA en AWS, una llave SSH por persona en el servidor.
6. **Mínimo privilegio en las llaves de servicio.** La llave de la app en S3 no puede borrar versiones ni cambiar el versionado o las políticas; la de B2 del servidor solo tiene `writeFiles`; la de Resend solo envía, limitada al dominio.
7. **Nada de agentes de terceros con privilegio de root sin necesidad.** Cada programa que corre como root en el servidor amplía lo que un tercero puede hacer en él; por eso el servidor no lleva el agente de seguridad opcional del proveedor del VPS. Los parches de seguridad se aplican solos (`unattended-upgrades`) y el servidor se reinicia a las 05:30 solo cuando un parche lo requiere.
8. **Lo que no se puede perder, en papel, en dos lugares y separado.** La llave privada de respaldos y los códigos de recuperación de las cuentas van en sobres cerrados **distintos**: quien encuentre uno no tiene a la vez la llave de los respaldos y el acceso a las cuentas (sección 3).

## 2. Cuentas y quién entra

| Cuenta o recurso | Dueño | Operador durante el proyecto | imSoft | Al terminar el proyecto |
|---|---|---|---|---|
| Correo raíz de la empresa | Dueño | Sin acceso | Sin acceso | — |
| Hostinger (hPanel: VPS, dominio, correo) | Dueño | Acceso delegado o usuario propio; llave SSH propia | Según lo que otorgue el dueño | Retirar el acceso y sus llaves SSH |
| Servidor (SSH) | Dueño (usuario de emergencia `valuaxis-admin`) | Usuario propio con `sudo`, en `ssh-users` | Según lo que otorgue el dueño | Borrar sus llaves de `authorized_keys` y sacarlo de `ssh-users` |
| AWS (S3; SES de respaldo) | Dueño (usuario raíz) | Usuario IAM nominal con MFA | Usuario IAM nominal con MFA | Eliminar los usuarios IAM; rotar la llave de la app |
| Backblaze B2 | Dueño | **Sin acceso a la consola** (acompaña por pantalla compartida) | Sin acceso | Rotar la llave de subida del servidor |
| healthchecks.io (opcional) | Dueño | Recibe las alertas | — | Quitar su correo de las alertas |
| Resend, Stripe, Google, Twilio, Facturapi | Dueño | Lo que requiera la tarea | Lo que requiera la tarea | Rotar las llaves que conocieron |
| GitHub (organización) | Valuaxis | Miembro | Miembro | Según contrato |

Lo que exige la consola de B2 (crear el bucket, la retención y las llaves) lo hace el dueño, acompañado por el operador.

## 3. Inventario de secretos

| Secreto | Para qué | Dónde vive | ¿En el servidor? | Rotación |
|---|---|---|---|---|
| Llave privada `age` | Abrir los respaldos | Gestor del dueño + sobres de respaldos | **Nunca** | Solo si se expone |
| Llave pública `age` | Que el servidor cifre | `/etc/valuaxis/age-recipients.txt` + sobres de respaldos | Sí (no es secreta) | Con la privada |
| Correo raíz: contraseña y códigos 2FA | Recuperar todas las cuentas | Gestor + sobres de cuentas | No | Si hay sospecha |
| Hostinger: contraseña y códigos 2FA | VPS, respaldos de Hostinger, dominio, buzones | Gestor + sobres de cuentas | No | Anual |
| B2: contraseña y códigos 2FA | Consola de B2 | Gestor + sobres de cuentas | No | Anual |
| Llave maestra de B2 | Crear llaves | **No se guarda**: se genera para la tarea | No | Cada uso |
| Llave de subida de B2 (solo `writeFiles`) | Que el servidor suba respaldos | `/etc/valuaxis/offsite.env` (600) | Sí: solo sube | Anual y al terminar el proyecto |
| Llave de lectura de B2 (opcional) | Prueba de restauración por línea de comandos | Solo el gestor del dueño | **Nunca** | Anual |
| AWS raíz: contraseña y MFA | Cuenta de AWS | Gestor + sobres de cuentas | No | Anual |
| Llave IAM de la app (S3) | La app en producción | `production.env` | Sí | 90 días y al terminar el proyecto |
| `production.env` completo (base, sesiones, APIs) | Reconstruir la app | Servidor + copia cifrada en B2 | Sí | Con cada secreto que contiene |
| Llaves SSH | Entrar al servidor | La privada, cada persona en su equipo | Solo las públicas | Al salir alguien |
| Contraseña de `sudo` de `valuaxis-admin` | Acceso de emergencia del dueño | Gestor + sobres de cuentas | Solo su hash | Si hay sospecha |
| URL de ping de healthchecks (opcional, `HC_URL`) | Avisar que el respaldo corrió | `/etc/valuaxis/offsite.env` | Sí (no abre ni borra nada) | Si se abusa |

**Gestor de contraseñas:** el que el dueño ya use, con su propia verificación en dos pasos. Si el operador necesita un secreto, el dueño lo comparte para la tarea y se rota al terminar.

**Sobres impresos.** Dos juegos iguales, firmados y fechados: uno en la oficina (bajo llave) y otro fuera (domicilio o caja de seguridad), para que un incendio o un robo no se lleve los dos. Cada juego tiene **dos sobres cerrados por separado**:

| Sobre | Contenido |
|---|---|
| Respaldos | Llave privada y pública de `age`, nombre del bucket de B2 y una línea: «Para restaurar: docs/RESPALDOS.md, o llamar al proveedor técnico vigente» |
| Cuentas | Códigos de respaldo 2FA del correo raíz, su correo de recuperación, Hostinger, B2 y AWS raíz |

Las contraseñas no van en los sobres: van en el gestor. Un sobre abierto sin explicación se trata como expuesto (sección 7).

## 4. Rotar una llave

Regla general: crear la nueva, ponerla en `production.env`, recrear la app (`docker compose … up -d valuos-app`; `docker restart` no relee el archivo), probar y **solo entonces** revocar la vieja.

| Llave | Dónde se rota | Cuidado |
|---|---|---|
| IAM de la app (S3) | Consola de AWS → IAM → el usuario de la app → *Security credentials* | Si la app no tiene llaves por servicio (`AWS_S3_*`, `AWS_SES_*`), `AWS_ACCESS_KEY_ID` y `AWS_SECRET_ACCESS_KEY` sirven a S3 y a SES: cambiar la general afecta a los dos |
| Resend | Panel de Resend (permiso solo de envío) | [OPERACION.md](OPERACION.md), sección 12 |
| Stripe | Lo hace el dueño: la cuenta es compartida con su tienda | No tocar sus otras llaves ni su configuración ([OPERACION.md](OPERACION.md), sección 8) |
| `ACCREDITATION_HASH_SECRET` | `production.env` | Cambiarla invalida los hashes guardados: solo si se expuso |
| Llave de subida de B2 | CLI `b2` en la PC del dueño | Crear la nueva con solo `writeFiles`, cambiar `offsite.env`, probar, borrar la vieja |
| SSH | `authorized_keys` del usuario | Tener otra sesión abierta mientras se cambia |

## 5. Acceso SSH y acceso de emergencia

**Política de SSH** (`/etc/ssh/sshd_config.d/`):

- `PermitRootLogin no`, `PasswordAuthentication no`, `KbdInteractiveAuthentication no`: se entra solo con llave y con un usuario propio.
- `AllowGroups ssh-users`: solo entran los usuarios de ese grupo.
- Excepción documentada: la consola web del proveedor entra como root desde su dirección interna (un bloque `Match Address` al final del archivo), para que siga sirviendo como entrada de emergencia. Root sigue cerrado desde Internet.

**Usuario de emergencia del dueño (`valuaxis-admin`):**

1. El dueño genera en **su** PC una llave `ssh-keygen -t ed25519 -C valuaxis-admin -f ~/.ssh/valuaxis-admin`, con frase de paso, y entrega solo el `.pub`. La llave privada nunca pasa por el operador.
2. En el servidor se crea el usuario `valuaxis-admin` en los grupos `sudo` y `ssh-users`, con esa llave pública. La contraseña de `sudo` la teclea el dueño y la guarda en su gestor y en el sobre de cuentas.
3. Se prueba con el dueño presente: `ssh -i ~/.ssh/valuaxis-admin valuaxis-admin@<ip-del-servidor>` y `sudo -v`.

Reversa: `deluser --remove-home valuaxis-admin`.

**Antes de cambiar la política de SSH** (agregar o quitar a alguien, cambiar `AllowGroups` o el acceso de root):

```bash
getent group ssh-users    # deben aparecer el usuario del operador y valuaxis-admin
sshd -t                   # la configuración es válida
```

Recargar `sshd` con una segunda sesión abierta y no cerrarla hasta comprobar que se puede entrar de nuevo con cada usuario de `ssh-users` y por la consola web del proveedor.

## 6. Al terminar el proyecto (salida del operador)

- [ ] `age`: si hubo un segundo destinatario del operador, borrar su línea de `age-recipients.txt` (lo ya subido con esa llave caduca solo en ~36 días).
- [ ] B2: borrar la llave de subida, crear una nueva igual y actualizar `offsite.env`.
- [ ] AWS: eliminar el usuario IAM del operador y rotar la llave de la app.
- [ ] Hostinger: retirar el acceso delegado.
- [ ] Servidor: borrar sus llaves SSH y sacarlo de `ssh-users` (antes, `getent group ssh-users` debe mostrar a `valuaxis-admin`).
- [ ] healthchecks: quitar su correo de las alertas.
- [ ] `production.env`: rotar los secretos que el operador conoció (base de datos, sesiones, APIs).
- [ ] Prueba de restauración hecha por el dueño o el nuevo proveedor, sin ayuda del operador.
- [ ] Acta de entrega firmada con la fecha de cada paso.

## 7. Si se pierde algo

| Si se pierde… | Qué pasa | Qué hacer |
|---|---|---|
| La llave privada `age` (las tres copias) | Los respaldos de B2 ya no se pueden abrir | Generar un par nuevo y cambiar la llave pública en el servidor ese día. Mientras, quedan el respaldo semanal de Hostinger y los volcados locales |
| Una copia de la llave privada | Nada, si quedan las otras | Reimprimir. Si el sobre pudo abrirse o copiarse (robo), tratarla como expuesta: par nuevo, y conservar la vieja hasta que caduquen los ~36 días |
| El sobre de cuentas (robo) | Quien lo tenga puede intentar recuperar las cuentas | Generar códigos de respaldo nuevos en cada cuenta y reimprimir; revisar los accesos recientes |
| El acceso al correo raíz | Se pierde la vía de recuperación de todo | Códigos del sobre de cuentas; su correo de recuperación; desde hPanel, el dueño puede quitar el 2FA del buzón y cambiar su contraseña |
| El teléfono con la app 2FA | No se entra a las cuentas con 2FA | Entrar con los códigos impresos, registrar el teléfono nuevo y reimprimir códigos. Si fue robo, cambiar contraseñas |
| El servidor comprometido | El atacante ve la base viva y los volcados locales | [INCIDENTES.md](INCIDENTES.md), «Sospecha de acceso indebido» |
| La cuenta de B2 tomada | Puede descargar archivos, pero siguen cifrados; no puede acortar el bloqueo, sí cerrar la cuenta | Soporte de Backblaze; cambiar contraseña y 2FA |
| La cuenta de Hostinger tomada | Controla VPS, respaldos de Hostinger, dominio y correo | Soporte de Hostinger; los respaldos de B2 siguen fuera de su alcance |

## 8. Calendario

| Frecuencia | Actividad | Quién |
|---|---|---|
| Diario (automático) | healthchecks.io, si está configurado, avisa por correo si la copia fuera del servidor no llegó; sin él, revisar `/var/log/valuos-offsite.log` | healthchecks.io → dueño y operador |
| Mensual | Prueba de restauración ([RESPALDOS.md](RESPALDOS.md)); confirmar que los sobres siguen cerrados y en su lugar | Dueño + operador |
| Trimestral | Teclear la llave privada desde el sobre de respaldos (y volver a cerrarlo); revisar usuarios y llaves en B2, AWS, Hostinger y `ssh-users` | Dueño |
| Anual | Contraseñas de B2, AWS raíz y Hostinger; llave de subida de B2; revisar este documento | Dueño |
| Por evento | Salida de una persona, sobre expuesto, sospecha de compromiso, fin del proyecto | Dueño |
