# Operación del servidor

Procedimientos para el VPS de producción descrito en [INFRAESTRUCTURA.md](INFRAESTRUCTURA.md). Todos se corren como root en la consola del servidor. Los que modifican algo piden respaldo previo.

Relacionados: [RESPALDOS.md](RESPALDOS.md) (respaldos y recuperación), [INCIDENTES.md](INCIDENTES.md) (qué hacer cuando algo falla) y [ACCESOS.md](ACCESOS.md) (cuentas, llaves y rotación).

## 1. Respaldo diario de la base

> **Nota posterior (21 nov 2026):** en el servidor ya existía el respaldo diario con el timer de systemd `valuaxis-db-backup.timer` (hacia las 02:32, volcados en `/srv/backups/valuos/database/daily/`); el cron de las 03:30 de abajo se quitó y **no debe instalarse**. El diseño, la prueba de restauración, los volcados manuales (siempre con `umask 077`) y la copia fuera del servidor están en [RESPALDOS.md](RESPALDOS.md). Lo que sigue queda como referencia de la instalación original; la copia manual de abajo usa `database/daily/` y un usuario de `ssh-users`.

Instalar una vez:

```bash
mkdir -p /opt/apps/valuos/scripts
# Copiar scripts/ops/backup-db.sh y scripts/ops/restore-test.sh del repositorio a esa carpeta.
chmod +x /opt/apps/valuos/scripts/*.sh
/opt/apps/valuos/scripts/backup-db.sh          # primera corrida manual
/opt/apps/valuos/scripts/restore-test.sh       # comprueba que el respaldo se restaura
echo '30 3 * * * root /opt/apps/valuos/scripts/backup-db.sh >> /var/log/valuos-backup.log 2>&1' > /etc/cron.d/valuos-backup
```

- Corre todos los días a las 3:30 y conserva 14 días en `/srv/backups/valuos`.
- Cada volcado se verifica con `pg_restore --list` antes de darse por bueno.
- **Copia fuera del servidor:** un respaldo que vive en el mismo disco no protege contra perder el servidor. La copia cifrada fuera del servidor está en [RESPALDOS.md](RESPALDOS.md), sección 3. Si hace falta bajar un volcado a mano, se hace con un usuario de `ssh-users` (root no entra por SSH):

```bash
# En el servidor, como root: copiar el volcado al home del usuario
umask 077
cp /srv/backups/valuos/database/daily/<volcado>.dump /home/<usuario>/
chown <usuario>: /home/<usuario>/<volcado>.dump
# En la PC, como ese usuario; después borrar la copia del home en el servidor
scp <usuario>@<ip-del-servidor>:<volcado>.dump ~/Respaldos/valuaxis/
```

- Probar la restauración una vez al mes con `restore-test.sh`. No toca la base de producción.

## 2. Desplegar una versión nueva

1. Respaldo manual: `/opt/apps/valuos/scripts/backup-db.sh`.
2. Actualizar el código en `/opt/apps/valuos/repository` al commit a desplegar.
3. Revisar la configuración con las variables reales:

   ```bash
   docker run --rm --env-file /opt/apps/valuos/secrets/production.env \
     -v /opt/apps/valuos/repository:/app -w /app node:24 \
     sh -c "corepack enable && pnpm install --frozen-lockfile --ignore-scripts && pnpm env:check"
   ```

   Si reporta variables inválidas, corregirlas antes de seguir: el servidor no arrancaría.
4. Migraciones. Primero ver cuáles registra la base:

   ```bash
   docker exec valuos-database-migrated psql -U devpware_avaluos_user -d devpware_avaluos_local \
     -Atc 'select migration_name from _prisma_migrations order by finished_at' | tail -3
   ```

   - Si aparecen las migraciones anteriores, aplicar las nuevas con `pnpm exec prisma migrate deploy` usando el `DATABASE_URL` de producción. Hoy son tres: `031_conciliar_esquema`, `032_motor_calculo` y `033_resumen_metodo`.
   - Si la tabla `_prisma_migrations` no existe, la base se creó sin Prisma Migrate: no correr `migrate deploy` a ciegas. Las migraciones 031, 032 y 033 son idempotentes y se pueden aplicar directo, en orden, con `psql -f prisma/migrations/<carpeta>/migration.sql`. Después se marca cada una como aplicada con `prisma migrate resolve --applied <carpeta>`.
5. Reconstruir y levantar la app:

   ```bash
   cd /opt/apps/valuos/deployment
   docker compose -f compose.production.yml -f compose.migrated-db.yml up -d --build valuos-app
   docker logs --tail 50 valuos-app
   ```

6. Probar en el navegador: iniciar sesión, abrir un avalúo, guardar, subir una imagen y exportar el PDF.

### 2.1 Imagen con pnpm (una sola vez)

Desde septiembre de 2026 el proyecto usa pnpm y ya no tiene `package-lock.json`. El Dockerfile que estaba en el servidor (`deployment/dockerfiles/Dockerfile.production`) hace `npm ci` y ya no compila. El nuevo vive en el repositorio, en [deployment/Dockerfile.production](../deployment/Dockerfile.production), junto con un `.dockerignore` en la raíz. Hace lo mismo que el anterior (mismo usuario `nextjs`, puerto 3000 y carpeta `public/uploads`), pero:

- Usa Node 24 y pnpm a través de corepack.
- Copia `pnpm-workspace.yaml` antes de instalar: ese archivo autoriza los scripts de compilación de `sharp` y Prisma.
- Arranca con `node_modules/.bin/next start`, sin pnpm, para que corepack no intente descargarlo al arrancar.

En el primer despliegue con esta versión, apuntar `compose.production.yml` al Dockerfile del repositorio:

```yaml
  valuos-app:
    build:
      context: /opt/apps/valuos/repository
      dockerfile: deployment/Dockerfile.production
```

Con eso, el Dockerfile del servidor queda sin uso: los cambios a la imagen entran por PR como el resto del código. Dentro del contenedor, las migraciones se corren con `node_modules/.bin/prisma migrate deploy` y la revisión de variables con `node --import tsx scripts/check-env.ts`.

La imagen incluye Chromium (`CHROMIUM_PATH=/usr/bin/chromium`) para generar el dictamen en PDF en el servidor; pesa alrededor de 2.6 GB. No hace falta ninguna variable nueva en `production.env`.

**Fuentes del PDF.** El dictamen trae sus propias letras (Geist y las que elige el valuador, servidas desde nuestro dominio); lo que esas no tienen lo dibuja Chromium con las fuentes del sistema de la imagen: `fonts-liberation` (hace de Arial; trae griego) y `fonts-dejavu-core` (flechas, operadores, superíndices). Un carácter que no está en ninguna sale como un recuadro con una X. Así salieron el 14 dic 2026 las letras de una fórmula pegada de Word (𝜏, 𝜑, 𝜇: «Mathematical Alphanumeric Symbols», U+1D400–1D7FF), y por eso el documento lleva una fuente propia solo para ese bloque (ver [VALUATION_SECTIONS](VALUATION_SECTIONS.md), «Letras de fórmulas pegadas de Word o Excel»). Para saber qué fuente del sistema cubre un carácter dentro de la imagen (códigos en hexadecimal):

```bash
docker run --rm --entrypoint sh devpware/valuos:local -c 'for c in 3bc 3c4 2264 1d70f f074 2705; do printf "U+%s: " $c; fc-list ":charset=$c" family | sort -u | head -1 | grep . || echo "(ninguna)"; done'
```

«(ninguna)» quiere decir que el carácter solo se imprime si lo trae una fuente del documento. Hoy salen sin fuente del sistema U+1D70F (lo cubre la fuente del documento), los caracteres privados de la fuente Symbol de Word (U+F020–F0FF, que ninguna fuente puede dibujar: el editor los convierte al escribirlos o pegarlos) y los emojis (✅ U+2705): un emoji en un texto del avalúo se imprime como recuadro. No se instaló `fonts-noto-core` para cubrirlos: en la prueba cambiaba el dibujo de más de 500 caracteres que hoy ya se imprimen (superíndices, griego extendido, ℃, №), y un avalúo concluido debe imprimirse igual. Si se agrega un paquete de fuentes a la imagen, comparar antes y después con las fuentes exactas de producción (un contenedor `node:24-bookworm-slim` con los mismos paquetes de `deployment/Dockerfile.production`).

## 3. Actualizaciones del sistema y reinicio

Se hizo así el 28 de septiembre de 2026 (37 paquetes, kernel 6.8.0-136 → 142). La plataforma estuvo fuera unos 2 minutos, durante el reinicio. Hacerlo en un horario de poco uso y avisar al cliente antes.

1. **Revisar**, sin cambiar nada: qué se va a actualizar (kernel, Docker), que Docker arranque con el servidor y que los contenedores tengan `unless-stopped`.

   ```bash
   apt list --upgradable 2>/dev/null | tail -n +2
   systemctl is-enabled docker
   docker inspect -f '{{.Name}} {{.HostConfig.RestartPolicy.Name}}' $(docker ps -q)
   ```

2. **Respaldar:** un snapshot en hPanel (VPS → Snapshots y respaldos → Nueva snapshot), que es lo único que revierte una actualización del sistema, y el volcado de la base:

   ```bash
   umask 077   # el volcado queda en modo 600
   docker exec valuos-database-migrated pg_dump -U devpware_avaluos_user -Fc devpware_avaluos_local > /srv/backups/valuos/premantenimiento-$(date +%Y%m%d-%H%M).dump
   ```

3. **Actualizar** sin preguntas, conservando los archivos de configuración propios:

   ```bash
   export DEBIAN_FRONTEND=noninteractive
   apt-get update
   apt -y -o Dpkg::Options::="--force-confdef" -o Dpkg::Options::="--force-confold" upgrade
   ```

   El aviso `apparmor.postinst: Illegal number: yes` es un error conocido del script de AppArmor en Ubuntu 24.04 y no afecta nada.

4. **Reiniciar** con `reboot`. Por la consola web de hPanel, volver a entrar a los 2 minutos.

5. **Comprobar:**

   ```bash
   uname -r
   ls /var/run/reboot-required 2>/dev/null || echo "sin reinicio pendiente"
   docker ps --format '{{.Names}}\t{{.Status}}'
   curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:3000/
   ```

   Los 4 contenedores se levantan solos y las bases quedan `healthy`. Si alguno no arranca: `docker compose -f compose.production.yml -f compose.migrated-db.yml up -d`. Si el servidor queda mal, restaurar el snapshot.

### 3.1 Limpiar imágenes viejas

Cada despliegue deja una imagen de unos 2.6 GB (`devpware/valuos:previo-…`) y caché de compilación. Conservar la actual (`local`) y la del último despliegue, y borrar las demás:

```bash
docker images devpware/valuos --format '{{.Tag}}\t{{.Size}}\t{{.CreatedSince}}'
docker rmi devpware/valuos:<etiqueta-vieja>
docker image prune -f && docker builder prune -f
```

## 4. Secciones duplicadas

Producción tiene 6 secciones duplicadas. El código ya elige la sección correcta al leer, así que no es urgente. Para limpiarlas:

1. Respaldo manual.
2. Revisar el reporte previo que incluye `scripts/repair-duplicate-valuation-sections.sql` y aplicarlo dentro de una transacción.
3. Volver a correr `scripts/diagnostico-produccion.sql`; la sección 6 debe dar 0.

