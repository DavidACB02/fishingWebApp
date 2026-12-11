// DELETE /api/bites/last -> deshace la última picada si se marcó por error (margen de 5 min)
import { json, fail } from "../../../src/http.js";
import { usuarioDe } from "../../../src/auth.js";
import { deshacerPicada, estadoDe } from "../../../src/actividad.js";

export async function onRequestDelete({ request, env }) {
  const user = await usuarioDe(request, env);
  if (!user) return fail("sin_sesion", 401);
  const hecho = await deshacerPicada(env, user.id);
  return json({ ...(await estadoDe(env, user)), deshecho: hecho });
}
