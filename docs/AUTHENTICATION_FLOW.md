# Authentication Flow

Flujos existentes:

- registro manual;
- login manual;
- verificacion de correo;
- recuperacion y restablecimiento de contrasena;
- logout;
- sesiones propias con cookie;
- proveedor de email seleccionable por `EMAIL_PROVIDER`.

Separacion actual:

- `features/auth/services/authentication.service.ts`
- `features/auth/services/authorization-context.service.ts`
- `features/auth/services/organization-access.service.ts`
- `features/auth/services/session.service.ts`
- `features/auth/rules`
- `features/auth/repositories`

## Alta, invitación y verificación del correo

- **«Crear cuenta» (`/registro`)** envía lo que tiene en su estado (`register-form.rules.ts`), no lo que traen las casillas del navegador: una respuesta con errores no borra ningún dato ni casilla. Las mismas reglas del servidor se revisan antes de enviar; el resumen de errores sale junto al botón y el primer campo con error recibe el foco. El texto a medio llenar vive en `sessionStorage` (solo esa pestaña; nunca la contraseña ni una casilla) y se borra en la pantalla de verificación.
- **Invitación a un despacho:** el enlace del correo es `/organizacion/invitaciones/<token>`. Sin sesión lleva a `/registro?invitacion=<token>`: el correo de la invitación fijo, sin «Organización», y la liga para iniciar sesión si ya hay cuenta. El despacho que invitó se guarda en `JPerfilProfesional.invitacion`; al confirmar el correo, la cuenta usa su invitación pendiente de ese despacho (la más reciente, si se reenvió) y entra con su rol. El enlace por sí solo no une a nadie: hace falta demostrar el correo. Si la invitación ya venció o se canceló, la cuenta queda con su espacio personal. Con Google, la unión ocurre al volver de Google si el correo es el invitado.
- **Verificación (`/verificar-correo`):** «Reenviar el enlace» (la respuesta es la misma exista o no la cuenta) y «cambiarlo» si se escribió mal, que pide la contraseña, solo toca cuentas sin verificar, invalida los enlaces enviados al correo anterior y queda en la auditoría (`PENDING_EMAIL_CHANGED`). Límites: 10 por hora por IP y 3 por hora por correo, más los bloqueos del inicio de sesión para la contraseña. Un enlace de verificación solo sirve para el correo al que se envió.

## Google OAuth

Google OAuth esta integrado mediante proveedor encapsulado y sesiones propias.

Rutas:

- `GET /api/auth/google`
- `GET /api/auth/google/callback`
- `/oauth/resultado`

Variables:

- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `GOOGLE_REDIRECT_URI`
- `APP_URL`

Callback local:

- `http://localhost:3000/api/auth/google/callback`

Callback futuro de produccion:

- `https://devpware.network/api/auth/google/callback`

Scopes usados:

- `openid`
- `email`
- `profile`

Flujo:

1. El boton "Continuar con Google" navega a `/api/auth/google`.
2. El backend genera `state` y `nonce` seguros.
3. Solo guarda hashes en `SolicitudOAuth`.
4. Google devuelve `code` y `state` al callback.
5. El backend consume el `state` una sola vez.
6. El backend intercambia `code` por tokens en servidor.
7. El `id_token` se valida con firma JWK, issuer, audience, expiracion y nonce.
8. Se vincula identidad existente, se vincula por correo verificado o se crea usuario con onboarding manual.
9. Se crea `Sesion` propia y cookie local.
10. Se redirige al dashboard.

Politica de vinculacion:

- Si existe identidad `GOOGLE + sub`, se usa ese usuario si puede acceder.
- Si no existe identidad y el correo verificado ya existe, se vincula al usuario existente.
- Si el correo no esta verificado, se rechaza.
- Si hay conflicto de identidad Google, se rechaza.

Politica de onboarding:

- Usuarios nuevos por Google reutilizan la politica del registro manual: usuario activo, organizacion personal, membresia y rol `ADMINISTRADOR`.
- Si un usuario existente no tiene membresia activa, se crea una organizacion personal siguiendo la misma regla.

Errores publicos:

- `oauth_cancelled`
- `oauth_invalid_state`
- `oauth_expired`
- `oauth_provider_error`
- `oauth_email_unverified`
- `oauth_account_blocked`
- `oauth_account_conflict`
- `oauth_session_error`
- `oauth_unknown_error`

## Email

El contrato activo es `EmailService` y se resuelve desde una unica factoria:

- `EMAIL_PROVIDER=development`: usa `DevelopmentEmailService` y no envia correos reales.
- `EMAIL_PROVIDER=resend`: usa `ResendEmailService` con la API REST de Resend (producción).
- `EMAIL_PROVIDER=ses`: usa `AmazonSesEmailService` con `@aws-sdk/client-sesv2` (respaldo).

Variables de configuración para Resend:

- `EMAIL_PROVIDER=resend`
- `RESEND_API_KEY`
- `EMAIL_FROM_ADDRESS`
- `EMAIL_FROM_NAME`
- `EMAIL_REPLY_TO` (opcional)
- `APP_URL`

Si un correo de restablecimiento no sale, la respuesta es la misma que para un correo desconocido y el error queda en el log (`[PASSWORD_RESET_EMAIL]`).

Variables de configuración para SES:

- `EMAIL_PROVIDER=ses`
- `AWS_SES_REGION`
- `AWS_SES_ACCESS_KEY_ID`
- `AWS_SES_SECRET_ACCESS_KEY`
- `EMAIL_FROM_ADDRESS` y `EMAIL_FROM_NAME` (o `SES_FROM_EMAIL` y `SES_FROM_NAME`)
- `APP_URL`

Durante la migracion se mantienen `AWS_REGION`, `AWS_ACCESS_KEY_ID` y `AWS_SECRET_ACCESS_KEY` como compatibilidad temporal.

Los enlaces se construyen con `APP_URL`:

- `/verificar-correo?token=...`
- `/restablecer-contrasena?token=...`

El envio de correo no consume tokens, no verifica cuentas automaticamente y no cambia la expiracion existente.
