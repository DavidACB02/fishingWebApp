// Equipos de salida y asistencias.
//
//  · El anfitrión empieza su salida y elige su equipo entre los usuarios registrados.
//  · Cada invitado ve la invitación en su panel. Si se une, empieza su propia salida (+1 salida)
//    en el mismo sitio y queda en el grupo (trips.group_id = salida del anfitrión).
//  · Equipo de un grupo = anfitrión + invitados que no han rechazado.
//  · Asistencias: quien pesca elige uno o varios ayudantes del equipo y cuentan al momento.
//    Un compañero del equipo puede pedirla después; quien pescó la acepta o la rechaza.

import { SALIDA_MAX_MS, empezarSalida } from "./actividad.js";

const DIAS_PARA_PEDIR = 30;
const MAX_ASISTENTES = 10;

// Equipo completo del grupo, sin incluir a "yo"
export async function equipoDeGrupo(env, grupo, yo) {
  const host = await env.DB.prepare(
    "SELECT t.user_id, u.nick, t.place, t.started_at, t.ended_at FROM trips t JOIN users u ON u.id = t.user_id WHERE t.id = ?"
  ).bind(grupo).first();
  const { results } = await env.DB.prepare(
    "SELECT m.user_id, u.nick, m.estado FROM trip_members m JOIN users u ON u.id = m.user_id WHERE m.group_id = ? AND m.estado != 'rechazado' ORDER BY u.nick"
  ).bind(grupo).all();
  const miembros = [];
  if (host && host.user_id !== yo) miembros.push({ id: host.user_id, nick: host.nick, estado: "anfitrion" });
  for (const m of results || []) if (m.user_id !== yo) miembros.push({ id: m.user_id, nick: m.nick, estado: m.estado });
  return {
    grupo,
    anfitrion: host ? { id: host.user_id, nick: host.nick } : null,
    soy_anfitrion: !!host && host.user_id === yo,
    miembros,
  };
}

export async function idsDelEquipo(env, grupo) {
  const ids = new Set();
  const host = await env.DB.prepare("SELECT user_id FROM trips WHERE id = ?").bind(grupo).first();
  if (host) ids.add(host.user_id);
  const { results } = await env.DB.prepare("SELECT user_id FROM trip_members WHERE group_id = ? AND estado != 'rechazado'").bind(grupo).all();
  for (const r of results || []) ids.add(r.user_id);
  return ids;
}

// Grupo al que pertenece una salida (la del anfitrión o la propia)
export async function grupoDeSalida(env, tripId) {
  if (!tripId) return null;
  const r = await env.DB.prepare("SELECT COALESCE(group_id, id) AS g FROM trips WHERE id = ?").bind(tripId).first();
  return r ? r.g : null;
}

// El anfitrión fija su equipo (lista completa de ids). Devuelve el equipo resultante.
export async function fijarEquipo(env, yo, salida, ids) {
  if (!salida || salida.group_id !== salida.id) throw Object.assign(new Error("solo_anfitrion"), { code: "solo_anfitrion" });
  const grupo = salida.id;
  const pedidos = [...new Set((ids || []).map(String))].filter((id) => id !== yo).slice(0, 30);
  const validos = new Set();
  if (pedidos.length) {
    const marcas = pedidos.map(() => "?").join(",");
    const { results } = await env.DB.prepare(`SELECT id FROM users WHERE id IN (${marcas})`).bind(...pedidos).all();
    for (const r of results || []) validos.add(r.id);
  }
  const { results: actuales } = await env.DB.prepare("SELECT user_id, estado, trip_id FROM trip_members WHERE group_id = ?").bind(grupo).all();
  const st = [];
  const ahora = Date.now();
  for (const m of actuales || []) {
    if (validos.has(m.user_id)) continue;
    // quitado del equipo: si ya se había unido, su salida sigue pero sale del grupo
    st.push(env.DB.prepare("DELETE FROM trip_members WHERE group_id = ? AND user_id = ?").bind(grupo, m.user_id));
    if (m.trip_id) st.push(env.DB.prepare("UPDATE trips SET group_id = id WHERE id = ?").bind(m.trip_id));
  }
  const ya = new Set((actuales || []).map((m) => m.user_id));
  for (const id of validos) {
    if (ya.has(id)) {
      // volver a invitar a quien rechazó
      st.push(env.DB.prepare("UPDATE trip_members SET estado = 'invitado' WHERE group_id = ? AND user_id = ? AND estado = 'rechazado'").bind(grupo, id));
    } else {
      st.push(env.DB.prepare("INSERT INTO trip_members (group_id, user_id, invited_by, estado, created_at) VALUES (?, ?, ?, 'invitado', ?)").bind(grupo, id, yo, ahora));
    }
  }
  if (st.length) await env.DB.batch(st);
  return equipoDeGrupo(env, grupo, yo);
}

