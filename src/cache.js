// Caché sencilla sobre D1 (tabla kv_cache). Se usa para no consultar AEMET ni el SAIH
// en cada visita y para poder servir el último dato bueno si la fuente falla.

export async function cacheGet(env, key) {
  try {
    const row = await env.DB.prepare("SELECT v, expires, saved_at FROM kv_cache WHERE k = ?").bind(key).first();
    if (!row) return null;
    return { value: JSON.parse(row.v), fresh: row.expires > Date.now(), savedAt: row.saved_at };
  } catch { return null; }
}

export async function cachePut(env, key, value, ttlMs) {
  try {
    const t = Date.now();
    await env.DB.prepare(
      "INSERT INTO kv_cache (k, v, expires, saved_at) VALUES (?, ?, ?, ?) " +
      "ON CONFLICT(k) DO UPDATE SET v = excluded.v, expires = excluded.expires, saved_at = excluded.saved_at"
    ).bind(key, JSON.stringify(value), t + ttlMs, t).run();
  } catch { /* la caché es opcional */ }
}

// Devuelve { value, stale, savedAt }. Si la descarga falla y hay copia antigua, la sirve marcada como stale.
export async function cached(env, key, ttlMs, producer) {
  const hit = await cacheGet(env, key);
  if (hit && hit.fresh) return { value: hit.value, stale: false, savedAt: hit.savedAt };
  try {
    const value = await producer();
    await cachePut(env, key, value, ttlMs);
    return { value, stale: false, savedAt: Date.now() };
  } catch (err) {
    if (hit) return { value: hit.value, stale: true, savedAt: hit.savedAt, error: String(err && err.message || err) };
    throw err;
  }
}