## 5. Retirar el Postgres 17 y las bases sin uso

La app usa `devpware_avaluos_local` en `valuos-database-migrated`. El contenedor `valuos-database` (Postgres 17) está vacío pero sigue arriba porque `compose.production.yml` lo pone como dependencia de la app.

1. Respaldar las tres bases que no se usan, por si acaso:

   ```bash
   umask 077   # los volcados quedan en modo 600
   docker exec valuos-database pg_dump -U devpware_avaluos_user -Fc devpware_avaluos > /srv/backups/valuos/pg17_devpware_avaluos.dump
   docker exec valuos-database-migrated pg_dump -U devpware_avaluos_user -Fc devpware_avaluos_migrada > /srv/backups/valuos/devpware_avaluos_migrada.dump
   docker exec valuos-database-migrated pg_dump -U devpware_avaluos_user -Fc devpware_avaluos > /srv/backups/valuos/pg18_devpware_avaluos.dump
   ```

2. En `compose.production.yml`, cambiar el `depends_on` de `valuos-app` a `valuos-database-migrated` y quitar el servicio `valuos-database`. Acordarlo con el equipo de Aron, que mantiene ese archivo.
3. `docker compose ... up -d` y verificar que la app sigue funcionando.
4. Después de unas semanas sin problemas, borrar las bases `devpware_avaluos_migrada` y `devpware_avaluos` del contenedor nuevo.

## 6. Limpiar `production.env`

Quitar las variables que el código no usa o que solo sirvieron para el alta inicial:

- `INITIAL_ADMIN_PASSWORD`, `INITIAL_ADMIN_EMAIL`, `INITIAL_ADMIN_NAME`, `INITIAL_ORGANIZATION_NAME`, `INITIAL_ADMIN_EMAIL_VERIFIED`
- `AUTH_SECRET`, `VALUO_SESSION_SECRET`: las sesiones no usan secreto de firma.
- `UPLOAD_DIR`: producción usa S3.

Después, `pnpm env:check` (paso 2.3) y reiniciar la app.

## 7. Llaves de Google Maps (`GOOGLE_MAPS_API_KEY`, `GOOGLE_MAPS_SERVER_KEY`)

Opcionales. Las usan la sección Croquis del editor ("Ubicación y croquis del inmueble": el mapa para ubicar el inmueble sujeto, la búsqueda de direcciones y "Generar croquis de localización", que guarda los croquis de macro y microlocalización y el mapa de comparables como imágenes del avalúo; `src/features/maps/`) y la página de demostración (`src/features/demo-maps/`). Sin llave la app funciona igual: el panel avisa que los mapas no están configurados y los croquis se agregan como cualquier imagen; la demostración dibuja su propio mapa con calles de OpenStreetMap.

Google se consulta desde dos lugares distintos, y por eso conviene tener dos llaves:

| Variable | Quién la usa | API que necesita | Restricción en Google Cloud |
|---|---|---|---|
| `GOOGLE_MAPS_API_KEY` | El navegador, para el mapa interactivo del editor y de la demostración. Quien abra la página la puede ver. | Maps JavaScript API | **Aplicación:** sitios web (referentes HTTP), solo `https://valuaxissoft.com/*`. **API:** solo Maps JavaScript API. |
| `GOOGLE_MAPS_SERVER_KEY` | El servidor, para la búsqueda de direcciones (`/api/mapas/geocodificar`). Nunca sale del servidor. Desde el 25 nov 2026 los croquis ya no le piden nada a Google (ver abajo). | Geocoding API | **Aplicación:** direcciones IP, solo la IP pública del VPS (`168.231.74.90`), o ninguna si cambia de IP. **API:** solo Geocoding API (Maps Static API ya se puede quitar de la llave). |

- Una llave restringida por referente **no funciona desde el servidor**: Google rechaza las llamadas sin `Referer`. Si solo se configura `GOOGLE_MAPS_API_KEY`, el servidor la usa también para la geocodificación, así que entonces esa llave debe permitir las dos APIs y no puede llevar restricción por referente (o se le quita la restricción de aplicación, con menos protección). La separación en dos llaves es la configuración recomendada.
- Las dos son variables de **runtime**: van en `production.env` y el contenedor las lee al arrancar (`env_file`). No llevan el prefijo `NEXT_PUBLIC_`, porque la imagen se compila sin `production.env`; la página lee la del navegador en el servidor en cada petición y se la pasa al navegador.
- Para probar en local se crean llaves aparte (`http://localhost:3000/*` como referente; sin restricción de IP para la del servidor), nunca se tocan las de producción.
- Después de agregarlas o cambiarlas: `pnpm env:check` (paso 2.3) y reiniciar la app (`docker compose ... up -d valuos-app`); no hace falta reconstruir la imagen.
- **Costo:** cada búsqueda de dirección es una llamada a Geocoding API; el mapa interactivo cobra por carga de página del editor con la sección abierta. "Generar croquis de localización" ya no cuesta nada en Google: el croquis se dibuja en el servidor con nuestra copia de OpenStreetMap. Conviene fijar una cuota diaria por API en Google Cloud (APIs y servicios → Cuotas). La app limita la geocodificación a 30 búsquedas por usuario por minuto y los croquis cuentan en el límite de subidas (60 cada 10 minutos).
- **Croquis sin imágenes de Google (25 nov 2026, matriz legal 1.5 bis):** los términos de Google Maps Platform (3.2.3 a/b) no permiten guardar sus imágenes, y el croquis, la memoria y el PDF se guardan. Por eso el croquis que se guarda e imprime (macro, micro y mapa de comparables) se dibuja en el servidor con **nuestra copia de OpenStreetMap** (`devpware_calles_osm`, la misma tabla de las calles resaltadas): las calles por jerarquía con los colores del mapa estándar de OpenStreetMap, sus nombres donde caben, y encima lo de siempre (calles resaltadas, trazo libre, letreros, pines, simbología, norte) y el crédito «© colaboradores de OpenStreetMap» en una esquina (`src/features/maps/osm-base-map.ts`, `server/croquis-image.service.ts`). No se usa ningún servidor de teselas (ni el de OpenStreetMap, cuya política no permite descargas masivas ni guardarlas para otro uso): todo sale de nuestra base, sin dependencia externa ni al generar ni al imprimir. Mismo tamaño (1280 × 800) y mismos encuadres que antes. La tabla solo tiene calles con nombre (las vías sin nombre no se dibujan); mientras la tabla está vacía, el mapa base usa el respaldo de Overpass del inciso siguiente.
- **Croquis con el aspecto del mapa estándar (27 nov 2026, notas de voz del dueño de la cuenta):** el croquis salía «de un solo tono» beige. Ahora el mapa base pinta debajo de las calles las **áreas de OpenStreetMap** con los colores del mapa estándar (openstreetmap-carto, el de la tarjeta del comparable): parques y jardines, pasto, bosque, agua, ríos y arroyos, usos de suelo (habitacional, comercial, industrial, agrícola), terrenos de escuelas y hospitales, panteones, estacionamientos y, desde el zoom 15, los edificios; y las calles con el ancho y la orilla gris del mapa estándar, para que resalten. Salen de **nuestra copia** (`devpware_areas_osm`, migración 067; `src/features/maps/osm-areas.ts`, `server/areas-db.ts`); mientras esa tabla está vacía, se piden a Overpass por el servidor (caja del encuadre redondeada a 0.02°, caché de un día, 20 consultas por minuto para todo el servidor, sin edificios por debajo del zoom 16); si Overpass no responde, el croquis sale con sus calles y sin áreas, nunca con error. «Letreros» del generador muestra el mismo mapa base que se guarda. Cada croquis nuevo se marca con `JMetadatos.estilo = "2"`.
  - **Cargar o actualizar las áreas** (una vez después de desplegar la migración 067, y luego cuando se quiera refrescar, igual que las calles):

    ```bash
    docker exec valuos-app node --import tsx scripts/ops/importar-areas.ts
    ```

    Descarga `mexico-latest.osm.pbf` (~650 MB) a `/tmp` del contenedor, lee el archivo cuatro veces (índice y multipolígonos, vías de los multipolígonos, coordenadas, áreas), guarda por lotes y borra el archivo; como la de calles, se puede repetir, nunca deja la tabla vacía a medias y solo al final de una carga completa borra lo que ya no existe. No guarda datos de ningún despacho. **Medido el 27 nov 2026 en una laptop con el extracto de ese día:** 4,839,225 áreas (4,249,895 edificios y 589,330 de lo demás: 45,721 parques, 74,558 cuerpos de agua, 117,066 ríos, arroyos y canales, 48,868 zonas habitacionales…), **1.64 GB** en disco la primera vez (1.1 GB la tabla, 476 MB los índices), unos **6 minutos** de carga más la descarga, y hasta **1.9 GB** de memoria mientras corre (los edificios son la mayor parte; con `--sin-edificios`: 589,331 áreas, unos 0.4 GB en disco y 1.2 GB de memoria). Como en las calles, una actualización puede crecer la tabla hasta cerca del doble mientras PostgreSQL reutiliza el espacio. Conviene revisar antes el espacio libre del servidor (`df -h`) y la memoria del contenedor. Opciones: `--file <ruta>` (por ejemplo, el archivo que dejó `importar-calles.ts --keep`, para no descargarlo dos veces), `--bbox oeste,sur,este,norte` (solo esa zona, sin borrar nada), `--sin-edificios` (todo menos los edificios: mucho más chica y rápida; los edificios ya guardados se quedan), `--url`, `--keep`. En desarrollo: `pnpm areas:import`.
  - **Después de cargar las áreas**, redibujar los croquis de los avalúos abiertos con el nuevo aspecto (los concluidos no se tocan: conservan el croquis con que se entregó su dictamen):

    ```bash
    docker exec valuos-app node --import tsx scripts/ops/regenerar-croquis.ts --dry-run   # cuántos
    docker exec valuos-app node --import tsx scripts/ops/regenerar-croquis.ts --apply
    ```

  - **Para diagnosticar:** `docker logs valuos-app 2>&1 | grep CROQUIS`: `areas source=overpass n=…` quiere decir que la tabla está vacía y las áreas vinieron de un espejo; `areas from db failed`, que la tabla no se pudo leer (¿falta la migración 067?). Cuántas áreas hay: `docker exec valuos-database-migrated psql -U devpware_avaluos_user -d devpware_avaluos_local -Atc 'select count(*), pg_size_pretty(pg_total_relation_size($$devpware_areas_osm$$)) from devpware_areas_osm'`. Google solo se ve en pantalla, en el generador, con su atribución; a Google solo se le manda la dirección escrita en «Buscar dirección» (nunca datos del propietario o del solicitante). La vista «Satélite» y «Mapa limpio» solo cambian el mapa en pantalla.
