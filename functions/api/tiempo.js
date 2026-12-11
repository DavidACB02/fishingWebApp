// GET /api/tiempo?lat=..&lon=..&muni=Iznájar -> predicción de AEMET para ese municipio
// (o, si no se indica o no aparece cerca, para el más cercano a las coordenadas)
import { json, fail } from "../../src/http.js";
import { prediccion, AemetError } from "../../src/aemet.js";

export async function onRequestGet({ request, env }) {
  const q = new URL(request.url).searchParams;
  const lat = parseFloat(q.get("lat")), lon = parseFloat(q.get("lon"));
  // AEMET solo cubre España: se descartan coordenadas de fuera
  if (!(lat > 27 && lat < 44.5 && lon > -18.5 && lon < 4.6)) return fail("coordenadas_invalidas");
  try {
    return json(await prediccion(env, lat, lon, (q.get("muni") || "").slice(0, 80)));
  } catch (err) {
    const code = err instanceof AemetError ? err.code : "aemet_error";
    const status = code === "aemet_sin_clave" ? 503 : 502;
    return fail(code, status, { detail: err instanceof AemetError ? err.detail : String(err) });
  }
}
