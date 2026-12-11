-- Migración 2: usuarios (apodo + PIN), salidas, picadas, autor de las capturas y caché.
-- Ejecútala UNA sola vez sobre la base D1 que ya tienes:
--
--   wrangler d1 execute bitacora-pesca --remote --file=migracion-2.sql
--
-- Solo AÑADE cosas (tablas nuevas y dos columnas opcionales en "catches"), así que la
-- bitácora que ya está publicada sigue funcionando igual mientras pruebas la beta.

CREATE TABLE IF NOT EXISTS users (
  id           TEXT PRIMARY KEY,
  nick         TEXT NOT NULL,             -- apodo tal cual lo escribió
  nick_key     TEXT NOT NULL UNIQUE,      -- apodo sin mayúsculas ni acentos (unicidad)
  pin_hash     TEXT NOT NULL,             -- PBKDF2-SHA256 del PIN (el PIN no se guarda)
  pin_salt     TEXT NOT NULL,
  fails        INTEGER NOT NULL DEFAULT 0,   -- intentos fallidos seguidos
  locked_until INTEGER NOT NULL DEFAULT 0,   -- bloqueo temporal (epoch ms)
  created_at   INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,            -- SHA-256 del token que guarda el navegador
  user_id    TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions (user_id);

CREATE TABLE IF NOT EXISTS trips (        -- salidas de pesca
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL,
  place      TEXT,
  started_at INTEGER NOT NULL,
  ended_at   INTEGER                      -- NULL = salida en curso
);
CREATE INDEX IF NOT EXISTS idx_trips_user ON trips (user_id, started_at DESC);

CREATE TABLE IF NOT EXISTS bites (        -- picadas
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL,
  trip_id    TEXT,
  created_at INTEGER NOT NULL,
  catch_id   TEXT,                        -- captura en la que acabó (NULL = aún no / perdida)
  lost_at    INTEGER                      -- cuándo se dio por perdida
);
CREATE INDEX IF NOT EXISTS idx_bites_user ON bites (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_bites_catch ON bites (catch_id);

CREATE TABLE IF NOT EXISTS kv_cache (     -- caché de AEMET y del SAIH
  k        TEXT PRIMARY KEY,
  v        TEXT NOT NULL,
  expires  INTEGER NOT NULL,
  saved_at INTEGER NOT NULL
);

ALTER TABLE catches ADD COLUMN user_id TEXT;   -- autor con cuenta (NULL = anónimo, como hasta ahora)
ALTER TABLE catches ADD COLUMN trip_id TEXT;   -- salida durante la que se registró
CREATE INDEX IF NOT EXISTS idx_catches_user ON catches (user_id);
