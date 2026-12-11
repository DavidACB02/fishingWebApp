// POST /api/equipo/responder { grupo, unirme } -> aceptar (empieza tu salida) o rechazar una invitación
import { json, fail, readJson } from "../../../src/http.js";
import { preparar, errorConocido } from "../../../src/sesion-equipo.js";
import { estadoDe } from "../../../src/actividad.js";
import { responderInvitacion } from "../../../src/equipo.js";

export async function onRequestPost({ request, env }) {
  const { user, error } = await preparar(request, env);
  if (error) return error;
  const body = await readJson(request);
  if (!body || !body.grupo) return fail("invalid_json");
  try { await responderInvitacion(env, user.id, String(body.grupo), !!body.unirme); }
  catch (err) { return errorConocido(err); }
  return json(await estadoDe(env, user));
}
