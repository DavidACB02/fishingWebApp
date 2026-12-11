// GET /api/hydro/catalogo -> embalses y ríos disponibles para el buscador
import { catalogoCompleto } from "../../../src/hydro.js";

export async function onRequestGet() {
  return new Response(JSON.stringify(catalogoCompleto()), {
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=3600" },
  });
}
