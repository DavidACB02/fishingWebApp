// Utilidades del panel de administración.

export async function registrar(env, admin, usuario, accion, detalle = null) {
  try {
    await env.DB.prepare(
      "INSERT INTO admin_log (id, admin_id, admin_nick, user_id, user_nick, accion, detalle, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
    ).bind(crypto.randomUUID(), admin.id, admin.nick, usuario ? usuario.id : null, usuario ? usuario.nick : null,
      accion, detalle ? JSON.stringify(detalle) : null, Date.now()).run();
  } catch { /* el registro nunca debe impedir la acción */ }
}

export const sentencia = (env, sql, ...args) => env.DB.prepare(sql).bind(...args);