- Los croquis quedan guardados como imágenes del avalúo: el dictamen, su PDF y los entregables no consultan a nadie ni necesitan la llave.
- **Croquis guardados antes del 25 nov 2026** (sobre imagen de Google): se redibujan con OpenStreetMap a partir de lo que guarda cada avalúo (pin, encuadre, calles resaltadas, trazo libre, letreros), en la misma llave de almacenamiento, así el documento no cambia:

  ```bash
  docker exec valuos-app node --import tsx scripts/ops/regenerar-croquis.ts --dry-run              # cuántos hay
  docker exec valuos-app node --import tsx scripts/ops/regenerar-croquis.ts --apply                # avalúos no concluidos
  docker exec valuos-app node --import tsx scripts/ops/regenerar-croquis.ts --apply --include-concluded   # también los concluidos
  ```

  `--org <id>` lo limita a una organización. Solo toca los archivos que generó el generador (`JMetadatos.uso = CROQUIS`), nunca una imagen subida a mano; marca los redibujados (`JMetadatos.base = openstreetmap`, `JMetadatos.estilo = 2`) y se puede repetir. Desde el 27 nov 2026 también redibuja los croquis de avalúos **abiertos** hechos sobre el primer mapa de OpenStreetMap (de un solo tono, sin `estilo`); en un avalúo concluido esos no se tocan nunca, ni con `--include-concluded`, que solo aplica a las imágenes de Google. Imprime solo conteos: croquis encontrados, redibujados, ya en OpenStreetMap, de avalúos concluidos sin tocar, sin ubicación, no generados y, aparte, cuántos PDF del dictamen guardados de esas versiones conservan la imagen anterior (no se borran: lo decide el operador). En desarrollo: `pnpm maps:regenerate-croquis --dry-run`.
- **Calles resaltadas (etapa 2):** las calles alrededor del pin son de OpenStreetMap y salen de **nuestra propia base** (tabla `devpware_calles_osm`, migración 061): todas las calles con nombre de México, copiadas del extracto diario de Geofabrik. Así no dependen de nadie: los espejos públicos de Overpass, de donde venían antes, fallaban casi siempre en producción (502 y tiempos de espera; `[STREETS] every Overpass mirror failed`). La consulta va siempre por el servidor (`GET /api/mapas/calles`), con caché en memoria de un día por coordenadas redondeadas y un límite de 20 consultas por usuario por minuto. Los datos son ODbL y el panel acredita a OpenStreetMap.
  - **El generador no propone calles (15 dic 2026, video «OBS CROQUIS»):** al ubicar el inmueble (buscar la dirección, mover el pin o abrir el generador de un avalúo nuevo) solo se resalta la **calle de frente**: la calle con nombre más cercana al pin, a no más de 110 m (`frontStreet`, `streets.ts`). Antes se pintaban además todas las avenidas a menos de 900 m y las calles a menos de 110 m, y una búsqueda como «Guadalajara, Jalisco.» llenaba el mapa. Si la búsqueda encuentra una ciudad, una colonia o un código postal (Google lo dice en `location_type: APPROXIMATE` o en los tipos del resultado; `isAreaResult`, `geocoding.service.ts`), el pin cae en el centro de esa zona y no se resalta ninguna, tampoco la de frente; el avalúo lo recuerda (`ubicacion.approximate` en `JCaracteristicas`, sin migración) hasta que el valuador mueva el pin o busque una dirección. Todas las demás calles las marca el valuador tocándolas. Una búsqueda en otro lugar quita las calles que estaban pintadas (eran del lugar anterior) y su aviso ofrece «Deshacer»; mover el pin las conserva. «Quitar todas», sobre la lista de calles pintadas, limpia de un clic un croquis de antes que todavía trae las propuestas (con «Deshacer»). «Proponer macro y micro» no cambió: propone los encuadres (zoom 13.25 y 15), nunca calles. Los croquis ya generados son imágenes guardadas y no cambian; un croquis en edición conserva lo que tenía pintado al abrirlo.
  - **Cargar o actualizar las calles** (una vez después de desplegar la migración 061, y luego cuando se quiera refrescar; cada pocos meses basta):

    ```bash
    docker exec valuos-app node --import tsx scripts/ops/importar-calles.ts
    ```

    Descarga `mexico-latest.osm.pbf` (~650 MB) a `/tmp` del contenedor, carga las calles por lotes y borra el archivo. No detiene la app ni necesita respaldo previo: solo escribe en `devpware_calles_osm`, que no guarda datos de ningún despacho. Se puede repetir: cada calle se inserta o se reemplaza, y solo al final de una carga completa se borran las que ya no existen en OpenStreetMap, así que la tabla nunca queda vacía a medias y una corrida interrumpida deja las calles anteriores. Medido el 22 nov 2026 en una laptop con el extracto de ese día: 1,658,427 calles, **530 MB** en disco la primera vez (352 MB la tabla, 112 MB el índice espacial, 61 MB la llave) y hasta **1 GB** después de una actualización (PostgreSQL reutiliza el espacio de las filas reemplazadas, no lo devuelve); entre 1 y 7 minutos de carga según lo ocupada que esté la máquina, más la descarga, y unos 0.8 GB de memoria mientras corre. Al terminar imprime filas, tamaño y memoria. Las zonas ya consultadas siguen en la memoria de la app hasta un día; `docker restart valuos-app` las refresca de inmediato.
  - Opciones: `--file <ruta>` carga un archivo ya descargado (por ejemplo, copiado con `docker cp`); `--url <url>` usa otro extracto; `--bbox oeste,sur,este,norte` carga solo esa zona, sin borrar nada (para probar: `--bbox -102.40,20.65,-102.28,20.76` es Arandas); `--keep` conserva la descarga. En desarrollo: `pnpm streets:import`.
  - **Respaldo con Overpass:** solo mientras la tabla está vacía (todavía no se corrió la carga) o no se puede leer, la app pregunta a los espejos públicos como antes (`overpass-api.de`, `overpass.kumi.systems` y `overpass.private.coffee`, con ventaja escalonada de 3.5 s, 12 s por espejo y 20 s en total); si no responden, el panel avisa con «Reintentar». Con la tabla cargada no se consulta a Overpass: es la misma fuente (OpenStreetMap), así que una zona sin calles en la tabla responde vacía de inmediato y el panel dice «OpenStreetMap no tiene calles con nombre en esta zona». Un fraccionamiento más nuevo que la última carga aparece al volver a correr la carga.
  - **Para diagnosticar:** `docker logs valuos-app 2>&1 | grep STREETS`. `source=db n=…` quiere decir que salieron de la base; `source=db n=0`, que la zona no tiene calles con nombre; `source=overpass n=…`, de un espejo (la tabla está vacía); `source=db failed`, que la tabla no se pudo leer (¿falta la migración 061?). Cuántas calles hay: `docker exec valuos-database-migrated psql -U devpware_avaluos_user -d devpware_avaluos_local -Atc 'select count(*), pg_size_pretty(pg_total_relation_size($$devpware_calles_osm$$)) from devpware_calles_osm'`.
- La CSP agrega los dominios de Google (`maps.googleapis.com`, `*.googleapis.com`, `*.gstatic.com`, `fonts.googleapis.com`, `fonts.gstatic.com`, `worker-src blob:`) solo en el editor (`/workspace`) y en las rutas `/demo/`; el resto de la app, incluidos el dictamen y la ventana de vista previa, conserva la política de siempre (`googleMapsPage` en `src/security/headers/security-headers.ts`).

## 8. Precio por avalúo ($199 MXN con IVA) y cobro con Stripe

El precio acordado es **$199.00 MXN con IVA incluido** por avalúo (Políticas comerciales v2, 1.2, desde el 12 dic 2026; antes, $170.00): paquete `AVALUO_1`, guardado como $171.55 antes de IVA + 16 %. Para crearlo o corregirlo, con el contenedor arriba:

```bash
docker exec -it valuos-app node --import tsx scripts/billing-set-unit-price.ts           # simulación
docker exec -it valuos-app node --import tsx scripts/billing-set-unit-price.ts --apply   # escribe
```

Es idempotente y no llama a Stripe.

**Stripe está conectado en producción desde el 5 nov 2026**: clave restringida en vivo de la cuenta del cliente (compartida con su tienda: no tocar sus llaves ni su configuración), webhook en `https://valuaxissoft.com/api/stripe/webhook`, configuración propia del portal de clientes y el paquete `AVALUO_1` sincronizado. Las variables (`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PORTAL_CONFIGURATION`) viven solo en `production.env`. Un administrador ya puede comprar avalúos en `/organizacion/facturacion`. Si cambia el importe del paquete, correr `docker exec -it valuos-app node --import tsx scripts/stripe-sync.ts`: crea el precio nuevo y archiva el anterior (detalle en [COBRO.md](COBRO.md)).

**Cobro al crear (Políticas comerciales, 23 nov 2026).** Un avalúo disponible se descuenta al oprimir «Crear avalúo» (o «Duplicar»); concluir, cancelar o reabrir no descuenta otro. Las cuentas nuevas reciben tres avalúos de prueba por un mes. Antes de desplegarlo, y después para confirmar, revisar qué ve cada organización (no escribe nada):

```bash
docker exec -it valuos-app node --import tsx scripts/billing-policies-report.ts
```

**Lo que sigue apagado por omisión es el bloqueo sin saldo** (`BCobroPorAvaluo`): crear un avalúo sin avalúos disponibles registra el consumo y deja el saldo en negativo, mostrado como pendiente de pago. Se enciende por organización solo cuando el cliente lo decida; con él encendido, «Crear avalúo» se bloquea con un enlace para comprar:

```bash
docker exec -it valuos-app node --import tsx scripts/billing-credits.ts enforce <slug|uuid> on
```

Solo se cobra por Stripe (Políticas comerciales v2, 5.1): no se publican cuentas bancarias ni se abonan transferencias o depósitos, y `billing-credits.ts` ya no tiene el subcomando `payment`. El paso del precio a $199 sigue el procedimiento de [COBRO.md](COBRO.md) («Paso a $199»): aviso con un mes de anticipación y publicación de las Políticas ese día.

Un cambio de precio se anuncia con al menos un mes de anticipación, solo cuando el cliente lo pida (aviso en la plataforma y correo a todos los usuarios; detalle en [COBRO.md](COBRO.md), «Cambio de precio»):

```bash
docker exec -it valuos-app node --import tsx scripts/billing-price-notice.ts announce <precio con IVA> <AAAA-MM-DD>           # simulación
docker exec -it valuos-app node --import tsx scripts/billing-price-notice.ts announce <precio con IVA> <AAAA-MM-DD> --apply   # registra y envía
```

### 8.1 Facturación CFDI con Facturapi (`FACTURAPI_KEY`)

**Apagada mientras no exista `FACTURAPI_KEY`.** Sin ella no se emite nada; los administradores pueden capturar sus datos fiscales en «Plan y facturación» y la página dice que la facturación automática todavía no está habilitada. Detalle del funcionamiento en [COBRO.md](COBRO.md), sección «Facturación CFDI».

Para encenderla (la cuenta de Facturapi y el CSD los maneja el cliente; nosotros nunca vemos el CSD ni su contraseña):

1. El cliente abre su cuenta en Facturapi, crea la organización emisora con sus datos fiscales, sube su CSD (.cer, .key y contraseña) y, si quiere, su logotipo y la serie de folios. Con el contador confirma las claves del SAT (ver COBRO.md).
2. Primero en pruebas: la llave secreta de pruebas (`sk_test_…`) en `/opt/apps/valuos/secrets/production.env`, nunca en el repositorio ni en un chat:

   ```
   FACTURAPI_KEY=sk_test_...
   # Opcionales; vacías usan 81112106 y E48.
   INVOICE_PRODUCT_KEY=
   INVOICE_UNIT_KEY=
   ```

   `FACTURAPI_BASE_URL` se deja sin definir en producción (solo sirve para pruebas en local).
