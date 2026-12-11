// GET /api/hydro/cerca?lat=..&lon=.. -> embalse o río donde estás (barridos de cercanía)
// No necesita datos del SAIH: solo la geometría de la cuenca, así que responde al momento.
import { json, fail } from "../../../src/http.js";
import { CUENCAS } from "../../../src/hydro.js";

export async function onRequestGet({ request }) {
  const q = new URL(request.url).searchParams;
  const lat = parseFloat(q.get("lat")), lon = parseFloat(q.get("lon"));
  if (!(lat > 27 && lat < 44.5 && lon > -18.5 && lon < 4.6)) return fail("coordenadas_invalidas");
  for (const c of CUENCAS) {
    const r = c.localizar ? c.localizar(lat, lon) : null;
    if (r) return json(r);
  }
  return fail("fuera_de_cobertura", 404, { cuencas: CUENCAS.map((c) => c.NOMBRE) });
}
