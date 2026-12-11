// GET  /api/catches   -> lista de capturas (más recientes primero), con el apodo del autor
// POST /api/catches   -> crea una captura (1..N fotos en base64 -> R2)
//
// Bindings esperados:  DB (D1)  ·  PHOTOS (R2)
//
// Autoría: cada captura lleva el token secreto del navegador que la subió (owner_token) y,
// si quien la sube tiene sesión iniciada, también su usuario (user_id). Solo esa persona
// puede editarla o borrarla. Las capturas con usuario cuentan para el ranking.

import { json, fail, readJson } from "../../src/http.js";
import { usuarioDe } from "../../src/auth.js";
import { salidaActiva, enlazarCaptura } from "../../src/actividad.js";
import { rowToCatch, camposCaptura, decodeDataUrl, MAX_PHOTOS, MAX_PHOTO_BYTES } from "../../src/capturas.js";
import { esquema } from "../../src/esquema.js";
import { asistentesValidos, sentenciasAsistencias, asistentesPorCaptura } from "../../src/equipo.js";

export async function onRequestGet({ env }) {
  try {
    const { results } = await env.DB.prepare(
      "SELECT c.*, u.nick AS author FROM catches c LEFT JOIN users u ON u.id = c.user_id " +
      "ORDER BY c.created_at DESC LIMIT 500"
    ).all();
    const asist = (await esquema(env)).equipos ? await asistentesPorCaptura(env) : {};
    return json({ catches: (results || []).map((r) => ({ ...rowToCatch(r), asistentes: (asist[r.id] || []).map((a) => a.nick), asistentes_ids: (asist[r.id] || []).map((a) => a.id) })) });
  } catch (err) {
    return fail("db_read_failed", 500, { detail: String(err) });
  }
}

export async function onRequestPost({ request, env }) {
  const body = await readJson(request);
  if (!body) return fail("invalid_json");
  const campos = camposCaptura(body);
  if (!campos) return fail("missing_fields");

  const user = await usuarioDe(request, env);

  // Normaliza fotos: acepta body.photos[] o body.photo (compatibilidad)
  let inputPhotos = [];
  if (Array.isArray(body.photos)) inputPhotos = body.photos.filter(Boolean);
  else if (body.photo) inputPhotos = [body.photo];
  inputPhotos = inputPhotos.slice(0, MAX_PHOTOS);

  const id = crypto.randomUUID();
  const createdAt = Date.now();
  const keys = [];
  const limpiar = async () => { for (const k of keys) { try { await env.PHOTOS.delete("photo/" + k); } catch {} } };

  for (let i = 0; i < inputPhotos.length; i++) {
    const decoded = decodeDataUrl(inputPhotos[i]);
    if (!decoded) continue;
    if (decoded.bytes.length > MAX_PHOTO_BYTES) { await limpiar(); return fail("photo_too_large", 413); }
    const key = id + "-" + i;
    try {
      await env.PHOTOS.put("photo/" + key, decoded.bytes, { httpMetadata: { contentType: decoded.contentType } });
      keys.push(key);
    } catch (err) {
      await limpiar();
      return fail("photo_store_failed", 500, { detail: String(err) });
    }
  }

  const ownerId = String(body.owner_id || "").slice(0, 64) || null;
  const ownerToken = String(body.owner_token || "").slice(0, 128) || null;

  let asistentes = [];
  try {
    // salida de la captura: la que indique el formulario (si es tuya) o la que tengas en curso
    let salida = user ? await salidaActiva(env, user.id) : null;
    if (user && body.trip_id && (!salida || salida.id !== body.trip_id)) {
      const t = await env.DB.prepare("SELECT id FROM trips WHERE id = ? AND user_id = ?").bind(String(body.trip_id), user.id).first();
      if (t) salida = t;
    }
    const sentencias = [
      env.DB.prepare(
        `INSERT INTO catches
           (id, species, quantity, date, location, weather, bait, photo_key, photo_keys,
            owner_id, owner_token, created_at, user_id, trip_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?)`
      ).bind(
        id, campos.species, campos.quantity, campos.date, campos.location, campos.weather, campos.bait,
        keys.length ? JSON.stringify(keys) : null,
        ownerId, ownerToken, createdAt, user ? user.id : null, salida ? salida.id : null
      ),
    ];
    // con sesión: la captura resuelve la picada pendiente (o crea la suya)
    if (user) sentencias.push(...(await enlazarCaptura(env, user.id, id, salida && salida.id, createdAt)));
    // asistentes elegidos por quien pesca (solo compañeros de su equipo en esta salida)
    if (user && salida && Array.isArray(body.asistentes) && (await esquema(env)).equipos) {
      asistentes = await asistentesValidos(env, user.id, salida.id, body.asistentes);
      sentencias.push(...sentenciasAsistencias(env, id, asistentes, createdAt));
    }
    await env.DB.batch(sentencias);
  } catch (err) {
    await limpiar();
    return fail("db_write_failed", 500, { detail: String(err) });
  }

  let nombres = [];
  if (asistentes.length) {
    const { results } = await env.DB.prepare(`SELECT id, nick FROM users WHERE id IN (${asistentes.map(() => "?").join(",")})`).bind(...asistentes).all();
    const porId = Object.fromEntries((results || []).map((r) => [r.id, r.nick]));
    nombres = asistentes.map((id) => porId[id]).filter(Boolean);
  }
  return json({
    catch: {
      ...rowToCatch({
        id, ...campos, photo_keys: keys.length ? JSON.stringify(keys) : null,
        owner_id: ownerId, user_id: user ? user.id : null, author: user ? user.nick : null, created_at: createdAt,
      }),
      asistentes: nombres,
      asistentes_ids: asistentes,
    },
  }, 201);
}
