// POST /api/asistencias/pedir { catch_id } -> pides que te cuenten una asistencia (la acepta quien pescó)
import { json, fail, readJson } from "../../../src/http.js";
import { preparar, errorConocido } from "../../../src/sesion-equipo.js";
import { estadoDe } from "../../../src/actividad.js";
import { pedirAsistencia } from "../../../src/equipo.js";

export async function onRequestPost({ request, env }) {
  const { user, error } = await preparar(request, env);
  if (error) return error;
  const body = await readJson(request);
  if (!body || !body.catch_id) return fail("invalid_json");
  try { await pedirAsistencia(env, user.id, String(body.catch_id)); }
  catch (err) { return errorConocido(err); }
  return json(await estadoDe(env, user));
}
