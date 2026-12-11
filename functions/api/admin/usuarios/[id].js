// PUT    /api/admin/usuarios/:id  { nick?, pin?, totales?, admin?, desbloquear?, cerrar_sesiones? }
// DELETE /api/admin/usuarios/:id?capturas=anonimas|borrar
//
// Solo para administradores. Todo cambio queda en admin_log (nunca se guarda el PIN).
import { json, fail, readJson } from "../../../../src/http.js";
import { adminDe, limpiarApodo, claveApodo, pinValido, hashPin, randomHex, tokenDe, sha256Hex } from "../../../../src/auth.js";
import { estadisticasAdmin, CONTADORES } from "../../../../src/actividad.js";
import { registrar } from "../../../../src/admin.js";
import { photoKeys } from "../../../../src/capturas.js";
import { esquema } from "../../../../src/esquema.js";

const MAX_TOTAL = 100000;

async function objetivo(env, id) {
  return env.DB.prepare("SELECT id, nick, is_admin FROM users WHERE id = ?").bind(id).first();
}

export async function onRequestPut({ params, request, env }) {
  const admin = await adminDe(request, env);
  if (!admin) return fail("solo_admin", 403);
  const u = await objetivo(env, params.id);
  if (!u) return fail("no_encontrado", 404);
  const body = await readJson(request);
  if (!body) return fail("invalid_json");

  const sets = [], args = [], cambios = {}, extra = [];

  if (body.nick !== undefined && body.nick !== u.nick) {
    const nick = limpiarApodo(body.nick);
    if (!nick) return fail("apodo_invalido");
    const otro = await env.DB.prepare("SELECT id FROM users WHERE nick_key = ? AND id != ?").bind(claveApodo(nick), u.id).first();
    if (otro) return fail("apodo_en_uso", 409);
    sets.push("nick = ?", "nick_key = ?"); args.push(nick, claveApodo(nick));
    cambios.apodo = { antes: u.nick, ahora: nick };
  }

  if (body.pin !== undefined && body.pin !== "") {
    if (!pinValido(String(body.pin))) return fail("pin_invalido");
    const salt = randomHex(16);
    sets.push("pin_hash = ?", "pin_salt = ?", "fails = 0", "locked_until = 0");
    args.push(await hashPin(String(body.pin), salt), salt);
    cambios.pin = "cambiado";
    // se cierran sus sesiones abiertas (menos la tuya si te lo cambias a ti mismo)
    const mia = tokenDe(request);
    extra.push(u.id === admin.id && mia
      ? env.DB.prepare("DELETE FROM sessions WHERE user_id = ? AND token_hash != ?").bind(u.id, await sha256Hex(mia))
      : env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(u.id));
  }

  if (body.desbloquear) { sets.push("fails = 0", "locked_until = 0"); cambios.desbloqueo = true; }

  if (body.admin !== undefined && !!body.admin !== (u.is_admin === 1)) {
    if (u.id === admin.id) return fail("no_quitarte_admin", 400);
    sets.push("is_admin = ?"); args.push(body.admin ? 1 : 0);
    cambios.admin = !!body.admin;
  }

  if (body.totales && typeof body.totales === "object") {
    const esq = await esquema(env);
    const s = (await estadisticasAdmin(env)).find((x) => x.id === u.id);
    const real = s ? s.real : Object.fromEntries(CONTADORES.map((k) => [k, 0]));
    for (const k of CONTADORES) {
      if (k === "asistencias" && !esq.ajusteAsist) continue;
      if (body.totales[k] === undefined || body.totales[k] === null || body.totales[k] === "") continue;
      const total = Number(body.totales[k]);
      if (!Number.isInteger(total) || total < 0 || total > MAX_TOTAL) return fail("total_invalido", 400, { campo: k });
      const ajuste = total - real[k];
      if (s && ajuste === s.ajustes[k]) continue;
      sets.push(`ajuste_${k} = ?`); args.push(ajuste);
      (cambios.totales = cambios.totales || {})[k] = { antes: s ? s.total[k] : null, ahora: total };
    }
  }

  if (body.cerrar_sesiones) {
    const mia = tokenDe(request);
    extra.push(u.id === admin.id && mia
      ? env.DB.prepare("DELETE FROM sessions WHERE user_id = ? AND token_hash != ?").bind(u.id, await sha256Hex(mia))
      : env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(u.id));
    cambios.sesiones = "cerradas";
  }

  if (!sets.length && !extra.length) return json({ ok: true, sin_cambios: true });
  try {
    const st = [...extra];
    if (sets.length) st.unshift(env.DB.prepare(`UPDATE users SET ${[...new Set(sets)].join(", ")} WHERE id = ?`).bind(...args, u.id));
    await env.DB.batch(st);
  } catch (err) {
    if (/UNIQUE/i.test(String(err))) return fail("apodo_en_uso", 409);
    return fail("db_write_failed", 500, { detail: String(err) });
  }
  await registrar(env, admin, { id: u.id, nick: cambios.apodo ? cambios.apodo.ahora : u.nick }, "editar_usuario", cambios);
  return json({ ok: true, cambios });
}

export async function onRequestDelete({ params, request, env }) {
  const admin = await adminDe(request, env);
  if (!admin) return fail("solo_admin", 403);
  const u = await objetivo(env, params.id);
  if (!u) return fail("no_encontrado", 404);
  if (u.id === admin.id) return fail("no_borrarte", 400);
  const modo = new URL(request.url).searchParams.get("capturas") === "borrar" ? "borrar" : "anonimas";
  try {
    let fotos = [];
    if (modo === "borrar") {
      const { results } = await env.DB.prepare("SELECT photo_key, photo_keys FROM catches WHERE user_id = ?").bind(u.id).all();
      fotos = (results || []).flatMap(photoKeys);
    }
    const eq = (await esquema(env)).equipos;
    await env.DB.batch([
      ...(eq ? [
        env.DB.prepare("DELETE FROM trip_members WHERE user_id = ?").bind(u.id),
        env.DB.prepare("DELETE FROM catch_assists WHERE user_id = ?").bind(u.id),
        ...(modo === "borrar" ? [env.DB.prepare("DELETE FROM catch_assists WHERE catch_id IN (SELECT id FROM catches WHERE user_id = ?)").bind(u.id)] : []),
      ] : []),
      env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(u.id),
      env.DB.prepare("DELETE FROM bites WHERE user_id = ?").bind(u.id),
      env.DB.prepare("DELETE FROM trips WHERE user_id = ?").bind(u.id),
      modo === "borrar"
        ? env.DB.prepare("DELETE FROM catches WHERE user_id = ?").bind(u.id)
        : env.DB.prepare("UPDATE catches SET user_id = NULL, trip_id = NULL WHERE user_id = ?").bind(u.id),
      env.DB.prepare("DELETE FROM users WHERE id = ?").bind(u.id),
    ]);
    for (const k of fotos) { try { await env.PHOTOS.delete("photo/" + k); } catch {} }
    await registrar(env, admin, { id: u.id, nick: u.nick }, "borrar_usuario", { capturas: modo });
    return json({ ok: true });
  } catch (err) {
    return fail("delete_failed", 500, { detail: String(err) });
  }
}
