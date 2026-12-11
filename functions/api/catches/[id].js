// PUT    /api/catches/:id  -> edita los datos de la captura y, si se manda `fotos`, su álbum:
//                             lista ordenada (la primera es la portada) con las URL de las fotos
//                             que se conservan ("/api/photos/<clave>") y fotos nuevas en base64.
// DELETE /api/catches/:id  -> borra la captura y sus fotos
//
// Solo el autor puede hacerlo. Se acepta cualquiera de las dos pruebas de autoría:
//   · sesión iniciada con el mismo usuario que la subió, o
//   · cabecera X-Owner-Token igual al token del navegador que la subió.
// Las capturas antiguas sin autor (anteriores a esta función) las puede tocar cualquiera.

import { json, fail, readJson } from "../../../src/http.js";
import { usuarioDe } from "../../../src/auth.js";
import { photoKeys, rowToCatch, camposCaptura, decodeDataUrl, MAX_PHOTOS, MAX_PHOTO_BYTES } from "../../../src/capturas.js";
import { registrar } from "../../../src/admin.js";
import { esquema } from "../../../src/esquema.js";
import { fijarAsistentes, asistentesPorCaptura } from "../../../src/equipo.js";

async function autorizar(request, env, id) {
  const row = await env.DB.prepare("SELECT * FROM catches WHERE id = ?").bind(id).first();
  if (!row) return { error: fail("not_found", 404) };
  const tieneAutor = !!(row.owner_token || row.user_id);
  if (tieneAutor) {
    const provided = request.headers.get("X-Owner-Token") || "";
    const porToken = !!row.owner_token && row.owner_token === provided;
    let porUsuario = false;
    let user = null;
    if (!porToken) {
      user = await usuarioDe(request, env);
      porUsuario = !!user && !!row.user_id && user.id === row.user_id;
    }
    // el administrador también puede corregir o borrar capturas de otros (queda registrado)
    if (!porToken && !porUsuario && user && user.admin) return { row, admin: user };
    if (!porToken && !porUsuario) return { error: fail("not_owner", 403) };
  }
  return { row };
}

// Sube las fotos nuevas y devuelve el álbum final; las que se quitan se borran después de guardar.
async function nuevoAlbum(env, row, fotos) {
  const antes = photoKeys(row);
  const keys = [], subidas = [];
  const deshacer = async () => { for (const k of subidas) { try { await env.PHOTOS.delete("photo/" + k); } catch {} } };
  for (const f of fotos.slice(0, MAX_PHOTOS)) {
    if (typeof f !== "string") continue;
    const m = /^\/api\/photos\/([\w-]+)$/.exec(f);
    if (m) { if (antes.includes(m[1]) && !keys.includes(m[1])) keys.push(m[1]); continue; }
    const decoded = decodeDataUrl(f);
    if (!decoded) continue;
    if (decoded.bytes.length > MAX_PHOTO_BYTES) { await deshacer(); return { error: fail("photo_too_large", 413) }; }
    const key = row.id + "-" + crypto.randomUUID().slice(0, 8);
    try {
      await env.PHOTOS.put("photo/" + key, decoded.bytes, { httpMetadata: { contentType: decoded.contentType } });
    } catch (err) {
      await deshacer();
      return { error: fail("photo_store_failed", 500, { detail: String(err) }) };
    }
    subidas.push(key); keys.push(key);
  }
  return { keys, quitadas: antes.filter((k) => !keys.includes(k)), deshacer };
}

export async function onRequestPut({ params, request, env }) {
  if (!params.id) return fail("missing_id");
  const body = await readJson(request);
  if (!body) return fail("invalid_json");
  const campos = camposCaptura(body);
  if (!campos) return fail("missing_fields");
  try {
    const { row, error, admin } = await autorizar(request, env, params.id);
    if (error) return error;
    if (admin) await registrar(env, admin, row.user_id ? { id: row.user_id, nick: null } : null, "editar_captura", { captura: params.id, especie: campos.species, cantidad: campos.quantity, ...(Array.isArray(body.fotos) ? { fotos: true } : {}) });
    let album = null;
    if (Array.isArray(body.fotos)) {
      album = await nuevoAlbum(env, row, body.fotos);
      if (album.error) return album.error;
    }
    try {
      if (album) {
        await env.DB.prepare(
          "UPDATE catches SET species = ?, quantity = ?, date = ?, location = ?, weather = ?, bait = ?, photo_key = NULL, photo_keys = ? WHERE id = ?"
        ).bind(campos.species, campos.quantity, campos.date, campos.location, campos.weather, campos.bait,
          album.keys.length ? JSON.stringify(album.keys) : null, params.id).run();
      } else {
        await env.DB.prepare(
          "UPDATE catches SET species = ?, quantity = ?, date = ?, location = ?, weather = ?, bait = ? WHERE id = ?"
        ).bind(campos.species, campos.quantity, campos.date, campos.location, campos.weather, campos.bait, params.id).run();
      }
    } catch (err) {
      if (album) await album.deshacer();
      throw err;
    }
    if (album) for (const k of album.quitadas) { try { await env.PHOTOS.delete("photo/" + k); } catch {} }
    const fila = album ? { ...row, photo_key: null, photo_keys: album.keys.length ? JSON.stringify(album.keys) : null } : row;
    const autor = row.user_id
      ? await env.DB.prepare("SELECT nick FROM users WHERE id = ?").bind(row.user_id).first()
      : null;
    // asistentes (solo si se mandan y la captura es de alguien con salida)
    let asistentes = [], asistentesIds = [];
    if ((await esquema(env)).equipos) {
      if (Array.isArray(body.asistentes) && row.user_id) await fijarAsistentes(env, row, body.asistentes);
      const lista = (await asistentesPorCaptura(env))[params.id] || [];
      asistentes = lista.map((a) => a.nick); asistentesIds = lista.map((a) => a.id);
    }
    return json({ catch: { ...rowToCatch({ ...fila, ...campos, author: autor ? autor.nick : null }), asistentes, asistentes_ids: asistentesIds } });
  } catch (err) {
    return fail("update_failed", 500, { detail: String(err) });
  }
}

export async function onRequestDelete({ params, request, env }) {
  if (!params.id) return fail("missing_id");
  try {
    const { row, error, admin } = await autorizar(request, env, params.id);
    if (error) return error;
    if (admin) await registrar(env, admin, row.user_id ? { id: row.user_id, nick: null } : null, "borrar_captura", { captura: params.id, especie: row.species, cantidad: row.quantity });
    await env.DB.batch([
      env.DB.prepare("DELETE FROM catches WHERE id = ?").bind(params.id),
      // la picada asociada desaparece con la captura, para que el ranking no cuente algo borrado
      env.DB.prepare("DELETE FROM bites WHERE catch_id = ?").bind(params.id),
      ...((await esquema(env)).equipos ? [env.DB.prepare("DELETE FROM catch_assists WHERE catch_id = ?").bind(params.id)] : []),
    ]);
    for (const k of photoKeys(row)) {
      try { await env.PHOTOS.delete("photo/" + k); } catch {}
    }
    return json({ ok: true });
  } catch (err) {
    return fail("delete_failed", 500, { detail: String(err) });
  }
}