// Invitaciones pendientes a salidas que siguen en curso
export async function invitacionesDe(env, yo) {
  const { results } = await env.DB.prepare(
    `SELECT m.group_id, u.nick AS anfitrion, t.place, t.started_at
       FROM trip_members m JOIN trips t ON t.id = m.group_id JOIN users u ON u.id = t.user_id
      WHERE m.user_id = ? AND m.estado = 'invitado' AND t.ended_at IS NULL AND t.started_at > ?
      ORDER BY t.started_at DESC`
  ).bind(yo, Date.now() - SALIDA_MAX_MS).all();
  return results || [];
}

export async function responderInvitacion(env, yo, grupo, unirme) {
  const inv = await env.DB.prepare(
    `SELECT t.place FROM trip_members m JOIN trips t ON t.id = m.group_id
      WHERE m.group_id = ? AND m.user_id = ? AND m.estado IN ('invitado', 'rechazado') AND t.ended_at IS NULL`
  ).bind(grupo, yo).first();
  if (!inv) throw Object.assign(new Error("invitacion_no_valida"), { code: "invitacion_no_valida" });
  if (!unirme) {
    await env.DB.prepare("UPDATE trip_members SET estado = 'rechazado' WHERE group_id = ? AND user_id = ?").bind(grupo, yo).run();
    return null;
  }
  const t = await empezarSalida(env, yo, inv.place, Date.now(), grupo);
  await env.DB.prepare("UPDATE trip_members SET estado = 'unido', trip_id = ? WHERE group_id = ? AND user_id = ?").bind(t.id, grupo, yo).run();
  return t;
}

/* ---------------- Asistencias ---------------- */

// Filtra los ayudantes que puede elegir quien pesca: los de su equipo en esa salida
export async function asistentesValidos(env, pescador, tripId, ids) {
  if (!Array.isArray(ids) || !ids.length || !tripId) return [];
  const grupo = await grupoDeSalida(env, tripId);
  if (!grupo) return [];
  const equipo = await idsDelEquipo(env, grupo);
  return [...new Set(ids.map(String))].filter((id) => id !== pescador && equipo.has(id)).slice(0, MAX_ASISTENTES);
}

export function sentenciasAsistencias(env, catchId, ids, cuando = Date.now()) {
  return ids.map((id) => env.DB.prepare(
    "INSERT INTO catch_assists (catch_id, user_id, estado, origen, created_at) VALUES (?, ?, 'ok', 'pescador', ?) " +
    "ON CONFLICT(catch_id, user_id) DO UPDATE SET estado = 'ok'"
  ).bind(catchId, id, cuando));
}

// Fija los asistentes de una captura ya guardada (lo hace quien la pescó al editarla).
// Los elegidos quedan como confirmados; se quitan los que dejen de estar marcados.
export async function fijarAsistentes(env, catchRow, ids) {
  const validos = await asistentesValidos(env, catchRow.user_id, catchRow.trip_id, ids);
  const { results } = await env.DB.prepare("SELECT user_id, estado FROM catch_assists WHERE catch_id = ?").bind(catchRow.id).all();
  const st = [];
  for (const a of results || []) {
    if (a.estado === "ok" && !validos.includes(a.user_id)) st.push(env.DB.prepare("DELETE FROM catch_assists WHERE catch_id = ? AND user_id = ?").bind(catchRow.id, a.user_id));
  }
  st.push(...sentenciasAsistencias(env, catchRow.id, validos));
  if (st.length) await env.DB.batch(st);
  return validos;
}

