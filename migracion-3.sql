-- Migración 3: administración.
-- Ejecútala UNA sola vez, ANTES de desplegar esta versión:
--
--   wrangler d1 execute bitacora-pesca --remote --file=migracion-3.sql
--
-- · is_admin: quién puede abrir el panel de administración (se da a la cuenta Admin).
-- · ajuste_*: correcciones del administrador a los contadores de cada usuario. Los datos reales
--   (salidas, picadas, capturas) no se tocan: se guarda la diferencia hasta el total deseado.
-- · admin_log: registro de todo lo que se cambia desde el panel de administración.

ALTER TABLE users ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN ajuste_salidas INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN ajuste_picadas INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN ajuste_capturas INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN ajuste_perdidas INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN ajuste_peces INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS admin_log (
  id         TEXT PRIMARY KEY,
  admin_id   TEXT NOT NULL,
  admin_nick TEXT,
  user_id    TEXT,
  user_nick  TEXT,
  accion     TEXT NOT NULL,
  detalle    TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_admin_log_fecha ON admin_log (created_at DESC);

-- El permiso va ligado a la cuenta (su id), no al apodo: si luego cambias el apodo, sigues siendo admin.
UPDATE users SET is_admin = 1 WHERE nick_key = 'admin';
