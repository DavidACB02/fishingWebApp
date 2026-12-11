// GET /api/leaderboard?periodo=todo|anio|mes -> clasificación de usuarios
import { json, fail } from "../../src/http.js";
import { clasificacion } from "../../src/actividad.js";

// Inicio del mes / año en hora peninsular (aprox.: se usa UTC+1 fijo, suficiente para un ranking).
function desde(periodo) {
  const d = new Date(Date.now() + 3600 * 1000);
  if (periodo === "mes") return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) - 3600 * 1000;
  if (periodo === "anio") return Date.UTC(d.getUTCFullYear(), 0, 1) - 3600 * 1000;
  return 0;
}

export async function onRequestGet({ request, env }) {
  const periodo = new URL(request.url).searchParams.get("periodo") || "todo";
  try {
    const filas = await clasificacion(env, desde(periodo));
    return json({ periodo, usuarios: filas });
  } catch (err) {
    return fail("db_read_failed", 500, { detail: String(err) });
  }
}
