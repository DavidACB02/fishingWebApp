// GET /api/admin/usuarios -> todos los usuarios con sus contadores (reales, ajustes y totales)
import { json, fail } from "../../../src/http.js";
import { adminDe } from "../../../src/auth.js";
import { estadisticasAdmin } from "../../../src/actividad.js";

export async function onRequestGet({ request, env }) {
  const admin = await adminDe(request, env);
  if (!admin) return fail("solo_admin", 403);
  try {
    const { results } = await env.DB.prepare(`
      SELECT u.id, u.nick, u.created_at, u.is_admin, u.fails, u.locked_until,
        (SELECT COUNT(*) FROM sessions s WHERE s.user_id = u.id) AS sesiones,
        (SELECT MAX(t) FROM (
            SELECT MAX(created_at) AS t FROM bites WHERE user_id = u.id
            UNION ALL SELECT MAX(started_at) FROM trips WHERE user_id = u.id
            UNION ALL SELECT MAX(created_at) FROM catches WHERE user_id = u.id)) AS ultima_actividad
      FROM users u ORDER BY u.created_at`).all();
    const stats = Object.fromEntries((await estadisticasAdmin(env)).map((s) => [s.id, s]));
    const ahora = Date.now();
    return json({
      yo: admin.id,
      usuarios: (results || []).map((u) => ({
        id: u.id, nick: u.nick, creado: u.created_at, admin: u.is_admin === 1,
        sesiones: u.sesiones, ultima_actividad: u.ultima_actividad,
        bloqueado_hasta: u.locked_until > ahora ? u.locked_until : null, fallos: u.fails,
        ...(stats[u.id] || {}),
      })),
    });
  } catch (err) {
    return fail("db_read_failed", 500, { detail: String(err) });
  }
}
