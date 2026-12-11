// Reglas del panel: salidas, picadas, capturas y pérdidas.
//
//  · Una PICADA queda "pendiente" hasta que pasa una de estas cosas:
//      - llega una captura            -> picada convertida en captura
//      - el usuario pulsa "se escapó" -> pérdida
//      - marca otra picada            -> la anterior cuenta como pérdida
//      - termina la salida            -> pérdida
//      - pasan VENTANA_MS sin captura -> pérdida (se calcula al leer, sin tareas programadas)
//  · Toda captura de un usuario con cuenta lleva una picada asociada: si no había ninguna
//    pendiente se crea una, para que nunca haya más capturas que picadas.

export const VENTANA_MS = 20 * 60 * 1000;      // tiempo para subir la captura tras la picada
export const DESHACER_MS = 5 * 60 * 1000;      // margen para deshacer una picada pulsada por error
export const SALIDA_MAX_MS = 18 * 60 * 60 * 1000; // una salida olvidada abierta se cierra sola

import { esquema } from "./esquema.js";
import { equipoDeGrupo, invitacionesDe, solicitudesRecibidas, capturasParaPedir } from "./equipo.js";

const uuid = () => crypto.randomUUID();

// Hora del evento: se acepta la del móvil (por si se apuntó sin cobertura) dentro de un margen.
export function horaEvento(at) {
  const t = Date.now();
  const n = Number(at);
  if (!Number.isFinite(n)) return t;
  if (n > t + 60 * 1000 || n < t - 48 * 60 * 60 * 1000) return t;
  return Math.floor(n);
}

export async function salidaActiva(env, userId) {
  const { equipos } = await esquema(env);
  const trip = await env.DB.prepare(
    `SELECT id, place, started_at${equipos ? ", COALESCE(group_id, id) AS group_id" : ", id AS group_id"} FROM trips WHERE user_id = ? AND ended_at IS NULL ORDER BY started_at DESC LIMIT 1`
  ).bind(userId).first();
  if (!trip) return null;
  if (Date.now() - trip.started_at > SALIDA_MAX_MS) {
    // se quedó abierta: se cierra en la última actividad registrada
    const last = await env.DB.prepare("SELECT MAX(created_at) AS t FROM bites WHERE trip_id = ?").bind(trip.id).first();
    await terminarSalida(env, userId, trip.id, Math.max(trip.started_at, (last && last.t) || 0));
    return null;
  }
  return trip;
}

export async function terminarSalida(env, userId, tripId, cuando = Date.now()) {
  await env.DB.batch([
    env.DB.prepare("UPDATE trips SET ended_at = ? WHERE id = ? AND user_id = ? AND ended_at IS NULL").bind(cuando, tripId, userId),
    env.DB.prepare("UPDATE bites SET lost_at = ? WHERE user_id = ? AND catch_id IS NULL AND lost_at IS NULL").bind(cuando, userId),
  ]);
}

// grupo: id de la salida del anfitrión si te unes a un equipo; si no, la salida es su propio grupo
export async function empezarSalida(env, userId, place, cuando = Date.now(), grupo = null) {
  const activa = await salidaActiva(env, userId);
  if (activa) await terminarSalida(env, userId, activa.id, cuando);
  const id = uuid();
  const { equipos } = await esquema(env);
  if (equipos) {
    await env.DB.prepare("INSERT INTO trips (id, user_id, place, started_at, group_id) VALUES (?, ?, ?, ?, ?)")
      .bind(id, userId, place || null, cuando, grupo || id).run();
  } else {
    await env.DB.prepare("INSERT INTO trips (id, user_id, place, started_at) VALUES (?, ?, ?, ?)")
      .bind(id, userId, place || null, cuando).run();
  }
  return { id, place: place || null, started_at: cuando, group_id: grupo || id };
}

export async function picadaPendiente(env, userId) {
  const row = await env.DB.prepare(
    "SELECT id, created_at FROM bites WHERE user_id = ? AND catch_id IS NULL AND lost_at IS NULL AND created_at > ? " +
    "ORDER BY created_at DESC LIMIT 1"
  ).bind(userId, Date.now() - VENTANA_MS).first();
  return row ? { id: row.id, created_at: row.created_at, expires_at: row.created_at + VENTANA_MS } : null;
}

export async function nuevaPicada(env, userId, cuando = Date.now()) {
  const trip = await salidaActiva(env, userId);
  const id = uuid();
  await env.DB.batch([
    // la picada anterior que seguía pendiente se da por perdida
    env.DB.prepare("UPDATE bites SET lost_at = ? WHERE user_id = ? AND catch_id IS NULL AND lost_at IS NULL").bind(cuando, userId),
    env.DB.prepare("INSERT INTO bites (id, user_id, trip_id, created_at) VALUES (?, ?, ?, ?)").bind(id, userId, trip ? trip.id : null, cuando),
  ]);
  return { id, created_at: cuando, expires_at: cuando + VENTANA_MS };
}

export async function marcarPerdida(env, userId) {
  const p = await picadaPendiente(env, userId);
  if (!p) return false;
  await env.DB.prepare("UPDATE bites SET lost_at = ? WHERE id = ?").bind(Date.now(), p.id).run();
  return true;
}

// Deshace la última picada si se acaba de marcar y no tiene captura.
export async function deshacerPicada(env, userId) {
  const row = await env.DB.prepare(
    "SELECT id, created_at, catch_id FROM bites WHERE user_id = ? ORDER BY created_at DESC LIMIT 1"
  ).bind(userId).first();
  if (!row || row.catch_id || Date.now() - row.created_at > DESHACER_MS) return false;
  await env.DB.prepare("DELETE FROM bites WHERE id = ?").bind(row.id).run();
  return true;
}