// Capturas de compañeros de equipo en las que "yo" puedo pedir asistencia
const SQL_PARA_PEDIR = `
  SELECT c.id, c.species, c.quantity, c.date, c.created_at, c.location, u.nick AS pescador
    FROM catches c JOIN trips t ON t.id = c.trip_id JOIN users u ON u.id = c.user_id
   WHERE c.user_id != ?1 AND c.created_at > ?2
     AND NOT EXISTS (SELECT 1 FROM catch_assists a WHERE a.catch_id = c.id AND a.user_id = ?1)
     AND (COALESCE(t.group_id, t.id) IN (SELECT id FROM trips WHERE user_id = ?1)
          OR COALESCE(t.group_id, t.id) IN (SELECT group_id FROM trip_members WHERE user_id = ?1 AND estado != 'rechazado'))`;

export async function capturasParaPedir(env, yo) {
  const { results } = await env.DB.prepare(SQL_PARA_PEDIR + " ORDER BY c.created_at DESC LIMIT 30")
    .bind(yo, Date.now() - DIAS_PARA_PEDIR * 86400000).all();
  return results || [];
}

export async function pedirAsistencia(env, yo, catchId) {
  const ok = await env.DB.prepare(SQL_PARA_PEDIR + " AND c.id = ?3").bind(yo, Date.now() - DIAS_PARA_PEDIR * 86400000, catchId).first();
  if (!ok) throw Object.assign(new Error("no_puedes_pedirla"), { code: "no_puedes_pedirla" });
  await env.DB.prepare("INSERT INTO catch_assists (catch_id, user_id, estado, origen, created_at) VALUES (?, ?, 'pendiente', 'solicitud', ?)")
    .bind(catchId, yo, Date.now()).run();
}

// Peticiones de asistencia en mis capturas, esperando respuesta
export async function solicitudesRecibidas(env, yo) {
  const { results } = await env.DB.prepare(
    `SELECT a.catch_id, a.user_id, u.nick, c.species, c.quantity, c.date, a.created_at
       FROM catch_assists a JOIN catches c ON c.id = a.catch_id JOIN users u ON u.id = a.user_id
      WHERE c.user_id = ? AND a.estado = 'pendiente' ORDER BY a.created_at DESC`
  ).bind(yo).all();
  return results || [];
}

export async function responderSolicitud(env, yo, catchId, ayudante, aceptar) {
  const r = await env.DB.prepare(
    "SELECT 1 FROM catch_assists a JOIN catches c ON c.id = a.catch_id WHERE a.catch_id = ? AND a.user_id = ? AND a.estado = 'pendiente' AND c.user_id = ?"
  ).bind(catchId, ayudante, yo).first();
  if (!r) throw Object.assign(new Error("solicitud_no_valida"), { code: "solicitud_no_valida" });
  await env.DB.prepare("UPDATE catch_assists SET estado = ? WHERE catch_id = ? AND user_id = ?")
    .bind(aceptar ? "ok" : "rechazada", catchId, ayudante).run();
}

// Nombres de los ayudantes confirmados de cada captura: { catchId: ["Brava", ...] }
export async function asistentesPorCaptura(env) {
  const { results } = await env.DB.prepare(
    "SELECT a.catch_id, u.id, u.nick FROM catch_assists a JOIN users u ON u.id = a.user_id WHERE a.estado = 'ok' ORDER BY a.created_at"
  ).all();
  const out = {};
  for (const r of results || []) (out[r.catch_id] = out[r.catch_id] || []).push({ id: r.id, nick: r.nick });
  return out;
}
