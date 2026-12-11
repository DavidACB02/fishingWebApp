// Respuestas JSON y utilidades comunes de la API.

export const json = (obj, status = 200, extra = {}) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...extra },
  });

export const fail = (error, status = 400, extra = {}) => json({ error, ...extra }, status);

export async function readJson(request) {
  try { return await request.json(); } catch { return null; }
}

export const now = () => Date.now();
