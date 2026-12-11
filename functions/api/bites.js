// POST /api/bites  { at? } -> +1 picada (queda pendiente de captura)
import { json, fail, readJson } from "../../src/http.js";
import { usuarioDe } from "../../src/auth.js";
import { nuevaPicada, horaEvento, estadoDe } from "../../src/actividad.js";

export async function onRequestPost({ request, env }) {
  const user = await usuarioDe(request, env);
  if (!user) return fail("sin_sesion", 401);
  const body = (await readJson(request)) || {};
  await nuevaPicada(env, user.id, horaEvento(body.at));
  return json(await estadoDe(env, user), 201);
}
