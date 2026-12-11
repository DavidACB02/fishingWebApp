// GET /api/me -> usuario, salida en curso, picada pendiente y sus estadísticas
import { json, fail } from "../../src/http.js";
import { usuarioDe } from "../../src/auth.js";
import { estadoDe } from "../../src/actividad.js";

export async function onRequestGet({ request, env }) {
  const user = await usuarioDe(request, env);
  if (!user) return fail("sin_sesion", 401);
  return json(await estadoDe(env, user));
}
