// POST /api/bites/lost -> la picada pendiente se escapó (+1 pérdidas)
import { json, fail } from "../../../src/http.js";
import { usuarioDe } from "../../../src/auth.js";
import { marcarPerdida, estadoDe } from "../../../src/actividad.js";

export async function onRequestPost({ request, env }) {
  const user = await usuarioDe(request, env);
  if (!user) return fail("sin_sesion", 401);
  await marcarPerdida(env, user.id);
  return json(await estadoDe(env, user));
}