3. Recrear la app (paso 2). Con una organización de prueba con datos fiscales completos, comprar el paquete más barato y revisar en «Movimientos» que aparezca la factura con PDF y XML, que llegue el correo y que en el panel de Facturapi (modo pruebas) esté la factura con los importes de Stripe. Reembolsar el cargo en Stripe y cancelar la factura de prueba en Facturapi.
4. Cambiar a la llave en vivo (`sk_live_…`) y recrear la app. Desde ese momento cada compra de una organización con datos fiscales se timbra ante el SAT.
5. Cada mes, el día 1 (el SAT pide emitir la factura global en cuanto cierra el periodo; el plazo exacto lo confirma el contador), la factura global de los pagos sin datos fiscales del mes anterior:

   ```bash
   docker exec -it valuos-app node --import tsx scripts/invoices-global.ts --month 2026-11           # simulación
   docker exec -it valuos-app node --import tsx scripts/invoices-global.ts --month 2026-11 --apply   # emite
   ```

Si una factura no sale: `docker logs valuos-app 2>&1 | grep "\[INVOICING\]"` (trae el código de Facturapi; el RFC aparece abreviado y la llave nunca). El mensaje completo del SAT o de Facturapi queda en la fila de la compra y lo ve el administrador en «Movimientos», con «Reintentar factura».

## 9. Acreditación profesional

Ver [ACREDITACION.md](ACREDITACION.md). Tras desplegar la migración 054:

- **Secreto de la CURP (una sola vez):** agregar a `production.env` `ACCREDITATION_HASH_SECRET` con 32 caracteres o más (`openssl rand -hex 32`), `pnpm env:check` y reiniciar. Hacerlo **antes** de que alguien suba su constancia y **no cambiarlo nunca**: los hashes guardados dejarían de compararse. Sin él la app funciona, con un SHA-256 simple.
- **Revisar solicitudes:** la validación automática con la SEP no está disponible (su página exige reCAPTCHA), así que toda constancia queda "En revisión":

  ```bash
  docker exec -it valuos-app node --import tsx scripts/ops/acreditacion.ts pendientes
  docker exec -it valuos-app node --import tsx scripts/ops/acreditacion.ts aprobar  <correo> --nivel maestria --programa "<programa>" --por "<quién>"            # simulación
  docker exec -it valuos-app node --import tsx scripts/ops/acreditacion.ts aprobar  <correo> --nivel maestria --programa "<programa>" --por "<quién>" --apply
  docker exec -it valuos-app node --import tsx scripts/ops/acreditacion.ts rechazar <correo> "<motivo>" --por "<quién>" --apply
  docker exec -it valuos-app node --import tsx scripts/ops/acreditacion.ts revocar  <correo> "<motivo>" --por "<quién>" --apply
  docker exec -it valuos-app node --import tsx scripts/ops/acreditacion.ts sin-nivel
  docker exec -it valuos-app node --import tsx scripts/ops/acreditacion.ts confirmar-nivel <correo> --nivel especialidad --programa "<programa>" --por "<quién>" --apply
  ```

  Antes de aprobar, abrir en un navegador el enlace de la SEP que imprime `pendientes` y comparar nombre, cédula, nivel y programa con la cuenta. Desde la migración 057 solo una especialidad, maestría o doctorado en valuación quitan el aviso; las cuentas acreditadas antes quedan igual hasta confirmar su nivel (`sin-nivel`, `confirmar-nivel`).

## 10. Errores al guardar con código

Cuando el guardado completo de un avalúo falla por algo inesperado, el usuario ve «No se pudo guardar el avalúo…. Código: G-XXXXXX» (con «Copiar código»). El mismo código queda en el log con el id del avalúo y la causa:

```bash
docker logs valuos-app 2>&1 | grep -A20 "G-XXXXXX"
```

Si dos elementos de una sección llegan con el mismo id (por ejemplo, imágenes de croquis copiadas con su bloque), el servidor les da uno propio y deja `[VALUATION_SECTIONS] repeated ids renamed` en el log.

## 11. Avalúos que se quedaron en «Nuevo» (una vez, al desplegar la migración 059)

Antes del 2 de noviembre de 2026 el primer guardado no pasaba el avalúo a «En edición», y la reprueba del 5 de noviembre vio avalúos con captura que seguían en «Nuevo». Después de desplegar, revisar y corregir con `scripts/ops/corregir-estado-nuevo.ts` (`pnpm valuations:fix-status`). Sin `--apply` solo lista lo que cambiaría:

```bash
docker exec valuos-app node --import tsx scripts/ops/corregir-estado-nuevo.ts
docker exec valuos-app node --import tsx scripts/ops/corregir-estado-nuevo.ts --apply
```

Cuenta como capturado el avalúo guardado más de 2 minutos después de crearse o que ya tiene comparables. Cada uno pasa a «En edición» con un renglón en su historial («corrección: ya tenía captura») y conserva su fecha de última modificación. Se puede correr otra vez: no cambia los ya corregidos.

La papelera no necesita tarea programada: al abrir «Papelera» en `/avaluos` se eliminan definitivamente los avalúos de ese despacho que llevan más de 30 días en ella (el renglón se conserva por los créditos y la auditoría; solo deja de aparecer y de poder restaurarse).

## 12. Correo con Resend (`EMAIL_PROVIDER=resend`)

Todos los correos de la app (verificación de cuenta, «olvidé mi contraseña», invitaciones al equipo, avisos de avalúos y el dictamen al cliente con el PDF adjunto) salen por el proveedor que indique `EMAIL_PROVIDER`: `development` (solo registra en el log), `ses` (Amazon SES, se conserva como respaldo) o `resend`. Por qué Resend: [ADR 0001](adr/0001-correo-con-resend.md).

1. En Resend, el dominio `valuaxissoft.com` ya está verificado (región us-east-1). Crear una llave de API con permiso **solo de envío** (*Sending access*) limitada a ese dominio. La llave se ve una sola vez: se pega directo en el servidor, nunca en el chat, en un ticket ni en el repositorio.
2. Editar `/opt/apps/valuos/secrets/production.env`:

   ```bash
   EMAIL_PROVIDER=resend
   RESEND_API_KEY=<llave de Resend>
   EMAIL_FROM_ADDRESS=no-reply@valuaxissoft.com
   EMAIL_FROM_NAME=Valuaxis Soft
   EMAIL_REPLY_TO=contacto@valuaxissoft.com
   ```

   - `EMAIL_FROM_ADDRESS` y `EMAIL_FROM_NAME` son el remitente para cualquier proveedor. Si faltan, la app usa `SES_FROM_EMAIL` y `SES_FROM_NAME`; hoy `SES_FROM_EMAIL` apunta a un dominio que Resend no tiene verificado, así que **hay que definir `EMAIL_FROM_ADDRESS`** con la dirección de `valuaxissoft.com`.
   - `EMAIL_REPLY_TO` es opcional: a dónde llegan las respuestas a los correos del sistema. El dictamen no la usa: sus respuestas van al correo del despacho («Datos del despacho»), igual que antes.
   - `EMAIL_FROM` no lo lee el código (es de la configuración inicial); se puede dejar o quitar.
   - Las variables de SES (`AWS_SES_*`, `SES_FROM_*`) se pueden dejar: no estorban y permiten volver a `EMAIL_PROVIDER=ses` si hiciera falta.
3. `pnpm env:check` (paso 2.3). Con `EMAIL_PROVIDER=resend` y sin `RESEND_API_KEY` reporta la variable y el servidor no arrancaría.
4. Recrear la app para que lea `production.env` (no hace falta reconstruir la imagen):

   ```bash
   cd /opt/apps/valuos/deployment
   docker compose -f compose.production.yml -f compose.migrated-db.yml up -d valuos-app
   ```

5. Correo de prueba (un correo de verificación con un enlace que no sirve; no registra la llave ni tokens):

   ```bash
   docker exec -e TEST_EMAIL_TO=<tu correo> valuos-app node --import tsx scripts/send-test-email.ts
   ```

   En local, con las variables en `.env`: `TEST_EMAIL_TO=<tu correo> pnpm email:test`.
6. Probar en el navegador «¿Olvidaste tu contraseña?» con una cuenta propia y, en un avalúo de prueba, «Enviar por correo» el dictamen a un correo propio: debe llegar con el PDF adjunto, a nombre de «<despacho> vía Valuaxis Soft».

Si un correo no sale, el usuario ve el mismo mensaje de siempre y el log lo dice sin mostrar la llave: `docker logs valuos-app 2>&1 | grep -E "Resend email delivery failed|PASSWORD_RESET_EMAIL|DICTAMEN_EMAIL"` (trae el código HTTP y el motivo que dio Resend, por ejemplo dominio no verificado o llave inválida). La solicitud a Resend se corta a los 25 s. El PDF del dictamen se limita a 25 MB (Resend acepta 40 MB por correo, contando el adjunto en base64). Para volver a SES: `EMAIL_PROVIDER=ses` y recrear la app.

## 13. Búsqueda de comparables con IA (`AI_COMPARABLE_SEARCH_ENABLED`)

«Buscar con IA en la web», dentro de «Buscar comparables», está **apagada por omisión** porque cada búsqueda cuesta bastante más que las otras ayudas de IA (ver «Costo y registro de uso» en [IA.md](IA.md)). Para encenderla:

1. En `/opt/apps/valuos/secrets/production.env`, con la llave de Anthropic ya puesta (`ANTHROPIC_API_KEY`, nunca en el repositorio ni en un chat):

   ```
   AI_COMPARABLE_SEARCH_ENABLED=true
   # Opcional; vacío usa claude-opus-5-5.
   AI_SEARCH_MODEL=
   ```

2. En la consola de Anthropic (Settings → Capabilities) la búsqueda web debe estar permitida para la organización de esa llave. Viene permitida salvo que un administrador la haya deshabilitado.
3. Recrear la app (paso 2) y, en un avalúo de prueba con un terreno, abrir «Buscar comparables» → «Buscar con IA en la web» → «Buscar». Debe mostrar el avance y, en uno o dos minutos, la tabla de anuncios. Abrir al menos tres ligas y comparar precio y superficie con el anuncio.
4. Si falla: `docker logs valuos-app 2>&1 | grep -E "\[AI\]"`. `COMPARABLE_SEARCH failed: configuration` es llave inválida (401) o búsqueda web deshabilitada en la consola (la línea `web search rejected by the provider` trae el motivo); `timeout` es que pasó de 240 s; `no_credit`, que la cuenta no tiene saldo.

Para apagarla, quitar la variable o ponerla en `false` y recrear la app: la opción queda deshabilitada con su aviso y lo demás funciona igual. La búsqueda corre en segundo plano dentro del contenedor (la petición que la inicia responde de inmediato y el navegador consulta el estado), así que el límite de 60 s del proxy no la corta; un reinicio de la app sí termina las que estén en curso.

El gasto por despacho sale de la auditoría (acción `AI_COMPARABLE_SEARCH`); la consulta está en [IA.md](IA.md).

### 13.1 Comparables quitados de su mercado antes del 26 nov 2026 (`pnpm comparables:keep-removed`, una vez)

Desde el 26 nov 2026 un comparable que se quita de un mercado se queda en la base del despacho. Los que se quitaron antes (el valuador reportó C-00144 a C-00147, creados con «Buscar con IA») no aparecen en Comparables. Una vez, después de desplegar:

```bash
docker exec valuos-app node --import tsx scripts/comparables-keep-removed.ts          # dice cuáles devolvería
docker exec valuos-app node --import tsx scripts/comparables-keep-removed.ts --apply  # los devuelve
```

