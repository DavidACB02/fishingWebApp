// POST /api/auth/login  { nick, pin } -> { user, token }
import { json, fail, readJson } from "../../../src/http.js";
import { limpiarApodo, claveApodo, pinValido, hashPin, crearSesion, sameHex, MAX_FALLOS, BLOQUEO_MS } from "../../../src/auth.js";

export async function onRequestPost({ request, env }) {
  const body = await readJson(request);
  if (!body) return fail("invalid_json");
  const nick = limpiarApodo(body.nick);
  if (!nick || !pinValido(body.pin)) return fail("credenciales", 401);

  const u = await env.DB.prepare(
    "SELECT id, nick, pin_hash, pin_salt, fails, locked_until FROM users WHERE nick_key = ?"
  ).bind(claveApodo(nick)).first();
  if (!u) return fail("credenciales", 401);

  const t = Date.now();
  if (u.locked_until > t) return fail("bloqueado", 429, { segundos: Math.ceil((u.locked_until - t) / 1000) });

  if (!sameHex(await hashPin(body.pin, u.pin_salt), u.pin_hash)) {
    const fails = u.fails + 1;
    const bloquear = fails >= MAX_FALLOS;
    await env.DB.prepare("UPDATE users SET fails = ?, locked_until = ? WHERE id = ?")
      .bind(bloquear ? 0 : fails, bloquear ? t + BLOQUEO_MS : 0, u.id).run();
    return bloquear
      ? fail("bloqueado", 429, { segundos: Math.ceil(BLOQUEO_MS / 1000) })
      : fail("credenciales", 401, { intentos_restantes: MAX_FALLOS - fails });
  }
  if (u.fails) await env.DB.prepare("UPDATE users SET fails = 0, locked_until = 0 WHERE id = ?").bind(u.id).run();
  return json({ user: { id: u.id, nick: u.nick }, token: await crearSesion(env, u.id) });
}
