// Comprobaciones comunes de los endpoints de equipos y asistencias.
import { fail } from "./http.js";
import { usuarioDe } from "./auth.js";
import { esquema } from "./esquema.js";

export async function preparar(request, env) {
  const user = await usuarioDe(request, env);
  if (!user) return { error: fail("sin_sesion", 401) };
  if (!(await esquema(env)).equipos) return { error: fail("equipos_no_activos", 503) };
  return { user };
}

export function errorConocido(err) {
  return err && err.code ? fail(err.code, 400) : fail("error", 500, { detail: String(err) });
}
