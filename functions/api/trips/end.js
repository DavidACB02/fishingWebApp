// POST /api/trips/end -> termina la salida en curso (las picadas pendientes pasan a pérdidas)
import { json, fail } from "../../../src/http.js";
import { usuarioDe } from "../../../src/auth.js";
import { salidaActiva, terminarSalida, estadoDe } from "../../../src/actividad.js";

export async function onRequestPost({ request, env }) {
  const user = await usuarioDe(request, env);
  if (!user) return fail("sin_sesion", 401);
  const activa = await salidaActiva(env, user.id);
  if (activa) await terminarSalida(env, user.id, activa.id);
  return json(await estadoDe(env, user));
}
