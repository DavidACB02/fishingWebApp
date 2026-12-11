// GET /api/hydro/sitio?cuenca=guadalquivir&tipo=embalse|rio&id=E48[&lat=..&lon=..|&punto=M13]
// Datos en tiempo real del embalse o río. En un río, lat/lon (tu posición) o punto (una
// estación) fijan el tramo: estación más cercana y embalses que influyen río arriba.
import { json, fail } from "../../../src/http.js";
import { cuenca, foto } from "../../../src/hydro.js";

export async function onRequestGet({ request, env }) {
  const q = new URL(request.url).searchParams;
  const c = cuenca(q.get("cuenca") || "guadalquivir");
  if (!c) return fail("cuenca_no_integrada", 404);
  const tipo = q.get("tipo"), id = q.get("id") || "";
  const lat = parseFloat(q.get("lat")), lon = parseFloat(q.get("lon"));
  const punto = (q.get("punto") || "").slice(0, 8);
  const foco = punto ? { punto } : Number.isFinite(lat) && Number.isFinite(lon) ? { lat, lon } : null;
  let f;
  try { f = await foto(env, c); }
  catch (err) { return fail("fuente_no_disponible", 502, { detail: String(err && err.message || err), fuente: c.FUENTE }); }
  const ficha = tipo === "rio" ? c.rio(f.value, id, foco) : tipo === "embalse" ? c.embalse(f.value, id) : null;
  if (!ficha) return fail("no_encontrado", 404);
  return json({ ...ficha, desactualizado: f.stale, guardado: f.savedAt });
}
