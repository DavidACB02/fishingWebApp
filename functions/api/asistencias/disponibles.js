// GET /api/asistencias/disponibles -> capturas de tus compañeros de equipo en las que puedes pedir asistencia
import { json } from "../../../src/http.js";
import { preparar } from "../../../src/sesion-equipo.js";
import { capturasParaPedir } from "../../../src/equipo.js";

export async function onRequestGet({ request, env }) {
  const { user, error } = await preparar(request, env);
  if (error) return error;
  return json({ capturas: await capturasParaPedir(env, user.id) });
}
