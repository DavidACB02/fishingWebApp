// POST /api/auth/register  { nick, pin, codigo? } -> { user, token }
import { json, fail, readJson } from "../../../src/http.js";
import { limpiarApodo, claveApodo, pinValido, hashPin, randomHex, crearSesion, sameHex } from "../../../src/auth.js";

export async function onRequestPost({ request, env }) {
  const body = await readJson(request);
  if (!body) return fail("invalid_json");
  const nick = limpiarApodo(body.nick);
  if (!nick) return fail("apodo_invalido");
  if (!pinValido(body.pin)) return fail("pin_invalido");
  // Código de grupo opcional (variable CODIGO_GRUPO): si está definido, solo se registra quien lo sepa.
  if (env.CODIGO_GRUPO && !sameHex(String(body.codigo || "").trim().toLowerCase(), String(env.CODIGO_GRUPO).trim().toLowerCase())) {
    return fail("codigo_incorrecto", 403);
  }
  const key = claveApodo(nick);
  const existe = await env.DB.prepare("SELECT id FROM users WHERE nick_key = ?").bind(key).first();
  if (existe) return fail("apodo_en_uso", 409);

  const id = crypto.randomUUID();
  const salt = randomHex(16);
  try {
    await env.DB.prepare(
      "INSERT INTO users (id, nick, nick_key, pin_hash, pin_salt, created_at) VALUES (?, ?, ?, ?, ?, ?)"
    ).bind(id, nick, key, await hashPin(body.pin, salt), salt, Date.now()).run();
  } catch (err) {
    if (/UNIQUE/i.test(String(err))) return fail("apodo_en_uso", 409);
    return fail("db_write_failed", 500, { detail: String(err) });
  }
  return json({ user: { id, nick }, token: await crearSesion(env, id) }, 201);
}

// GET /api/auth/register -> { codigo_requerido } para que el formulario sepa si pedirlo
export async function onRequestGet({ env }) {
  return json({ codigo_requerido: !!env.CODIGO_GRUPO });
}
