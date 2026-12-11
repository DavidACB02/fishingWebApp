// POST /api/trips  { place?, at? } -> empieza una salida de pesca (+1 salidas)
import { json, fail, readJson } from "../../src/http.js";
import { usuarioDe } from "../../src/auth.js";
import { empezarSalida, horaEvento, estadoDe } from "../../src/actividad.js";

export async function onRequestPost({ request, env }) {
  const user = await usuarioDe(request, env);
  if (!user) return fail("sin_sesion", 401);
  const body = (await readJson(request)) || {};
  await empezarSalida(env, user.id, String(body.place || "").trim().slice(0, 120), horaEvento(body.at));
  return json(await estadoDe(env, user), 201);
}
