# Respaldos y recuperación

Cómo se respalda la base de producción, cómo se protege una copia fuera del servidor y cómo se recupera el servicio. El servidor y sus rutas están en [INFRAESTRUCTURA.md](INFRAESTRUCTURA.md); por qué se eligieron `age` y Backblaze B2, en [ADR 0002](adr/0002-respaldos-fuera-del-servidor-age-b2.md).

## Capas de respaldo

| Qué | Cómo | Protege contra |
|---|---|---|
| Base de datos, diario | Volcado en el mismo servidor (sección 1) | Errores humanos: un borrado, un despliegue malo |
| Base de datos y configuración, diario | Copia cifrada fuera del servidor con `age` + Backblaze B2 con Object Lock (sección 3) | Perder el servidor, la cuenta del proveedor o un ataque con root en el VPS |
| Servidor completo, semanal | Respaldo automático de Hostinger, guardado fuera del VPS (se conservan los dos más recientes) | Reconstruir el servidor completo |
| Fotos y documentos | Versionado del bucket S3 de la app (`AWS_S3_BUCKET`), versiones anteriores a 90 días | Borrados y sobrescrituras de archivos |

**Objetivos de recuperación** (los fija el dueño de las cuentas): RPO de 24 h (perder como máximo un día de la base) y RTO de 8 h hábiles (reconstruir en un VPS nuevo desde B2). El volcado diario por sí solo no cumple el RPO si se pierde el servidor: para eso es la copia fuera del servidor.

## 1. Respaldo diario en el servidor

| | Valor |
|---|---|
| Programación | `valuaxis-db-backup.timer` de systemd, 02:30 más hasta 5 min al azar (corre hacia las 02:32) |
| Script | `scripts/ops/backup-db.sh` del código desplegado (`/opt/apps/valuos/repository`) |
| Destino | `/srv/backups/valuos/database/daily/devpware_avaluos_local_<AAAA-MM-DD_HHMM>.dump`, modo 600 |
| Retención | 14 días |
| Verificación | Cada volcado se lee con `pg_restore --list` antes de darse por bueno |
| Resultado | `journalctl -u valuaxis-db-backup -n 30` (no hay archivo de log propio) |

El cron de las 03:30 que describía una versión anterior de [OPERACION.md](OPERACION.md) no se usa: no instalar los dos.

```bash
systemctl list-timers valuaxis-db-backup.timer --no-pager    # próxima y última corrida
ls -lt /srv/backups/valuos/database/daily/ | head -3          # el más reciente debe ser del día
systemctl start valuaxis-db-backup.service                    # respaldo manual (antes de un despliegue o mantenimiento)
```

### Volcados manuales

Los volcados sueltos de antes de un despliegue o un mantenimiento (`predeploy-*`, `premantenimiento-*`) viven en `/srv/backups/valuos`, fuera de `database/daily/`, y no los borra la retención de 14 días. Tienen datos personales: **todo volcado se crea con `umask 077`** para que quede en modo 600.

```bash
umask 077
docker exec valuos-database-migrated pg_dump -U devpware_avaluos_user -Fc devpware_avaluos_local \
  > /srv/backups/valuos/predeploy-$(date +%Y%m%d-%H%M).dump
find /srv/backups/valuos -name '*.dump' -perm /044    # no debe listar nada; si lista, chmod 600
```

## 2. Prueba mensual de restauración

**Con el volcado local:** `restore-test.sh` restaura el volcado más reciente en una base temporal del mismo contenedor, cuenta los avalúos y la borra. No toca la base de producción. Como el timer escribe en `database/daily/`, hay que indicarle la carpeta:

```bash
BACKUP_DIR=/srv/backups/valuos/database/daily /opt/apps/valuos/repository/scripts/ops/restore-test.sh
```

Anotar en la bitácora la fecha, el nombre del volcado, el número de avalúos y cuánto tardó. Un número de avalúos muy por debajo del último registrado es un incidente ([INCIDENTES.md](INCIDENTES.md)).

**Con la copia fuera del servidor:** la prueba se hace en una PC, nunca en el servidor, porque la llave privada no puede tocarlo:

1. Descargar el último `db/devpware_avaluos_local_*.dump.age` desde la consola de B2 (o con una llave de solo lectura que guarda el dueño, nunca el servidor).
2. Descifrar: `age -d -i llave.txt -o ultimo.dump ultimo.dump.age` y borrar `llave.txt`.
3. Restaurar en un contenedor temporal con la misma imagen que `compose.dev.yml`:

   ```bash
   docker run -d --name restore-test -e POSTGRES_PASSWORD=prueba postgis/postgis:18-3.6
   sleep 15
   docker exec restore-test createdb -U postgres restore_test
   docker exec -i restore-test pg_restore -U postgres -d restore_test --no-owner --no-privileges < ultimo.dump
   docker exec restore-test psql -U postgres -d restore_test -Atc 'select count(*) from devpware_avaluos'
   ```

4. Limpiar: `docker rm -f restore-test` y borrar `ultimo.dump` y `ultimo.dump.age` (tienen datos personales).
5. Cada tres meses, descifrar también el último `config/*.tar.gz.age` y confirmar que trae `production.env`.

## 3. Copia cifrada fuera del servidor

### Diseño

```
02:32  valuaxis-db-backup.timer → volcado diario
         └─ al terminar bien (OnSuccess=) → valuaxis-offsite.service
              1) toma el volcado más reciente (falla si tiene más de 24 h)
              2) lo cifra con age -R (en el servidor solo está la LLAVE PÚBLICA) y lo sube a B2
                 con una llave que solo puede escribir (writeFiles)
              3) después, lo mismo con un tar pequeño de configuración (production.env, compose, proxy, sshd_config.d)
              4) si está configurado, avisa a healthchecks.io; si el aviso no llega, healthchecks manda alerta
B2     bucket privado con Object Lock en modo Compliance, 30 días, y ciclo de vida de ~36 días
```

