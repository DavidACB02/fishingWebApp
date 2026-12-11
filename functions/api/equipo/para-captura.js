// GET /api/equipo/para-captura?ini=..&fin=..[&catch_id=..]
// Para la ventana «Dar asistencias»: todos los usuarios registrados, marcando quiénes estaban
// en el equipo de la salida de esa captura (solo esos se pueden elegir).
//  · Captura ya guardada (catch_id): su salida.
//  · Captura nueva: la salida en curso o, si no hay, tu última salida empezada ese día (ini-fin).
import { json, fail } from "../../../src/http.js";
import { preparar } from "../../../src/sesion-equipo.js";
import { salidaActiva } from "../../../src/actividad.js";
import { grupoDeSalida, idsDelEquipo } from "../../../src/equipo.js";

export async function onRequestGet({ request, env }) {
  const { user, error } = await preparar(request, env);
  if (error) return error;
  const q = new URL(request.url).searchParams;
  let trip = null, elegidos = [];
  const catchId = q.get("catch_id");
  if (catchId) {
    const c = await env.DB.prepare("SELECT user_id, trip_id FROM catches WHERE id = ?").bind(catchId).first();
    if (!c) return fail("not_found", 404);
    if (c.user_id !== user.id && !user.admin) return fail("not_owner", 403);
    if (c.trip_id) trip = await env.DB.prepare("SELECT id, place, started_at FROM trips WHERE id = ?").bind(c.trip_id).first();
    const { results } = await env.DB.prepare("SELECT user_id FROM catch_assists WHERE catch_id = ? AND estado = 'ok'").bind(catchId).all();
    elegidos = (results || []).map((r) => r.user_id);
  } else {
    trip = await salidaActiva(env, user.id);
    const ini = Number(q.get("ini")), fin = Number(q.get("fin"));
    if (!trip && Number.isFinite(ini) && Number.isFinite(fin)) {
      trip = await env.DB.prepare(
        "SELECT id, place, started_at FROM trips WHERE user_id = ? AND started_at >= ? AND started_at < ? ORDER BY started_at DESC LIMIT 1"
      ).bind(user.id, ini, fin).first();
    }
  }
  const equipo = trip ? await idsDelEquipo(env, await grupoDeSalida(env, trip.id)) : new Set();
  const { results } = await env.DB.prepare("SELECT id, nick FROM users ORDER BY nick COLLATE NOCASE").all();
  const duenoId = catchId ? (await env.DB.prepare("SELECT user_id FROM catches WHERE id = ?").bind(catchId).first()).user_id : user.id;
  return json({
    salida: trip ? { id: trip.id, place: trip.place, started_at: trip.started_at } : null,
    usuarios: (results || []).filter((u) => u.id !== duenoId).map((u) => ({ id: u.id, nick: u.nick, en_equipo: equipo.has(u.id) })),
    elegidos,
  });
}
