// POST /api/asistencias/responder { catch_id, user_id, aceptar } -> quien pescó acepta o rechaza la petición
import { json, fail, readJson } from "../../../src/http.js";
import { preparar, errorConocido } from "../../../src/sesion-equipo.js";
import { estadoDe } from "../../../src/actividad.js";
import { responderSolicitud } from "../../../src/equipo.js";

export async function onRequestPost({ request, env }) {
  const { user, error } = await preparar(request, env);
  if (error) return error;
  const body = await readJson(request);
  if (!body || !body.catch_id || !body.user_id) return fail("invalid_json");
  try { await responderSolicitud(env, user.id, String(body.catch_id), String(body.user_id), !!body.aceptar); }
  catch (err) { return errorConocido(err); }
  return json(await estadoDe(env, user));
}
