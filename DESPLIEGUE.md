# Fiching — puesta en marcha

App de pesca en Cloudflare Pages. Usa **el mismo proyecto, la misma base de datos y las
mismas fotos** que la bitácora original (`bitacora-pesca-app`), así que no se pierde nada.
La carpeta antigua `cloudflare-pages\` no se ha tocado y sigue sirviendo para volver atrás.

Todos los comandos se ejecutan en PowerShell **dentro de esta carpeta** (`fiching-app\`).

## 1. Migrar la base de datos (una sola vez)

```powershell
wrangler d1 execute bitacora-pesca --remote --file=migracion-2.sql
```

Solo añade tablas nuevas y dos columnas opcionales a `catches`. La bitácora que ya está
publicada sigue funcionando igual. Si lo ejecutas dos veces dará un error de "duplicate
column": es inofensivo, significa que ya estaba hecho.

## 2. Clave de AEMET (gratis)

1. Pídela en <https://opendata.aemet.es/centrodedescargas/altaUsuario> (llega por correo).
2. Guárdala como secreto, para la beta y para producción:

```powershell
wrangler pages secret put AEMET_API_KEY --project-name=bitacora-pesca-app --env preview
wrangler pages secret put AEMET_API_KEY --project-name=bitacora-pesca-app --env production
```

Sin la clave todo lo demás funciona; la tarjeta del tiempo avisa de que falta.

**Opcional — código de grupo.** Para que solo vosotros podáis crear usuario:

```powershell
wrangler pages secret put CODIGO_GRUPO --project-name=bitacora-pesca-app --env preview
wrangler pages secret put CODIGO_GRUPO --project-name=bitacora-pesca-app --env production
```

## 3. Publicar la beta

```powershell
wrangler pages deploy public --project-name=bitacora-pesca-app --branch beta --commit-dirty=true
```

Queda en **https://beta.<tu-proyecto>.pages.dev**. La web actual no cambia.

### Qué comprobar en la beta

- **Inicio → embalse/río**: que aparezcan datos y la hora de actualización. Es lo único que
  no se ha podido probar contra el servidor real desde Cloudflare: si sale «El SAIH no
  responde», es que la Confederación bloquea las peticiones desde Cloudflare (ver más abajo).
- **Inicio → tiempo**: con la clave puesta debe salir la predicción del municipio.
- **Panel**: crear usuario, empezar salida, picada, captura con la cámara.
- **Ranking** y **Bitácora** (autor en las tarjetas, editar y borrar solo las tuyas).

## 4. Pasar a producción

Cuando la beta esté bien:

```powershell
wrangler pages deploy public --project-name=bitacora-pesca-app --branch main --commit-dirty=true
```

Para volver a la versión anterior: Cloudflare → Pages → bitacora-pesca-app → Deployments →
«Rollback» en el despliegue antiguo (o desplegar otra vez desde `cloudflare-pages\`).

## Actualización con administración (migración 3)

Antes de desplegar la versión con panel de administración, ejecuta una vez:

```powershell
wrangler d1 execute bitacora-pesca --remote --file=migracion-3.sql
```

Si falla con «Authentication error [code: 10000]» (el envío de archivos SQL de Wrangler no
acepta bien la sesión de `wrangler login`), ejecútala como comando, que va por otra vía:

```powershell
wrangler d1 execute bitacora-pesca --remote --command="ALTER TABLE users ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0; ALTER TABLE users ADD COLUMN ajuste_salidas INTEGER NOT NULL DEFAULT 0; ALTER TABLE users ADD COLUMN ajuste_picadas INTEGER NOT NULL DEFAULT 0; ALTER TABLE users ADD COLUMN ajuste_capturas INTEGER NOT NULL DEFAULT 0; ALTER TABLE users ADD COLUMN ajuste_perdidas INTEGER NOT NULL DEFAULT 0; ALTER TABLE users ADD COLUMN ajuste_peces INTEGER NOT NULL DEFAULT 0; CREATE TABLE IF NOT EXISTS admin_log (id TEXT PRIMARY KEY, admin_id TEXT NOT NULL, admin_nick TEXT, user_id TEXT, user_nick TEXT, accion TEXT NOT NULL, detalle TEXT, created_at INTEGER NOT NULL); CREATE INDEX IF NOT EXISTS idx_admin_log_fecha ON admin_log (created_at DESC); UPDATE users SET is_admin = 1 WHERE nick_key = 'admin'"
```

Añade el permiso de administrador (se lo da a la cuenta **Admin**), los ajustes de
contadores y el registro de cambios. Si despliegas antes de ejecutarla, la app sigue
funcionando pero nadie ve el panel de administración.

Para dar el permiso a otra cuenta más adelante, desde el propio panel (casilla
«Administrador») o con:

```powershell
wrangler d1 execute bitacora-pesca --remote --command="UPDATE users SET is_admin = 1 WHERE nick_key = 'apodo en minusculas sin acentos'"
```

## Actualización con equipos y asistencias (migración 4)

Antes de desplegar esta versión, ejecuta una vez (como comando, que es la vía que funciona con tu sesión):

```powershell
wrangler d1 execute bitacora-pesca --remote --command="ALTER TABLE trips ADD COLUMN group_id TEXT; CREATE TABLE IF NOT EXISTS trip_members (group_id TEXT NOT NULL, user_id TEXT NOT NULL, invited_by TEXT NOT NULL, estado TEXT NOT NULL, trip_id TEXT, created_at INTEGER NOT NULL, PRIMARY KEY (group_id, user_id)); CREATE INDEX IF NOT EXISTS idx_trip_members_user ON trip_members (user_id); CREATE TABLE IF NOT EXISTS catch_assists (catch_id TEXT NOT NULL, user_id TEXT NOT NULL, estado TEXT NOT NULL, origen TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (catch_id, user_id)); CREATE INDEX IF NOT EXISTS idx_catch_assists_user ON catch_assists (user_id); ALTER TABLE users ADD COLUMN ajuste_asistencias INTEGER NOT NULL DEFAULT 0"
```

Si despliegas antes, la app funciona igual pero sin equipos ni asistencias; en cuanto ejecutes
la migración se activan solos en un minuto.

## Servicios aparte: 7dtd-daylength

`servicios/7dtd-daylength/` es un Worker de Cloudflare independiente (mismo cuenta, otro
despliegue). Cloudflare Pages no admite tareas programadas (cron), por eso no va dentro de la
app: `wrangler pages deploy public` no lo sube ni lo toca, y él no toca la app.

Cada día a las 05:10 (hora de Madrid) entra por telnet a `monosmantenio.myserver.gs:8081` y ejecuta
`setgamepref DayNightLength 1152`. Pasos detallados en `servicios/7dtd-daylength/LEEME.txt`.

```powershell
cd M:\Herramientas\Fiching\servicios\7dtd-daylength
npx wrangler deploy
npx wrangler secret put TELNET_PASSWORD
```

## Instalar en el móvil

- **Android (Chrome):** menú ⋮ → «Instalar aplicación».
- **iPhone (Safari):** botón compartir → «Añadir a pantalla de inicio».

---

## Cómo funciona

| Sección | Qué hace | De dónde salen los datos |
|---|---|---|
| Inicio | Tu zona (buscador o ubicación) con tres secciones: Aguas, Clima y Cielo | SAIH Guadalquivir · AEMET · cálculo propio |
| Bitácora | La de siempre, con autor y edición | D1 + R2 |
| Ranking | Capturas, picadas, pérdidas, salidas y efectividad | D1 |
| Panel | Apodo + PIN, salida, picada, captura con cámara | D1 |

### Reglas del panel

- **Salida**: «Empezar» suma +1 salida; «Terminar» la cierra. Si se olvida abierta, se cierra
  sola a las 18 h.
- **Picada**: +1 y queda *pendiente* 20 minutos.
- **Captura**: abre la cámara, sube la foto a la bitácora con tu usuario y convierte la picada
  pendiente en captura. Si no había picada apuntada, se crea una (nunca hay más capturas que
  picadas).
- **Pérdida**: una picada pendiente cuenta como perdida si pulsas «Se escapó», si apuntas otra
  picada, si terminas la salida o si pasan los 20 minutos sin captura.
- **Efectividad** = capturas ÷ (capturas + pérdidas).
- Sin cobertura, las picadas se guardan en el móvil y se envían solas al volver la conexión.
  Las fotos no: hay que pulsar «Guardar» con conexión.

Los tiempos están en `src/actividad.js` (`VENTANA_MS`, `DESHACER_MS`).

### Cambiar las fotos de una captura

Al **editar** una captura (lápiz en la Bitácora) aparece el apartado de fotos con las que ya
tiene: puedes quitar cualquiera (×), añadir nuevas de la galería o la cámara y elegir la
**portada** con la estrella (★), que es la que se ve en la tarjeta. Las fotos quitadas se borran
de R2 al guardar. Si no tocas las fotos, se quedan como estaban. No necesita migración.

### Equipos y asistencias

- Con una salida en curso, **Equipo → Añadir compañeros** abre la lista de usuarios
  registrados. A los elegidos les llega una invitación a su panel.
- **Unirme** empieza su salida en el mismo sitio (+1 salida) y lo mete en el equipo;
  **No voy** la rechaza (se le puede volver a invitar). Si el anfitrión termina su salida, las
  invitaciones pendientes desaparecen; los que se unieron terminan la suya cuando quieran.
- Al registrar una captura (con la cámara o en el formulario de la Bitácora) hay un apartado
  **Dar asistencias**: abre una ventana con todos los usuarios registrados; solo se pueden marcar
  los que estaban en el equipo de esa salida (el resto aparece gris, «no estaba en el equipo»).
  Los marcados suman una asistencia al momento, sin confirmar. Al **editar** una captura tuya
  también puedes cambiar sus asistencias.
- Si se te olvidó, el compañero puede **Pedir una asistencia** desde su panel en capturas del
  equipo de los últimos 30 días. Quien pescó la acepta o la rechaza en **Te piden asistencia**.
- Las asistencias salen en la Bitácora («Ayuda: …»), en el ranking (también se puede ordenar
  por ellas) y en la administración, donde se pueden ajustar como el resto de contadores.

### Usuarios

- Apodo único (no distingue mayúsculas ni acentos) y PIN de 4 a 8 números.
- El PIN se guarda cifrado (PBKDF2); no se puede recuperar. Tras 5 fallos, bloqueo de 10 min.
- Las capturas siguen llevando el token del navegador (`bp_owner_token`), como antes: puede
  editar o borrar una captura quien tenga ese token **o** la sesión del usuario que la subió.
- Se puede seguir subiendo capturas sin usuario (anónimas); esas no cuentan en el ranking.

### Dónde estás: localización por barridos

El botón de ubicación (junto al buscador) manda tu posición a `/api/hydro/cerca`, que trabaja
sobre la geometría real de la cuenca (contornos de los embalses, cauces de los ríos y posición
de las estaciones del SAIH, sacados del servidor de mapas de la Confederación):

1. Busca agua en barridos de 200 m, 500 m, 1, 2, 3, 5, 8, 12 y 20 km. El primer barrido que
   encuentra algo manda, así que en la orilla de un río no aparece un embalse lejano.
2. Si estás dentro de un embalse (o a menos de 150 m de su orilla), es ese embalse.
3. Si es un río, sitúa tu punto sobre el cauce y calcula a cuántos km estás de la
   desembocadura. Con eso elige la estación de lectura más cercana a ti siguiendo el río y
   solo muestra los embalses cuya agua te llega (los de río arriba y los de afluentes que
   entran río arriba). Los que entran río abajo aparecen aparte como «no influyen aquí».
4. Si hay otra agua muy cerca (por ejemplo, en una confluencia), ofrece cambiar con un toque.

La geometría está en `src/cuencas/guadalquivir-geo.js` y se genera con
`python3 tools/construir-geo.py` a partir de los datos guardados en `tools/datos-chg/`.

### Administración

Solo para cuentas con permiso (Admin). Desde **Panel → Administración**:

- Lista de usuarios con salidas, picadas, capturas, pérdidas y peces, alta, última actividad
  y sesiones abiertas.
- Cambiar cualquier contador. No se borran los registros reales: se guarda la diferencia
  como ajuste («real 1 · ajuste +6»). Los ajustes cuentan en el ranking «Siempre» y en el
  panel del usuario, no en «Mes» ni «Año». «Volver a los reales» quita los ajustes.
- Cambiar el apodo, poner un PIN nuevo (el actual no se puede ver: se guarda cifrado),
  desbloquear a quien falló el PIN 5 veces, cerrar sus sesiones, dar o quitar el permiso de
  administrador y borrar la cuenta (sus capturas quedan anónimas o se borran con sus fotos).
- En la Bitácora, el administrador puede editar o borrar cualquier captura.
- Todo queda en el «Registro de cambios», sin guardar nunca ningún PIN.
- No puedes quitarte el permiso ni borrarte a ti mismo, para no quedarte sin administrador.

### Embalses y ríos

- Cuenca integrada: **Guadalquivir**. El SAIH no tiene API; se leen sus tablas públicas y se
  guardan 10 minutos. Si deja de responder, se enseña el último dato guardado con un aviso.
- El SAIH publica el **caudal que sale** de cada embalse, no la posición de las compuertas.
  La app lo resume así (umbrales en `src/cuencas/guadalquivir.js`):
  sin suelta (< 0,05 m³/s) · suelta mínima (< 1 m³/s) · soltando agua (≥ 1 m³/s).
- Qué embalse está en qué río, y qué río desemboca en cuál, es una lista hecha a mano en
  `src/cuencas/guadalquivir-catalogo.js`. Si ves un embalse mal colocado, se corrige ahí.
- **Añadir otra cuenca**: crear `src/cuencas/<cuenca>.js` con la misma forma que
  `guadalquivir.js` y añadirla a la lista de `src/hydro.js`. Cada confederación tiene una web
  distinta, así que cada una necesita su propio lector.
- Si la Confederación bloquease las peticiones desde Cloudflare, la alternativa es un pequeño
  programa en tu PC o servidor que lea el SAIH cada 10 minutos y lo suba a la base de datos.

### Probar en local (opcional)

```powershell
npm install
copy .dev.vars.example .dev.vars
wrangler d1 execute bitacora-pesca --local --file=schema.sql
node test/mock-upstream.mjs        # en otra terminal: imita al SAIH y a AEMET
npm run dev                        # http://127.0.0.1:8788
npm test                           # pruebas de los lectores de datos
node test/api-local.mjs            # prueba completa de la API contra el servidor local
node test/admin-local.mjs          # administración (necesita una cuenta Admin/0000 con is_admin = 1)
node test/equipo-local.mjs         # equipos y asistencias (necesita la migración 4 en local)
node test/fotos-local.mjs          # cambiar las fotos de una captura ya guardada
```

En local, la identificación por IA necesita iniciar sesión en Cloudflare; el resto no.
