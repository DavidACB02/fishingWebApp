// GET /api/admin/registro -> últimos cambios hechos desde el panel de administración
import { json, fail } from "../../../src/http.js";
import { adminDe } from "../../../src/auth.js";

export async function onRequestGet({ request, env }) {
  const admin = await adminDe(request, env);
  if (!admin) return fail("solo_admin", 403);
  try {
    const { results } = await env.DB.prepare(
      "SELECT admin_nick, user_nick, accion, detalle, created_at FROM admin_log ORDER BY created_at DESC LIMIT 60"
    ).all();
    return json({ registro: (results || []).map((r) => ({ ...r, detalle: r.detalle ? JSON.parse(r.detalle) : null })) });
  } catch (err) {
    return fail("db_read_failed", 500, { detail: String(err) });
  }
}
