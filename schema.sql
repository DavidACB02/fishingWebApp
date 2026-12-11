-- Esquema completo para una instalación NUEVA (base D1 vacía).
-- Si ya tienes la bitácora funcionando, NO uses este archivo: ejecuta migracion-2.sql.

CREATE TABLE IF NOT EXISTS catches (
  id          TEXT PRIMARY KEY,
  species     TEXT NOT NULL,
  quantity    INTEGER NOT NULL,
  date        TEXT NOT NULL,        -- YYYY-MM-DD
  location    TEXT,
  weather     TEXT,
  bait        TEXT,
  photo_key   TEXT,                 -- (compatibilidad) clave única antigua en R2
  photo_keys  TEXT,                 -- JSON con las claves del álbum: ["k1","k2",...]
  owner_id    TEXT,                 -- id público del navegador que la subió
  owner_token TEXT,                 -- token secreto de ese navegador
  created_at  INTEGER NOT NULL,     -- epoch en milisegundos
  user_id     TEXT,                 -- autor con cuenta
  trip_id     TEXT
);
CREATE INDEX IF NOT EXISTS idx_catches_created ON catches (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_catches_user ON catches (user_id);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY, nick TEXT NOT NULL, nick_key TEXT NOT NULL UNIQUE,
  pin_hash TEXT NOT NULL, pin_salt TEXT NOT NULL,
  fails INTEGER NOT NULL DEFAULT 0, locked_until INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  is_admin INTEGER NOT NULL DEFAULT 0,
  ajuste_salidas INTEGER NOT NULL DEFAULT 0, ajuste_picadas INTEGER NOT NULL DEFAULT 0,
  ajuste_capturas INTEGER NOT NULL DEFAULT 0, ajuste_perdidas INTEGER NOT NULL DEFAULT 0,
  ajuste_peces INTEGER NOT NULL DEFAULT 0, ajuste_asistencias INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS admin_log (id TEXT PRIMARY KEY, admin_id TEXT NOT NULL, admin_nick TEXT, user_id TEXT, user_nick TEXT, accion TEXT NOT NULL, detalle TEXT, created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS idx_admin_log_fecha ON admin_log (created_at DESC);
CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions (user_id);
CREATE TABLE IF NOT EXISTS trips (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, place TEXT, started_at INTEGER NOT NULL, ended_at INTEGER, group_id TEXT);
CREATE TABLE IF NOT EXISTS trip_members (group_id TEXT NOT NULL, user_id TEXT NOT NULL, invited_by TEXT NOT NULL, estado TEXT NOT NULL, trip_id TEXT, created_at INTEGER NOT NULL, PRIMARY KEY (group_id, user_id));
CREATE INDEX IF NOT EXISTS idx_trip_members_user ON trip_members (user_id);
CREATE TABLE IF NOT EXISTS catch_assists (catch_id TEXT NOT NULL, user_id TEXT NOT NULL, estado TEXT NOT NULL, origen TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (catch_id, user_id));
CREATE INDEX IF NOT EXISTS idx_catch_assists_user ON catch_assists (user_id);
CREATE INDEX IF NOT EXISTS idx_trips_user ON trips (user_id, started_at DESC);
CREATE TABLE IF NOT EXISTS bites (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, trip_id TEXT, created_at INTEGER NOT NULL, catch_id TEXT, lost_at INTEGER);
CREATE INDEX IF NOT EXISTS idx_bites_user ON bites (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_bites_catch ON bites (catch_id);
CREATE TABLE IF NOT EXISTS kv_cache (k TEXT PRIMARY KEY, v TEXT NOT NULL, expires INTEGER NOT NULL, saved_at INTEGER NOT NULL);
