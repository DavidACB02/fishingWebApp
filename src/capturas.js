// Utilidades compartidas por los endpoints de capturas.

export function photoKeys(row) {
  let keys = [];
  if (row.photo_keys) { try { keys = JSON.parse(row.photo_keys) || []; } catch {} }
  if (!keys.length && row.photo_key) keys = [row.photo_key]; // compat filas antiguas
  return keys;
}

export function rowToCatch(row) {
  const urls = photoKeys(row).map((k) => "/api/photos/" + k);
  return {
    _id: row.id,
    species: row.species,
    quantity: row.quantity,
    date: row.date,
    location: row.location || "",
    weather: row.weather || "",
    bait: row.bait || "",
    photo: urls[0] || null,      // miniatura de la tarjeta
    photos: urls,                // álbum completo
    owner_id: row.owner_id || null,
    user_id: row.user_id || null,
    author: row.author || null,  // apodo del autor (null = anónimo)
    createdAt: row.created_at,
  };
}

// Valida y normaliza los campos editables. Devuelve null si falta algo obligatorio.
export function camposCaptura(body) {
  const species = String(body.species || "").slice(0, 60);
  const quantity = parseInt(body.quantity, 10);
  const date = String(body.date || "").slice(0, 10);
  if (!species || !quantity || quantity < 1 || quantity > 999 || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  return {
    species, quantity, date,
    location: String(body.location || "").trim().slice(0, 120),
    weather: String(body.weather || "").slice(0, 40),
    bait: String(body.bait || "").trim().slice(0, 120),
  };
}

export const MAX_PHOTOS = 8;
export const MAX_PHOTO_BYTES = 3_000_000;

export function decodeDataUrl(dataUrl) {
  const m = /^data:([^;]+);base64,(.*)$/s.exec(dataUrl || "");
  if (!m) return null;
  if (!/^image\/(jpeg|png|webp|gif)$/i.test(m[1])) return null; // solo imágenes
  let bin;
  try { bin = atob(m[2]); } catch { return null; }
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { bytes, contentType: m[1] };
}
