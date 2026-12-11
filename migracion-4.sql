-- Migración 4: equipos de salida y asistencias.
-- Ejecútala UNA vez, ANTES de desplegar esta versión. Mejor como comando (la vía de archivo
-- falla con la sesión de wrangler login); el comando de una línea está en DESPLIEGUE.md.
--
-- · trips.group_id: salidas del mismo equipo (el id de la salida del anfitrión).
-- · trip_members: a quién invitó el anfitrión y si se ha unido.
-- · catch_assists: quién ayudó en cada captura (ok = cuenta; pendiente = la pidió el ayudante).
-- · ajuste_asistencias: corrección del administrador al contador de asistencias.

ALTER TABLE trips ADD COLUMN group_id TEXT;
CREATE TABLE IF NOT EXISTS trip_members (group_id TEXT NOT NULL, user_id TEXT NOT NULL, invited_by TEXT NOT NULL, estado TEXT NOT NULL, trip_id TEXT, created_at INTEGER NOT NULL, PRIMARY KEY (group_id, user_id));
CREATE INDEX IF NOT EXISTS idx_trip_members_user ON trip_members (user_id);
CREATE TABLE IF NOT EXISTS catch_assists (catch_id TEXT NOT NULL, user_id TEXT NOT NULL, estado TEXT NOT NULL, origen TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (catch_id, user_id));
CREATE INDEX IF NOT EXISTS idx_catch_assists_user ON catch_assists (user_id);
ALTER TABLE users ADD COLUMN ajuste_asistencias INTEGER NOT NULL DEFAULT 0;
