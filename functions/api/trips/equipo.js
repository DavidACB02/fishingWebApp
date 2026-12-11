// PUT /api/trips/equipo { miembros: [userId, ...] } -> el anfitrión fija el equipo de su salida
import { json, fail, readJson } from "../../../src/http.js";
import { preparar, errorConocido } from "../../../src/sesion-equipo.js";
import { salidaActiva, estadoDe } from "../../../src/actividad.js";
import { fijarEquipo } from "../../../src/equipo.js";

export async function onRequestPut({ request, env }) {
  const { user, error } = await preparar(request, env);
  if (error) return error;
  const body = await readJson(request);
  if (!body || !Array.isArray(body.miembros)) return fail("invalid_json");
  const salida = await salidaActiva(env, user.id);
  if (!salida) return fail("sin_salida", 400);
  try { await fijarEquipo(env, user.id, salida, body.miembros); }
  catch (err) { return errorConocido(err); }
  return json(await estadoDe(env, user));
}