| Pieza | Decisión | Por qué |
|---|---|---|
| Cifrado | [`age`](https://github.com/FiloSottile/age) con un destinatario X25519 | El servidor cifra con la llave pública y **no puede descifrar**. La llave privada nunca toca el VPS |
| Llave privada | Solo con el dueño de las cuentas: en su gestor de contraseñas y en dos sobres cerrados guardados en lugares distintos ([ACCESOS.md](ACCESOS.md), sección 3) | Sin ella nadie abre los respaldos, ni el proveedor, ni el operador, ni un atacante. **Si se pierden las tres copias, los respaldos de B2 no se pueden leer** |
| Subida | `curl` + `jq` contra la API nativa de B2 (v4) | Es el camino documentado que funciona con solo `writeFiles`; la CLI y las herramientas S3 piden más permisos |
| Llave de B2 del servidor | Restringida al bucket, capacidad `writeFiles` y nada más | No puede listar, descargar ni borrar. Si la roban, puede subir basura (tope de gasto en *Caps & Alerts*) u ocultar archivos (ocultar no borra) |
| Object Lock | Compliance, 30 días | Ni la cuenta dueña puede borrar ni acortar el bloqueo. Governance no basta: quien tome la cuenta puede saltarlo |
| Ciclo de vida | Ocultar a los 35 días, borrar 1 día después | La retención casi igual al bloqueo: no quedan copias viejas sin candado |
| Orden | Primero la base, después la configuración | Una ruta de configuración que falte no impide subir la base |
| Aviso | healthchecks.io, periodo 1 día, gracia 3 h (opcional: sin `HC_URL` el script no avisa) | Avisa si falla **y** si deja de correr |

**Qué protege y qué no:** si alguien toma el servidor, no puede abrir, listar ni borrar los respaldos que ya están en B2. La base viva y los volcados locales sí están en claro en el servidor: este diseño protege la copia de recuperación, no sustituye el endurecimiento del servidor.

### Instalación

1. **Desde la cuenta de B2, nunca desde el servidor:** cuenta a nombre de la empresa con verificación en dos pasos; bucket privado con Object Lock (no se puede desactivar después), retención por defecto Compliance 30 días, regla de ciclo de vida y tope de almacenamiento.
2. **En la PC del dueño:** `age-keygen -o valuaxis-respaldos.key`. La llave pública (`age1…`) va al servidor; la privada, al gestor y a los dos sobres. Probar descifrar tecleando la llave desde la hoja; después borrar el archivo.
3. **En la PC, con la CLI `b2`:** crear la llave del servidor solo con `writeFiles` y restringida al bucket; cerrar la sesión de la llave maestra.
4. **En el servidor:** `apt-get install -y age`; la llave pública en `/etc/valuaxis/age-recipients.txt` (644, sin ninguna línea `AGE-SECRET-KEY`); la llave de subida y, si se usa, la URL de healthchecks (`HC_URL`) en `/etc/valuaxis/offsite.env` (600). Es lo único sensible en el servidor y solo sirve para subir.
5. Instalar el script (abajo) en `/opt/apps/valuos/scripts/offsite-backup.sh` (700), la unidad `valuaxis-offsite.service` y un *drop-in* `OnSuccess=valuaxis-offsite.service` en `valuaxis-db-backup.service`; correrlo a mano y leer `/var/log/valuos-offsite.log` (agregarlo a logrotate).
6. **Pruebas obligatorias antes de confiar en él:** `b2_authorize_account` con la llave del servidor debe mostrar exactamente `["writeFiles"]` y solo el bucket de respaldos; en la consola de B2, el archivo subido debe mostrar retención Compliance a +30 días. Si no la muestra, detenerse.

Cambios al script: se prueban primero en el servidor y entran al repositorio en `scripts/ops/` por PR, con su nota en [OPERACION.md](OPERACION.md).

### Script

No contiene secretos: los lee de `/etc/valuaxis/offsite.env`.

```bash
#!/usr/bin/env bash
# Encrypt the newest daily DB dump and a small config tarball with age (public key only)
# and upload them to Backblaze B2 with a write-only key. Nothing here can read or delete backups.
set -Eeuo pipefail
umask 077
. /etc/valuaxis/offsite.env

DAILY=/srv/backups/valuos/database/daily
RECIPIENTS=/etc/valuaxis/age-recipients.txt
CONFIG_PATHS=(opt/apps/valuos/secrets opt/apps/valuos/deployment opt/platform/proxy srv/data/proxy etc/ssh/sshd_config.d)
STAMP=$(date +%Y-%m-%d_%H%M)
WORK=$(mktemp -d)

ping_hc() { [ -n "${HC_URL:-}" ] || return 0; curl -fsS -m 10 --retry 3 "$HC_URL$1" > /dev/null || true; } # optional
trap 'rm -rf "$WORK"' EXIT
trap 'ping_hc /fail; echo "$(date -Is) offsite FAIL line $LINENO" >&2' ERR
ping_hc /start

# Newest dump, and refuse to upload a stale one (means the 02:32 job did not really run)
DUMP=$(ls -1t "$DAILY"/devpware_avaluos_local_*.dump | head -1)
[ -n "$(find "$DUMP" -mmin -1440)" ] || { echo "newest dump older than 24 h: $DUMP" >&2; false; }

# B2 native API v4; credentials go through stdin so they never show up in `ps`
AUTH=$(printf 'user = "%s:%s"\n' "$B2_KEY_ID" "$B2_APP_KEY" \
  | curl -fsS -m 30 --retry 3 -K - https://api.backblazeb2.com/b2api/v4/b2_authorize_account)
API=$(jq -r '.apiInfo.storageApi.apiUrl' <<< "$AUTH")
TOKEN=$(jq -r '.authorizationToken' <<< "$AUTH")
BUCKET_ID=$(jq -r '.apiInfo.storageApi.allowed.buckets[0].id' <<< "$AUTH")
upload() { # $1 local file, $2 object name (only [A-Za-z0-9_./-], so no percent-encoding needed)
  local sha up attempt
  sha=$(sha1sum "$1" | cut -d' ' -f1)
  # B2 asks for a fresh upload URL after a 503 or an expired token, so every attempt gets its own
  for attempt in 1 2 3; do
    if up=$(curl -fsS -m 30 -H "Authorization: $TOKEN" "$API/b2api/v4/b2_get_upload_url?bucketId=$BUCKET_ID") &&
       curl -fsS -m 3600 \
         -H "Authorization: $(jq -r '.authorizationToken' <<< "$up")" -H "X-Bz-File-Name: $2" \
         -H "Content-Type: application/octet-stream" -H "X-Bz-Content-Sha1: $sha" \
         --data-binary @"$1" "$(jq -r '.uploadUrl' <<< "$up")" > /dev/null; then
      return 0
    fi
    echo "$(date -Is) upload attempt $attempt failed: $2" >&2
    [ "$attempt" -eq 3 ] || sleep $((attempt * 60))
  done
  return 1
}

# The database goes first: a missing config path below must not block it
age -R "$RECIPIENTS" -o "$WORK/db.age" "$DUMP"
upload "$WORK/db.age" "db/$(basename "$DUMP").age"
echo "$(date -Is) offsite DB OK: $(basename "$DUMP") $(du -h "$WORK/db.age" | cut -f1)"

tar -C / -czf - "${CONFIG_PATHS[@]}" | age -R "$RECIPIENTS" -o "$WORK/config.age"
upload "$WORK/config.age" "config/config_$STAMP.tar.gz.age"

ping_hc ""
echo "$(date -Is) offsite OK"
```

Si falla la parte de configuración, la base ya quedó subida, el aviso de healthchecks (si está configurado) marca la falla y el log dice `offsite DB OK` seguido de `offsite FAIL`. Se cifra a un archivo temporal antes de subir porque `b2_upload_file` exige `Content-Length`. Cada archivo tiene hasta tres intentos y cada intento pide una URL de subida nueva (`b2_get_upload_url`), como indica B2 tras un 503 o un token vencido. Volumen esperado: el volcado diario ronda 730 MB, así que ~36 días suman unos 26 GB en B2; pasa los 10 GB gratuitos y el excedente se cobra por GB almacenado (revisar la tarifa vigente de Backblaze y el tope en *Caps & Alerts*). A 1 MB/s la subida de la base tarda unos 12 minutos; el tiempo máximo por archivo es de 1 h.

## 4. «Se perdió el servidor»

| Paso | Qué hacer |
|---|---|
| 1. Elegir el camino | **A)** hPanel → VPS → *Snapshots y respaldos*: restaurar el respaldo semanal (servidor completo, ~1 h 10 min). **B)** Si Hostinger o la cuenta no están disponibles, o el respaldo no sirve: VPS nuevo con Ubuntu 24.04 y la copia de B2 |
| 2. B) Reinstalar | Docker, usuarios y firewall según [INFRAESTRUCTURA.md](INFRAESTRUCTURA.md), [OPERACION.md](OPERACION.md) y la política de SSH de [ACCESOS.md](ACCESOS.md) |
| 3. B) Configuración | En una PC: descargar el último `config/*.tar.gz.age`, descifrarlo y copiar al servidor nuevo `production.env`, los compose, la configuración del proxy y la de SSH (`sshd_config.d`) |
| 4. Base de datos | En la PC: descargar y descifrar el último `db/*.dump.age`; copiar el `.dump` al servidor, levantar PostGIS y `pg_restore --no-owner` en una base vacía. Con el camino A, comparar la fecha del volcado de B2 con la del respaldo de Hostinger y quedarse con el más reciente |
| 5. Archivos | Siguen en S3, no dependen del VPS. Si se borraron, recuperar las versiones anteriores desde la consola de AWS (versionado) |
| 6. Volver a servicio | Levantar la app y el proxy, apuntar el DNS a la IP nueva si cambió, revisar con la lista de [INCIDENTES.md](INCIDENTES.md) y reinstalar el respaldo |
| 7. Cerrar | Borrar de la PC los archivos descifrados. Si se sospecha un ataque, rotar las llaves ([ACCESOS.md](ACCESOS.md)) |

La llave privada **nunca** se copia al servidor, ni siquiera al restaurar: se descifra en la PC y se sube el resultado.

**Avalúos suprimidos al vencer su guarda** ([CUENTAS.md](CUENTAS.md#guarda-de-los-avalúos-concluidos)): un respaldo de la base puede traer de vuelta avalúos que ya se habían suprimido. Después de restaurar, correr `scripts/ops/guarda-avaluos.ts --dry-run` y luego `--apply` ([OPERACION.md](OPERACION.md) §21): los que ya tenían su aviso enviado hace treinta días o más se suprimen otra vez. Los respaldos con avalúos ya suprimidos salen solos de B2 con su ciclo de vida (~36 días) y del respaldo semanal de Hostinger (se conservan los dos más recientes). En S3, las versiones anteriores de los archivos borrados se van con la regla de ciclo de vida de versiones no actuales.
