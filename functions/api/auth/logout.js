// POST /api/auth/logout -> cierra la sesión de este dispositivo
import { json } from "../../../src/http.js";
import { tokenDe, sha256Hex } from "../../../src/auth.js";

export async function onRequestPost({ request, env }) {
  const token = tokenDe(request);
  if (token) await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await sha256Hex(token)).run();
  return json({ ok: true });
}