// Sentencias para enlazar una captura recién creada con su picada (se ejecutan en el mismo batch).
export async function enlazarCaptura(env, userId, catchId, tripId, cuando = Date.now()) {
  const p = await picadaPendiente(env, userId);
  if (p) return [env.DB.prepare("UPDATE bites SET catch_id = ? WHERE id = ?").bind(catchId, p.id)];
  return [env.DB.prepare("INSERT INTO bites (id, user_id, trip_id, created_at, catch_id) VALUES (?, ?, ?, ?, ?)")
    .bind(uuid(), userId, tripId || null, cuando, catchId)];
}

const CONTADORES = ["salidas", "picadas", "capturas", "perdidas", "peces", "asistencias"];

export async function hayAjustes(env) { return (await esquema(env)).ajustes; }

function sqlStats(esq) {
  const ajustes = esq.ajustes
    ? ", " + CONTADORES.filter((k) => k !== "asistencias" || esq.ajusteAsist).map((k) => `u.ajuste_${k} AS ajuste_${k}`).join(", ")
    : "";
  return `
  SELECT u.id, u.nick,
    (SELECT COUNT(*) FROM trips t WHERE t.user_id = u.id AND t.started_at >= ?1) AS salidas,
    (SELECT COUNT(*) FROM bites b WHERE b.user_id = u.id AND b.created_at >= ?1) AS picadas,
    (SELECT COUNT(*) FROM bites b WHERE b.user_id = u.id AND b.created_at >= ?1 AND b.catch_id IS NOT NULL) AS capturas,
    (SELECT COUNT(*) FROM bites b WHERE b.user_id = u.id AND b.created_at >= ?1 AND b.catch_id IS NULL
        AND (b.lost_at IS NOT NULL OR b.created_at <= ?2)) AS perdidas,
    (SELECT COALESCE(SUM(c.quantity), 0) FROM catches c WHERE c.user_id = u.id AND c.created_at >= ?1) AS peces,
    (SELECT COUNT(DISTINCT c.species) FROM catches c WHERE c.user_id = u.id AND c.created_at >= ?1) AS especies,
    ${esq.equipos ? "(SELECT COUNT(*) FROM catch_assists a JOIN catches c ON c.id = a.catch_id WHERE a.user_id = u.id AND a.estado = 'ok' AND c.created_at >= ?1)" : "0"} AS asistencias
    ${ajustes}
  FROM users u`;
}

// Aplica (o no) las correcciones del administrador y calcula la efectividad.
// Las correcciones no tienen fecha: solo cuentan en los totales de siempre, no en "mes" o "año".
function conEfectividad(r, aplicarAjustes) {
  const out = { id: r.id, nick: r.nick, especies: r.especies };
  for (const k of CONTADORES) out[k] = Math.max(0, (r[k] || 0) + (aplicarAjustes ? r["ajuste_" + k] || 0 : 0));
  const resueltas = out.capturas + out.perdidas;
  out.pendientes = Math.max(0, out.picadas - resueltas);
  out.efectividad = resueltas ? Math.round((out.capturas / resueltas) * 1000) / 10 : null;
  return out;
}

export async function clasificacion(env, desde = 0) {
  const esq = await esquema(env);
  const { results } = await env.DB.prepare(sqlStats(esq)).bind(desde, Date.now() - VENTANA_MS).all();
  return (results || []).map((r) => conEfectividad(r, esq.ajustes && desde === 0));
}

export async function estadisticasDe(env, userId) {
  const esq = await esquema(env);
  const row = await env.DB.prepare(sqlStats(esq) + " WHERE u.id = ?3").bind(0, Date.now() - VENTANA_MS, userId).first();
  return row ? conEfectividad(row, esq.ajustes) : null;
}

// Para el panel de administración: contadores reales, ajustes y totales de cada usuario
export async function estadisticasAdmin(env) {
  const esq = await esquema(env);
  const { results } = await env.DB.prepare(sqlStats(esq)).bind(0, Date.now() - VENTANA_MS).all();
  return (results || []).map((r) => {
    const real = conEfectividad(r, false), total = conEfectividad(r, esq.ajustes);
    const ajustes = Object.fromEntries(CONTADORES.map((k) => [k, r["ajuste_" + k] || 0]));
    return { id: r.id, real, ajustes, total };
  });
}
export { CONTADORES };

// Estado completo del panel de un usuario (lo devuelven /api/me y todas las acciones del panel).
export async function estadoDe(env, user) {
  const salida = await salidaActiva(env, user.id);
  const pendiente = await picadaPendiente(env, user.id);
  const stats = await estadisticasDe(env, user.id);
  const ultima = await env.DB.prepare(
    "SELECT created_at, catch_id FROM bites WHERE user_id = ? ORDER BY created_at DESC LIMIT 1"
  ).bind(user.id).first();
  const puedeDeshacer = !!(ultima && !ultima.catch_id && Date.now() - ultima.created_at < DESHACER_MS);
  const estado = { user, salida, pendiente, stats, puede_deshacer: puedeDeshacer, ahora: Date.now(), ventana_ms: VENTANA_MS };
  const { equipos } = await esquema(env);
  estado.equipos_activos = equipos;
  if (equipos) {
    if (salida) salida.equipo = await equipoDeGrupo(env, salida.group_id, user.id);
    estado.invitaciones = await invitacionesDe(env, user.id);
    estado.solicitudes = await solicitudesRecibidas(env, user.id);
    estado.puede_pedir = (await capturasParaPedir(env, user.id)).length;
  }
  return estado;
}