Es idempotente: copia la ficha de cada comparable quitado (en la versión que hoy muestra su avalúo) a la base sin avalúo, con su mismo número, fotos y pantalla, solo si nada más de la base tiene ese número. No cambia ningún avalúo ni da números nuevos.

## 14. Operador de la plataforma (`OPERATOR_EMAILS`)

El dueño de la plataforma necesita saber quién es cada persona registrada (si una autoridad pregunta quién hizo un avalúo), sin ver el contenido de sus avalúos. Para eso existe `/operador/usuarios`: nombre, correo, teléfono (tal como lo capturó, sin verificar), despachos y rol, acreditación, alta, último acceso y cuántos avalúos creó y concluyó. Nada más de sus avalúos. Ver [AUTHORIZATION.md](AUTHORIZATION.md#operador-de-la-plataforma).

1. En `/opt/apps/valuos/secrets/production.env`, el correo (o los correos, separados por comas) de las cuentas del operador. Deben ser cuentas ya registradas y con el correo verificado:

   ```
   OPERATOR_EMAILS=correo-del-operador@ejemplo.com
   ```

2. `pnpm env:check` y recrear la app (paso 2). La persona ve «Usuarios de la plataforma» en el menú de su cuenta.
3. Para quitar el acceso, borrar su correo de la variable y recrear la app. Sin la variable nadie es operador y la página responde «no encontrado».

**Quien publica el blog** es otra lista, `BLOG_PUBLISHER_EMAILS` (correos separados por comas, cuentas registradas con el correo verificado). Solo ellos abren «Blog del sitio» (`/publicaciones`, [BLOG.md](BLOG.md)); publicar no abre las páginas del operador, y un operador no publica salvo que también esté en esa lista. Vacía: nadie publica. Se pone igual, en `production.env`, con `pnpm env:check` y recreando la app:

```
BLOG_PUBLISHER_EMAILS=correo-de-quien-publica@ejemplo.com
```

Cada consulta y cada exportación quedan en la auditoría (acciones `OPERATOR_USER_DIRECTORY_VIEW` y `OPERATOR_USER_DIRECTORY_EXPORT`, con quién, cuándo, IP y lo que buscó); los intentos de quien no es operador, como `OPERATOR_ACCESS_DENIED`:

```sql
select a."DFechaEvento", u."SCorreo", a."SAccion", a."JMetadatos"
from devpware_auditorias a join devpware_usuarios u on u."IdUsuario" = a."IdUsuario"
where a."SAccion" like 'OPERATOR_%' order by a."DFechaEvento" desc limit 50;
```

Los regalos y descuentos que da el operador (solo aplican en el espacio propio de la persona; `OPERATOR_CREDITS_GIFTED`, `OPERATOR_DISCOUNT_SET`, `OPERATOR_DISCOUNT_REMOVED`) salen en esa misma consulta, con el correo del beneficiario, la cantidad o el porcentaje y el motivo; la página de cada persona (`/operador/usuarios/<id>`) los muestra también. Ver [COBRO.md](COBRO.md#regalos-y-descuentos-del-operador).

**Acreditaciones.** Cada solicitud nueva que queda en revisión llega por correo a cada dirección de `OPERATOR_EMAILS` («Nueva solicitud de acreditación de …», sin CURP ni enlace de la SEP). El operador la abre en `/operador/usuarios` → «Acreditación en revisión» y la aprueba, rechaza o revoca desde la página de la persona; cada decisión sale en la consulta de arriba (`OPERATOR_ACCREDITATION_APPROVE`, `_REJECT`, `_REVOKE`). El script `accreditation:review` sigue sirviendo. Ver [ACREDITACION.md](ACREDITACION.md#revisión-desde-el-panel-del-operador).

## 15. Verificación del teléfono (Twilio Verify)

Cada usuario verifica su celular en «Mi cuenta» → «Teléfono» con un código por SMS o WhatsApp, para que nadie abra cuentas falsas y vuelva a usar los avalúos gratuitos. Un teléfono verificado pertenece a una sola cuenta (migración 062). Registrarse y explorar sigue libre; mientras el teléfono no esté verificado, las páginas privadas (menos el editor, donde avisa el diálogo de concluir) muestran un recordatorio que se puede posponer 3 días. **Sin las tres llaves de Twilio no pasa nada**: no hay recordatorio, «Mi cuenta» dice que la verificación todavía no está habilitada y `PHONE_VERIFICATION_REQUIRED` se ignora (el log lo dice una vez: `[PHONE] PHONE_VERIFICATION_REQUIRED is on but the Twilio keys are missing`).

**Crear la cuenta y el servicio (lo hace el cliente, una vez):**

1. Crear la cuenta en [twilio.com](https://www.twilio.com) a nombre del despacho y pasarla de prueba a pagada (Upgrade). En prueba solo llegan códigos a números verificados a mano en la consola.
2. Console → Verify → Services → «Create new»: nombre `Valuaxis Soft` (es el que aparece en el mensaje), longitud del código 6. En «Delivery channels» encender **SMS** y, si se quiere, **WhatsApp**. Copiar el **Service SID** (`VA…`).
3. **WhatsApp necesita un remitente:** un número de WhatsApp Business aprobado por Meta y asociado al servicio (Verify → Services → el servicio → WhatsApp, o Messaging → Senders → WhatsApp senders). Mientras no lo tenga, quien elija WhatsApp ve «Ese medio de envío no está disponible por ahora. Elige SMS.» (error 60223 de Twilio) y SMS funciona igual.
4. Console → Messaging → Settings → Geo permissions (o Verify → Settings → Geo permissions): permitir **México** (y los países de los que se acepten números). Fraud Guard puede quedarse encendido.
5. Copiar de la portada de la consola el **Account SID** (`AC…`) y el **Auth Token**. Nunca en el repositorio, un chat ni un correo.

**Encenderla en el servidor:**

1. En `/opt/apps/valuos/secrets/production.env`:

   ```
   TWILIO_ACCOUNT_SID=AC...
   TWILIO_AUTH_TOKEN=...
   TWILIO_VERIFY_SERVICE_SID=VA...
   # Al principio en false: solo se recuerda. En true, crear un avalúo exige el teléfono verificado.
   PHONE_VERIFICATION_REQUIRED=false
   ```

   `TWILIO_API_BASE_URL` es solo para pruebas en local y en producción se ignora; no ponerla.
2. `pnpm env:check` y recrear la app (paso 2).
3. Con una cuenta propia: «Mi cuenta» → «Teléfono» → escribir el celular → SMS → «Enviar código» → escribir el código → «Verificar». Debe quedar «Verificado» y seguir así al recargar. Repetir con WhatsApp si se configuró el remitente.
4. Cuando el cliente lo decida, `PHONE_VERIFICATION_REQUIRED=true` y recrear la app: el formulario de «Nuevo avalúo» y «Duplicar» piden verificar el teléfono, con liga a «Mi cuenta». Para apagarlo, `false` y recrear.

**La prueba gratuita se libera con el SMS (Políticas comerciales v2, 2.1).** Una cuenta nueva no recibe sus 3 avalúos de prueba al registrarse: los recibe al verificar su teléfono, una sola vez por número (docs/COBRO.md, «Prueba gratuita»). **Sin las llaves de Twilio** la app sigue funcionando igual en todo lo demás (registro, compra, crear y concluir avalúos, que sin llaves no pide el teléfono), pero **nadie puede liberar su prueba**: «Plan y facturación» y el inicio muestran «Tienes 3 avalúos de prueba por liberar», la fecha y hora en que vencen y que la verificación por SMS todavía no está disponible, con enlace a Soporte. Los treinta días corren desde el registro aunque no haya llaves. Por eso las llaves deben estar puestas **antes** de publicar las Políticas comerciales v2; mientras falten, un caso urgente se atiende con un regalo del operador (`/operador/usuarios`) o `pnpm billing:credits adjust`.

**Concluir siempre lo pide (Álvaro, 4 dic 2026).** En cuanto existen las tres llaves de Twilio, concluir **cualquier** avalúo (con o sin la leyenda, acreditado o no) exige que quien concluye tenga su teléfono verificado: `POST /api/avaluos/[id]/conclude` responde 403 `PHONE_VERIFICATION_REQUIRED` y el editor ofrece «Verificar mi teléfono». No depende de `PHONE_VERIFICATION_REQUIRED` (que solo decide si también crear lo pide) y no se apaga: es la regla para que nadie abra cuentas y cuentas para concluir los avalúos gratuitos. Antes de poner las llaves, avisar a los usuarios activos (Álvaro incluido) que verifiquen su teléfono, porque desde ese momento no podrán concluir sin él. El teléfono ya es obligatorio al registrarse (con correo y con Google), pero ese se captura sin verificar.

**Límites y costo:** cada código es un mensaje que Twilio cobra (SMS a México o conversación de WhatsApp, más la verificación). La app permite 5 envíos por hora por persona y por número, y 10 intentos de código cada 15 minutos; Twilio además corta a los 5 envíos en 10 minutos y a los 5 intentos por código. El código vence a los 10 minutos.

**Si falla:** `docker logs valuos-app 2>&1 | grep "\[PHONE\]"`. Las líneas traen el código HTTP y el de Twilio, nunca el código enviado ni el número completo (`+52 ••••••1234`). `20003` es SID o token inválidos; `20404` al enviar, Service SID equivocado; `60223`, canal no habilitado (WhatsApp sin remitente); `60410` o `60605`, bloqueado por Fraud Guard o por los permisos de país; `21608`, cuenta de prueba. Los envíos y las verificaciones quedan en la auditoría con las acciones `TELEFONO_CODIGO_ENVIADO` y `TELEFONO_VERIFICADO`.

## 16. Avalúos al día con el formato (`VALUATION_LAYOUT_REFRESH`)

Durante la afinación, lo que se despliega debe verse en los avalúos que el valuador ya trabajó, no solo en los nuevos (video 8.3 del dueño de la cuenta, 24 nov 2026). Cómo funciona y qué conserva: [VALUATION_SECTIONS.md](VALUATION_SECTIONS.md#avalúos-al-día-con-el-formato).

- `VALUATION_LAYOUT_REFRESH=all` (o sin definir; es lo de ahora): al abrir en el editor un avalúo **no concluido**, toma los cambios de formato que le falten.
- `VALUATION_LAYOUT_REFRESH=new` (para cuando ya esté en operación): solo los avalúos creados desde el día en que salió cada cambio lo toman solos; los anteriores conservan su formato y el valuador lo trae con «Actualizar al formato más reciente» (renglón del estado, junto a «Historial»).
- Los avalúos concluidos no cambian nunca, con cualquier valor.

Se cambia en `production.env` y se recrea la app (paso 2). Para ver antes qué cambiaría, por folio y sin datos del cliente (no escribe nada; no hay `--apply`: el cambio lo hace el editor al abrir, con «Deshacer»):

```bash
docker exec valuos-app node --import tsx scripts/ops/actualizar-formato.ts --dry-run
docker exec valuos-app node --import tsx scripts/ops/actualizar-formato.ts --dry-run --org <id>
docker exec valuos-app node --import tsx scripts/ops/actualizar-formato.ts --dry-run --policy new
```

En local es `pnpm valuations:refresh-layout --dry-run`. Cada renglón dice el folio, la versión de formato que tiene, si cambiaría «al abrirlo» o «solo con «Actualizar formato»» y cuántos conceptos o bloques se agregarían o ligarían al cálculo.

## 17. Soporte y reportes de fallas (matriz de We Law 1.9)

- **Correo, WhatsApp y horario de soporte (Términos 1.1, 9.2 y 16.1):** el correo es `contacto@valuaxissoft.com` y el horario de atención personal «Días hábiles, de las 10:00 a las 18:00 horas», fijos en `src/features/support/support-contact.ts`. El WhatsApp sale de la variable `SUPPORT_WHATSAPP` de `production.env` (el número de la sección 1.1 de los Términos, a 10 dígitos o con +52; `pnpm env:check` lo valida): mientras esté vacía, «Ayuda y soporte» (`/soporte`) y el pie de las pantallas privadas muestran solo el correo. Para ponerlo: agregar la línea, `pnpm env:check` y recrear la app (paso 2).
- **Reportar una falla:** el usuario elige el avalúo (opcional), la fecha, describe lo que pasó y puede subir una captura. Se guarda en la auditoría (acción `SUPPORT_FAILURE_REPORT`, entidad `ReporteFalla`, con cuenta, avalúo, fecha y descripción; la captura en el almacenamiento del despacho, carpeta `compartidos/soporte`) y llega un correo a cada `OPERATOR_EMAILS` con la liga a `/operador/fallas`.
- **Responder:** en `/operador/fallas` el operador elige el estado («En revisión», «Corregido», «Cerrado») y escribe la respuesta; queda como otro renglón de la auditoría (`SUPPORT_FAILURE_RESPONSE`) y el usuario la ve en «Mis reportes». Control de la matriz: cada reporte debe tener respuesta registrada; los que siguen en «Recibido» no la tienen. La plataforma no ofrece ni calcula ningún remedio por fallas.

```sql
select a."DFechaEvento", u."SCorreo", a."SAccion", a."SIdentificadorEntidad", a."JMetadatos"
from devpware_auditorias a left join devpware_usuarios u on u."IdUsuario" = a."IdUsuario"
where a."SEntidad" = 'ReporteFalla' order by a."DFechaEvento" desc limit 50;
```

## 18. Registro de actividad (matriz de We Law 3.3)

- **Avalúos:** cada acción (crear, guardar —una vez cada 10 minutos por persona—, cambiar datos, concluir (y el intento rechazado por el ±30 %, con `SResultado = RECHAZADO`), exportar, enviar por correo, archivar, papelera) queda en `devpware_auditorias` con fecha y hora, usuario, IP, navegador y, desde el 25 nov 2026, la versión del avalúo en `JMetadatos.versionAvaluo`. Los cambios de estado guardan además su versión en el historial de estados.
- **IA:** cada uso de «Pegar anuncio» (texto o liga) y «Buscar con IA» queda con quién, cuándo, IP, avalúo, modelo y tokens (acciones `AI_LISTING_EXTRACT`, `AI_LISTING_LINK`, `AI_COMPARABLE_SEARCH`; «Redactar borrador» se retiró el 12 dic 2026 y sus registros `AI_DRAFT_WRITE` anteriores se conservan); el costo se obtiene de los tokens (ver [IA.md](IA.md#costo-por-uso)).
- La auditoría es inmutable (un disparador impide cambiar o borrar renglones, migración 017).

## 19. Documentos legales (`pnpm legal:publish`, `LEGAL_ACCEPTANCE_REQUIRED`)

Los textos del abogado viven por versión en la base, con su SHA-256, y una versión nunca se cambia ni se borra. Cómo se muestran, qué se acepta y qué guarda la bitácora: [LEGAL.md](LEGAL.md). La migración 064 deja la versión 1 de cada documento como **borrador** (sin publicar, con sus espacios en blanco).

**Ver el estado** (qué versiones hay, cuáles están publicadas y cuántos espacios en blanco les quedan):

```bash
docker exec valuos-app node --import tsx scripts/ops/publicar-legal.ts estado
```

**Publicar una versión** cuando We Law la libere. La versión 2 de los siete documentos (9 dic 2026, con la corrección de We Law del 12 dic sobre el proveedor de SMS) está en `docs/legal/<documento>.md`, ya con todos los datos del Proveedor: no hay que llenar nada. La versión 3 (17 dic 2026) de `terminos`, `licencia` y `anexo-ia` reemplaza ahí a la 2 y se publica con `--sin-nueva-aceptacion`; los Términos no salen hasta llenar la fuente de «Bravo Armejo» ([LEGAL.md](LEGAL.md#documentos)). Las versiones anteriores quedan en `docs/legal/v<n>/` ([LEGAL.md](LEGAL.md#documentos)). La imagen de la app no lleva `docs/` (`.dockerignore`): desde el checkout de `main` en el servidor, cópialos al contenedor con `docker cp docs/legal/. valuos-app:/tmp/legal/`.

1. Simulación de cada documento (no escribe nada; dice la fecha, la huella, si le quedan espacios en blanco y con qué número se guardará; la base numera las publicadas 1, 2, … sin contar los borradores, así que la primera publicación es la versión 1 aunque el archivo diga «version: 2»):
   ```bash
   docker exec valuos-app node --import tsx scripts/ops/publicar-legal.ts privacidad-simplificado /tmp/legal/privacidad-simplificado.md --por "Brandon"
   ```
   La fecha sale del archivo (`fecha: 2026-12-09`); `--fecha` la cambia.
2. Si está bien, lo mismo con `--apply`. **Se rechaza cualquier texto con «______»**. Un cambio que no toca derechos ni obligaciones de los usuarios lleva `--sin-nueva-aceptacion` (no detiene a nadie). `--borrador` guarda un borrador en lugar de publicar.
3. Orden: primero `privacidad-simplificado` y `privacidad-integral` (se publican desde que se recaban datos); luego `terminos`, `licencia`, `politicas-comerciales`, `anexo-ia` e `informacion-disociada`, cuando la plataforma ya hace lo que describen (regla 1 de la matriz).
   ```bash
   for documento in privacidad-simplificado privacidad-integral; do
     docker exec valuos-app node --import tsx scripts/ops/publicar-legal.ts "$documento" "/tmp/legal/$documento.md" --por "Brandon" --apply
   done
   for documento in terminos licencia politicas-comerciales anexo-ia informacion-disociada; do
     docker exec valuos-app node --import tsx scripts/ops/publicar-legal.ts "$documento" "/tmp/legal/$documento.md" --por "Brandon" --apply
   done
   docker exec valuos-app node --import tsx scripts/ops/publicar-legal.ts estado
   ```
4. Si una versión futura de `docs/legal/` trae espacios en blanco, `pnpm legal:fill --datos <datos.json> [<documento>…] [--salida <carpeta>]` escribe en tu equipo copias en `tmp/legal/` con los datos del Proveedor (un JSON fuera del repositorio con las llaves de `LEGAL_BLANK_FIELDS`, `src/features/legal/legal-blanks.ts`); no toca la base ni cambia nada del texto fuera de los espacios.

**Pedir la aceptación a las cuentas previas:** con los seis documentos de la aceptación publicados (`terminos`, `licencia`, `politicas-comerciales`, `anexo-ia`, `privacidad-simplificado`, `privacidad-integral`), en `production.env`:

```
LEGAL_ACCEPTANCE_REQUIRED=true
```

y recrear la app (paso 2). Desde entonces, quien no haya aceptado la versión publicada más reciente que lo pide ve `/aceptar-documentos` antes de cualquier página privada. Para apagarlo, `false` y recrear. El registro guarda la bitácora con o sin la variable.

**Consultar la bitácora de una cuenta** (evidencia de aceptación; se conserva diez años, no se borra):

```bash
docker exec valuos-database-migrated psql -U devpware_avaluos_user -d devpware_avaluos_local -c "SELECT \"SEvento\", \"SMetodo\", \"DFechaEvento\", \"SZonaHoraria\", \"SDireccionIP\", \"JCasillas\", \"JDocumentos\" FROM devpware_bitacora_consentimientos WHERE \"SCorreo\" = '<correo>' ORDER BY \"DFechaEvento\";"
```

Los avisos por correo de un cambio (Términos 15.2, aviso integral 9.2) todavía se mandan a mano.

## 20. Estados de las cuentas e inactividad (`ACCOUNT_INACTIVITY_ENABLED`)

Solo una cuenta activa entra a la plataforma (Términos 14.1, versión del 9 dic 2026). Los estados (inactiva, suspendida, bloqueada, dada de baja, terminada), quién hace qué y sus registros: [CUENTAS.md](CUENTAS.md). Lo que hace el operador vive en `/operador/cuentas`; la devolución de una cuenta terminada, en el comando de abajo.

**Inactividad.** Quince días antes de cumplir tres meses sin generar avalúos, la persona recibe un correo para que descargue sus reportes o genere un avalúo; a los tres meses (y nunca antes de quince días después del correo) su cuenta queda **inactiva, sin acceso**, hasta que el operador la reactiva a su solicitud por correo (máximo doce horas). Cómo funciona: [CUENTAS.md](CUENTAS.md#inactiva). **Apagada por omisión:** sin la variable en `true`, el script solo cuenta, aun con `--apply`.

Simulación (no envía ni escribe; imprime solo conteos, nunca quién):

```bash
docker exec valuos-app node --import tsx scripts/ops/inactividad-cuentas.ts --dry-run
```

En local: `pnpm accounts:inactivity --dry-run`. Responde cuántas cuentas revisó y cuántos correos de inactividad, cuentas que quedan inactivas y avisos retirados haría.

**Encenderla (cuando el cliente lo decida):**

1. Correr la simulación y revisar los números con el cliente: la primera vez, todas las cuentas registradas hace más de dos meses y medio sin avalúos recibirían el correo el mismo día (y quedarían inactivas quince días después).
2. En `production.env`: `ACCOUNT_INACTIVITY_ENABLED=true`. `pnpm env:check` y recrear la app (paso 2). La variable la lee el script al correr.
3. Tarea diaria (la instala una persona en el servidor; los agentes no la instalan). Corre después del respaldo de las 3:30, en la hora del servidor:

   ```bash
   echo '30 4 * * * root docker exec valuos-app node --import tsx scripts/ops/inactividad-cuentas.ts --apply >> /var/log/valuos-inactividad.log 2>&1' > /etc/cron.d/valuos-inactividad
   ```

   Se puede instalar antes de encender la variable: con la variable apagada solo escribe conteos en el log.
4. **Reactivar:** cuando la persona pida por correo la reactivación, el operador abre `/operador/cuentas`, pulsa «Reactivar» en su renglón y anota el día en que la pidió (máximo doce horas, Términos 14.1). El saldo no cambia.

Para apagarla: `ACCOUNT_INACTIVITY_ENABLED=false` y recrear la app; las cuentas ya inactivas siguen así hasta reactivarlas.

**Devolución de una cuenta terminada (`pnpm accounts:termination-refund`).** La plataforma nunca devuelve dinero: la devolución de lo pagado no usado (Términos 14.4, Políticas comerciales 6.5) la hace una persona en Stripe (o por el medio que la persona aceptó) y la deja registrada en la terminación:

```bash
# Qué corresponde: estado, plazo de descarga, Avalúos Disponibles pagados sin usar y compras con su precio y referencia
docker exec valuos-app node --import tsx scripts/ops/devolucion-terminacion.ts --correo=persona@ejemplo.com
# Después de hacerla en Stripe
docker exec valuos-app node --import tsx scripts/ops/devolucion-terminacion.ts --correo=persona@ejemplo.com --registrar \
  --monto=1170.00 --referencia=re_… --operador=<tu correo de OPERATOR_EMAILS> [--nota="…"]
```

El registro queda en la bitácora del renglón (`JBitacora`, «Devolución») y en la auditoría (`ACCOUNT_TERMINATION_REFUND`); se ve en `/operador/cuentas`. No toca el libro de créditos.

## 21. Guarda de los avalúos concluidos (`VALUATION_RETENTION_ENABLED`)

Cada avalúo concluido se conserva durante su vigencia, **máximo doce meses desde su conclusión** (Términos 14.5; Aviso de privacidad integral 8.3; el operador lo confirmó el 12 dic 2026: «si los términos dicen 12 meses, 12 meses»). Treinta días naturales antes del vencimiento sale un correo para que la persona descargue o respalde su Reporte, su Memoria de cálculo con las fichas y las imágenes; vencido el plazo (y nunca antes de treinta días después de ese correo), **el avalúo se suprime** con sus imágenes, capturas, archivos (también en S3) y los datos de terceros y anunciantes. Queda solo su renglón como historial de la cuenta: folio, fecha de conclusión y tipo de bien. Detalle: [CUENTAS.md](CUENTAS.md#guarda-de-los-avalúos-concluidos). **Apagada por omisión:** sin la variable en `true`, el script solo cuenta, aun con `--apply`.

Simulación (no envía ni borra; imprime solo conteos, nunca folios ni nombres):

```bash
docker exec valuos-app node --import tsx scripts/ops/guarda-avaluos.ts --dry-run
```

En local: `pnpm valuations:retention --dry-run`. Responde cuántos avalúos concluidos en guarda revisó, cuántos correos mandaría y cuántos suprimiría.

**Encenderla:**

1. Respaldo manual (`/opt/apps/valuos/scripts/backup-db.sh`).
2. Correr la simulación. La primera corrida con `--apply` **solo manda correos**: ningún avalúo se suprime sin un aviso enviado al menos treinta días antes, aunque su guarda ya haya vencido.
3. En `production.env`: `VALUATION_RETENTION_ENABLED=true`. `pnpm env:check` y recrear la app (paso 2).
4. Tarea diaria (la instala una persona en el servidor), después del respaldo:

   ```bash
   echo '15 4 * * * root docker exec valuos-app node --import tsx scripts/ops/guarda-avaluos.ts --apply >> /var/log/valuos-guarda.log 2>&1' > /etc/cron.d/valuos-guarda
   ```

   Cada corrida hace a lo más 50 acciones (correos más supresiones); lo demás queda para el día siguiente («Pendientes para la siguiente corrida»). `--lote=N` cambia el tope.
5. Revisar el log los primeros días: «No se pudieron suprimir» debe ser 0 (si no, el avalúo quedó como estaba; `docker logs valuos-app 2>&1 | grep "\[RETENTION\]"` dice el motivo, sin datos del avalúo), «con error» en archivos, 0 (un objeto de S3 que no se pudo borrar; su renglón ya no existe), y «Correos que fallaron», 0 (se reintentan al día siguiente; sin correo enviado no hay supresión).
6. **S3 con versionado:** un objeto borrado deja su versión anterior. Para que la supresión también alcance esas copias, la regla de ciclo de vida del bucket debe expirar las versiones no actuales (por ejemplo, a los 30 días). La configura una persona en la consola de AWS (docs/RESPALDOS.md).

Cada aviso queda en `devpware_avisos_correo` (`GUARDA_POR_VENCER`) y cada supresión en la auditoría (`VALUATION_RETENTION_SUPPRESSED`, con fechas y conteos, sin datos del avalúo); la consulta está en [CUENTAS.md](CUENTAS.md#bitácora-de-avisos-por-correo).

## 22. Duplicados y versiones hechos antes del 30 de noviembre de 2026 (una vez, al desplegar)

Hasta el 30 de noviembre de 2026, «Duplicar» y la versión de una reapertura no copiaban los factores de costos que se guardan por tipo de construcción (FRe o factor de edad escritos a mano, estado de conservación, calificación Ross-Heidecke y factores agregados), así que **la copia podía dar otro valor que su original**; tampoco la precisión del cálculo, la «Mediana homologada», la imagen de portada, las del encabezado, datos y croquis, ni lo que el valuador puso en los renglones de los comparables. Las copias nuevas ya llevan todo. Para saber a qué valuadores avisar, después de desplegar:

```bash
docker exec valuos-app node --import tsx scripts/ops/revisar-copias.ts
docker exec valuos-app node --import tsx scripts/ops/revisar-copias.ts --org <id>
```

En local: `pnpm valuations:review-copies`. **Solo lee** (su transacción es de solo lectura y no hay `--apply`) e imprime folios y conteos, sin datos del cliente. Primero salen las copias que pueden dar otro valor, con la marca `CONCLUIDO` en las que ya se emitieron; después, las que dan el mismo valor pero les falta algo. «Sin volver a guardar en costos» significa que el valor guardado sigue siendo el del original, pero el panel y el próximo guardado ya calculan sin esos factores. Se compara cada copia con su original como están hoy, así que un cambio hecho a propósito después de copiar también puede salir.

Qué hacer con cada una: avisar al valuador con el folio del original y el de la copia. En un borrador captura de nuevo lo que falta, o duplica otra vez el original. Un avalúo concluido no cambia: lo decide el valuador. Nada se corrige solo.

## 23. Borradores del blog con IA e indicadores (`BANXICO_TOKEN`, `INEGI_TOKEN`, `pnpm blog:drafts`)

Lo que hace está en [BLOG.md](BLOG.md#borradores-con-ia). Todo queda como **borrador**: nada se publica solo. Usa `ANTHROPIC_API_KEY` (la misma de la asistencia con IA) y la búsqueda web del proveedor, que debe estar permitida en la consola de Anthropic (como en §13).

1. **Tokens de los indicadores** (gratuitos; los pide una persona con su correo):
   - Banco de México: https://www.banxico.org.mx/SieAPIRest/service/v1/token (64 caracteres). Límites del API: 200 consultas cada 5 minutos y 10,000 al día; una tanda hace **una** consulta.
   - INEGI: registro en https://www.inegi.org.mx/servicios/api-indicadores/ (un UUID). Una tanda hace una consulta por serie (3).
   Se ponen en `production.env` (nunca en el repositorio), `pnpm env:check` y recrear la app:

   ```
   BANXICO_TOKEN=...
   INEGI_TOKEN=...
   ```

   Sin uno de ellos, sus series se saltan y el resto funciona igual.
2. **Primera vez: confirmar las series.** Las claves de Banxico se revisaron contra su catálogo; las del INEGI (INPC 910392, IGAE 737121, PIB 735879) se probaron en producción el 3 dic 2026. Correr una vez:

   ```bash
   docker exec -it valuos-app node --import tsx scripts/ops/borradores-blog.ts --indicators-only
   ```

   Imprime cada serie con cuántos valores trajo, el último periodo y, en las de Banxico, el título que da la fuente. Si una serie del INEGI sale en «No se pudieron leer» o con un periodo raro, comparar su clave en el Banco de Indicadores y corregirla en `src/features/blog/indicators/indicator-series.ts`. El INPP de construcción no está: falta su clave (pendiente en BLOG.md).
3. **Cron** (lo instala una persona): los indicadores cada día a las 7:15 (sin costo de IA) y los borradores los lunes a las 7:30 (cuesta; ver BLOG.md, «Costo»):

   ```bash
   echo '15 7 * * * root docker exec valuos-app node --import tsx scripts/ops/borradores-blog.ts --indicators-only >> /var/log/valuos-blog.log 2>&1' > /etc/cron.d/valuos-blog-indicadores
   echo '30 7 * * 1 root docker exec valuos-app node --import tsx scripts/ops/borradores-blog.ts >> /var/log/valuos-blog.log 2>&1' > /etc/cron.d/valuos-blog-borradores
   ```

   El servidor está en UTC: `15 7` es la 1:15 del centro de México; ajústalo si se quiere otra hora. Al terminar una tanda con borradores llega «Hay N borradores para revisar» a cada correo de `BLOG_PUBLISHER_EMAILS`.
4. **Revisar el log** las primeras semanas: «Borradores nuevos», las notas (temas repetidos, búsqueda que no respondió, borradores descartados) y el costo aproximado. El detalle de cada tanda queda en la auditoría:

   ```sql
   select a."DFechaEvento", a."SAccion", a."JMetadatos"
   from devpware_auditorias a
   where a."SAccion" in ('BLOG_AI_BATCH', 'BLOG_AI_DRAFT') order by a."DFechaEvento" desc limit 30;
   ```

Para apagarlo: quitar las dos líneas de `/etc/cron.d/`. El botón «Generar borradores» se apaga con la IA (`ANTHROPIC_API_KEY` vacía).


## 24. Anexos al final de un avalúo ya concluido (`pnpm valuations:annexes-last`, una vez)

Desde el 6 de diciembre de 2026 los anexos siempre van después de los capítulos: al hacer anexo una sección, o al arrastrar uno entre capítulos, el editor lo regresa al final, y «Concluir» avisa si queda alguno entre capítulos con el botón «Enviar los anexos al final». Antes no, y el 4 de diciembre un avalúo de maquinaria se concluyó con un anexo antes de la conclusión (audio de Álvaro, 21:11). Un avalúo concluido no se reabre, así que se corrige con `scripts/ops/anexos-al-final.ts`, que **solo cambia el orden de las secciones** (`IOrden` de `devpware_secciones_documentos`) de **un** avalúo, el que se le dice por folio o por identificador público, en su versión final. No toca textos, tablas, roles, estado, cobro ni otros avalúos. Sin `--apply` es una simulación: imprime el orden actual y el que quedaría.

```bash
docker exec valuos-app node --import tsx scripts/ops/anexos-al-final.ts --folio <folio>                  # simulación
docker exec valuos-app node --import tsx scripts/ops/anexos-al-final.ts --folio <folio> --org <id>       # si el folio está en más de un despacho
docker exec valuos-app node --import tsx scripts/ops/anexos-al-final.ts --id <identificador público> --apply
docker exec valuos-app node --import tsx scripts/ops/anexos-al-final.ts --folio <folio> --org <id> --anexo "FOTOGRAFÍAS SUJETO"   # una sección que quedó antes de la conclusión
```

- Si el folio está en más de un despacho, el script no cambia nada y lista los `--org` e `--id` para elegir.
- Antes de escribir, vuelve a leer el orden como lo leen el editor y el dictamen; si no da el planeado, no escribe nada.
- Después, el dictamen y su PDF salen ya con los anexos al final: cada descarga genera un PDF nuevo con el orden de ese momento.
- **Los PDF que ya estaban en el «Historial» del avalúo conservan el orden viejo.** Cada descarga anterior se guardó como archivo de la versión (`PDF_FINAL` en un concluido) y sigue en «Historial» tal cual: el script no los regenera, no los marca ni los borra. Son el registro de lo que se entregó, y volver a imprimir uno necesita Chromium y la sesión de una persona, que solo tiene la aplicación. El script lista esos PDF con su fecha (en la simulación y al aplicar); avísale al valuador que, si va a reenviar el dictamen, lo descargue otra vez: **el PDF que se genere de nuevo sale bien**.
- **El hash guardado al concluir deja de coincidir.** El `SHashContenido` de la versión se calculó con el orden viejo al concluir; después del cambio ya no corresponde al contenido. Es esperado: hoy nada lo verifica (si algún día se verifica, este avalúo saldrá distinto y la explicación es esta sección). El hash de cada PDF del historial (`devpware_exportaciones_avaluos.SHashContenido`) sigue correspondiendo a su archivo. El script lo recuerda al terminar.
- Una sección sin papel marcado es anexo o capítulo **por su lugar**: lo que queda antes de la conclusión cuenta como capítulo. Si el valuador quería como anexo una sección que quedó antes de la conclusión (en PTTCH10-0026 fue «FOTOGRAFÍAS SUJETO», que en sus otros avalúos va de anexo), el script dice «Nada que cambiar». En ese caso se nombra con `--anexo "<título>"`, que se puede repetir y usa el título como lo lista el script (no importan mayúsculas ni acentos): la manda justo después de la conclusión, donde ya es anexo. Rechaza la carátula, la conclusión, una sección marcada «Capítulo» a propósito y un título que no exista o que se repita. Confirma con el valuador cuál sección es antes de usar `--apply`.
- Se puede repetir: si los anexos ya están al final, dice «Nada que cambiar». Conviene correrlo después del respaldo diario (sección 1). En local: `pnpm valuations:annexes-last --folio <folio>`.

## 25. Píxel de Meta y etiquetas de Google (`META_PIXEL_ID`, `GOOGLE_TAG_ID`)

Medición de campañas del aviso integral, 9.1 (detalle en [LEGAL.md](LEGAL.md), «Cookies y píxeles de medición»). Opcionales: **sin ninguna de las dos no hay banner de cookies ni se carga nada**. Con una o las dos, aparece el banner y los scripts solo se cargan después de «Aceptar».

| Variable | Qué es | Dónde se obtiene |
|---|---|---|
| `META_PIXEL_ID` | El número del píxel (conjunto de datos) de Meta, solo dígitos. | Meta Business → Administrador de eventos → el conjunto de datos → Configuración. |
| `GOOGLE_TAG_ID` | La etiqueta de Google: `G-…` (flujo web de Google Analytics 4), `AW-…` (Google Ads) o `GT-…`. Varias separadas por comas, por ejemplo `G-XXXXXXX,AW-0000000000`. | Google Analytics → Administrar → Flujos de datos; Google Ads → Herramientas → Etiqueta de Google. |

- Son de **runtime**, sin `NEXT_PUBLIC_` (la imagen se compila sin `production.env`): van en `production.env`, `pnpm env:check` y reiniciar la app; no hace falta reconstruir. Un valor con otra forma detiene el arranque en producción (`src/lib/env.ts`). Los identificadores no son secretos (se ven en la página), pero **no se escriben en el repositorio**: los entrega el dueño de las cuentas de anuncios.
- **Eventos:** visita de página, `CompleteRegistration`, `InitiateCheckout` y `Purchase` en Meta; `page_view`, `sign_up`, `begin_checkout` y `purchase` en Google. Para contar conversiones en Google Ads se importan desde Google Analytics o se crean en Ads a partir de esos eventos; no hay etiquetas de conversión por evento en el código.
- **En Meta, apagar la «Coincidencia avanzada automática»** del píxel (Administrador de eventos → Configuración): lee los formularios para enviar correos y teléfonos, datos que el aviso no lista. El código ya apaga los eventos automáticos (`autoConfig`). En Google Analytics conviene dejar apagadas las «Señales de Google» y la medición mejorada de formularios por la misma razón.
- Probar en local: poner identificadores de prueba en `.env`, abrir la página, comprobar en las herramientas del navegador (Red) que no sale nada a `facebook` ni a `google` antes de «Aceptar», y que sí sale después. Lo automatiza `tests/e2e/cookie-consent.e2e.ts` (con `E2E_BROWSER` y el servidor arrancado con las dos variables; sin ellas se omite).

## 26. Plantillas base del Proveedor (`scripts/ops/exportar-plantilla-base.ts`)

Las dos plantillas base («Terreno urbano con construcción» y «Equipo y maquinaria») toman su estructura de las plantillas que el cliente preparó en su cuenta (detalle en [VALUATION_SECTIONS.md](VALUATION_SECTIONS.md), «Plantillas base del Proveedor»). El script **solo lee**: no escribe en la base ni en el almacenamiento, y lo que imprime es la estructura ya vacía (sin datos, cifras, imágenes ni direcciones de archivos). De lo escrito quedan los nombres de los renglones de las tablas, el relleno de puntos, las leyendas cortas, las claves de tipo y las unidades; y, por decisión del operador del 15 dic 2026 a petición del cliente, las marcas «X» y las notas de tabla (`--conservar-marcas --conservar-notas`).

El script y sus módulos van dentro de la imagen (`deployment/Dockerfile.production` copia `scripts/` y `src/`): se corre con la imagen que ya trae este cambio desplegada, sin copiar nada al contenedor. Con una imagen anterior al 15 dic 2026 el script no conoce esas opciones: primero se despliega.

```bash
# 1. Localizar las plantillas (org, despacho, id público, versión, secciones, bloques, datos, imágenes, nombre)
docker exec valuos-app node --import tsx scripts/ops/exportar-plantilla-base.ts --listar
docker exec valuos-app node --import tsx scripts/ops/exportar-plantilla-base.ts --listar --org <id>   # solo un despacho

# 2. Exportar cada una, por nombre exacto o por id público; la salida queda en un archivo del servidor
docker exec valuos-app node --import tsx scripts/ops/exportar-plantilla-base.ts \
  --plantilla "PLANTILLA BASE TERRENO CON CONSTRUCCIONES" --conservar-marcas --conservar-notas \
  > /tmp/terreno-urbano-construccion.json
docker exec valuos-app node --import tsx scripts/ops/exportar-plantilla-base.ts \
  --plantilla "PLANTILLA BASE EQUIPO Y MAQUINARIA" --conservar-marcas --conservar-notas \
  > /tmp/equipo-maquinaria.json

# 3. Pasarlos a la Mac. El servidor tiene SSH cerrado a propósito: se imprimen en la consola y se pega la salida
cd /tmp
for x in terreno-urbano-construccion equipo-maquinaria; do
  sha256sum $x.json; echo INICIO-$x; xz -9c $x.json | base64 -w 120; echo FIN-$x
done

# 4. Al terminar, borrar los archivos del servidor
rm -f /tmp/terreno-urbano-construccion.json /tmp/equipo-maquinaria.json
```

En la Mac, en una rama del repositorio, con la salida de la consola copiada (hace falta `xz`: `brew install xz`):

```bash
pbpaste > /tmp/plantillas-base-consola.txt
for x in terreno-urbano-construccion equipo-maquinaria; do
  sed -n "/^INICIO-$x\$/,/^FIN-$x\$/p" /tmp/plantillas-base-consola.txt | sed '1d;$d' | base64 -D | xz -d \
    > src/features/valuations/services/base-template-data/$x.json
  shasum -a 256 src/features/valuations/services/base-template-data/$x.json   # igual a la suma que imprimió el servidor
done
rm -f /tmp/plantillas-base-consola.txt
```

- El resumen sale por la salida de error, así que se ve en la terminal y no ensucia el archivo: secciones y bloques, lo que se quitó, lo que se conservó (nombres de renglón, relleno, párrafos cortos, claves de tipo, unidades) y la línea «Conservado por decisión del operador: N marcas «X» (--conservar-marcas), N notas de tabla (--conservar-notas)». Si hay dos plantillas con el mismo nombre, el script no exporta y lista sus id públicos: se repite con `--plantilla <id público>` (y `--org <id>` si hace falta).
- **Qué revisar antes de subir los archivos:** `reporte.conservado` lista, con su texto y la regla que lo conserva, cada leyenda, clave de tipo, unidad, marca «X» y nota de tabla, y cuenta el relleno de puntos por ubicación; `reporte.porConsultar` lista lo escrito que se vació (ubicación y tipo, sin su texto). Una persona los lee: nada de lo conservado puede ser un valor de un bien concreto ni contenido de terceros (Términos 1.6; Licencia 17.3 y 17.6). Sin `--conservar-marcas` y `--conservar-notas` las marcas y las notas se vacían.
- Si lo conservado tuviera algo que parece un correo, una dirección web, un teléfono, un archivo (una liga, un `.jpg`) o un importe, el script **no exporta** y dice dónde está: se corrige en la plantilla o se avisa a desarrollo.
- **Textos por consultar con el cliente:** para ver los textos de `reporte.porConsultar` y enseñárselos, se agrega `--textos-dudosos /tmp/dudas.json` al comando del paso 2: los escribe **dentro del contenedor**, en un archivo aparte que se saca con `docker cp valuos-app:/tmp/dudas.json /tmp/plantilla-base-dudas-<nombre>.json`. Ese archivo **no va al repositorio**.
- **Dónde van los archivos:** cada uno reemplaza al del mismo nombre en `src/features/valuations/services/base-template-data/`. Se copian tal cual, sin editarlos a mano.
- **Cómo verificar antes de fusionar:** `pnpm test` (`tests/base-templates.test.ts` falla si un archivo trae algo que la regla no conserva, o marcas y notas sin la decisión registrada) y `pnpm test:integration` (crea y guarda un avalúo con cada archivo). Luego `pnpm dev`, «Nuevo avalúo» con cada plantilla base: el avalúo abre con las secciones del cliente, sus puntos y leyendas, sin datos ni imágenes, sin `#REF!` ni `#VALOR!`, y guarda sin avisos. Después del despliegue se repite en producción con un avalúo de prueba.
- En local: `pnpm templates:export-base --listar` y `pnpm templates:export-base --plantilla <id público | nombre> [--org <id>] [--salida <archivo>] [--textos-dudosos <archivo>] [--conservar-marcas] [--conservar-notas]`.

## 27. Tutoriales en video (`TUTORIALS_EMBED_ENABLED`)

«Tutoriales» (`/tutoriales`) lista los videos del canal de YouTube del Proveedor con su enlace «Ver en YouTube»; no necesita ninguna variable. Para agregar o cambiar un video se edita el catálogo (`src/features/tutorials/tutorial-catalog.ts`) y se despliega.

| Variable | Qué es | Valor |
|---|---|---|
| `TUTORIALS_EMBED_ENABLED` | Enciende «Ver aquí»: el video se reproduce dentro de la página, incrustado desde `youtube-nocookie.com` al pulsarlo, y la CSP de `/tutoriales` (solo esa ruta) permite ese marco. | `false` (o vacía), hasta que el aviso de privacidad publicado nombre a YouTube ([LEGAL.md](LEGAL.md), «Tutoriales y YouTube»). |

- Es de **runtime**: va en `production.env`, `pnpm env:check` y reiniciar la app; no hace falta reconstruir.
- **No se enciende antes** de publicar la versión del aviso que lo cubra y de agregar YouTube a «Avisos de terceros»; los pasos están en LEGAL.md.
- Probar en local: `TUTORIALS_EMBED_ENABLED="true"` en `.env`, abrir `/tutoriales` y comprobar en las herramientas del navegador (Red) que no sale nada a `youtube` ni a `google` antes de «Ver aquí» y que después solo sale a `youtube-nocookie.com` y a lo que ese reproductor pida. Lo automatiza `tests/e2e/tutorials.e2e.ts`.
