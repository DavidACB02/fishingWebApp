// ¿Qué migraciones están aplicadas? La app funciona con o sin ellas: lo que falte se desactiva.
// Lo que ya existe se recuerda para siempre; lo que falta se vuelve a mirar cada minuto, para
// que en cuanto se ejecute una migración se empiece a usar sin volver a desplegar.
let cache = null, mirado = 0;

export async function esquema(env) {
  if (cache && cache.ajustes && cache.equipos && cache.ajusteAsist) return cache;
  if (cache && Date.now() - mirado < 60000) return cache;
  mirado = Date.now();
  try {
    const cols = ((await env.DB.prepare("PRAGMA table_info(users)").all()).results || []).map((c) => c.name);
    const tablas = ((await env.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all()).results || []).map((t) => t.name);
    cache = {
      ajustes: cols.includes("ajuste_picadas"),                                   // migración 3
      equipos: tablas.includes("trip_members") && tablas.includes("catch_assists"), // migración 4
      ajusteAsist: cols.includes("ajuste_asistencias"),                           // migración 4
    };
  } catch {
    cache = { ajustes: false, equipos: false, ajusteAsist: false };
  }
  return cache;
}
