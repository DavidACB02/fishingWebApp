// GET /api/equipo/usuarios -> usuarios registrados que puedes añadir a tu equipo
import { json } from "../../../src/http.js";
import { preparar } from "../../../src/sesion-equipo.js";

export async function onRequestGet({ request, env }) {
  const { user, error } = await preparar(request, env);
  if (error) return error;
  const { results } = await env.DB.prepare("SELECT id, nick FROM users WHERE id != ? ORDER BY nick COLLATE NOCASE").bind(user.id).all();
  return json({ usuarios: results || [] });
}
