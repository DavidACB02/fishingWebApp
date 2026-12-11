// GET /api/photos/:id  -> devuelve la imagen almacenada en R2

export async function onRequestGet({ params, env }) {
  const id = params.id;
  if (!id) return new Response("Not found", { status: 404 });

  const obj = await env.PHOTOS.get("photo/" + id);
  if (!obj) return new Response("Not found", { status: 404 });

  const headers = new Headers();
  obj.writeHttpMetadata(headers);
  headers.set("Cache-Control", "public, max-age=31536000, immutable");
  headers.set("etag", obj.httpEtag);
  return new Response(obj.body, { headers });
}
