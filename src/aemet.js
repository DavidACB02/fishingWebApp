// Predicción de AEMET OpenData (https://opendata.aemet.es).
// Necesita una clave gratuita guardada como secreto AEMET_API_KEY en Cloudflare Pages.
//
// AEMET responde en dos pasos: la primera llamada devuelve { estado, datos: <url> } y los
// datos reales se descargan de esa URL (JSON en ISO-8859-15).

import { cached } from "./cache.js";

const BASE_DEFECTO = "https://opendata.aemet.es/opendata/api";
const TTL_MUNICIPIOS = 30 * 24 * 60 * 60 * 1000;
const TTL_PREDICCION = 60 * 60 * 1000;

export class AemetError extends Error {
  constructor(code, detail) { super(code); this.code = code; this.detail = detail; }
}

// JSON de AEMET: normalmente ISO-8859-15; si viniera en UTF-8 también se entiende.
export function decodificar(buffer) {
  const bytes = new Uint8Array(buffer);
  let s;
  try {
    s = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    const map = { 0xa4: "€", 0xa6: "Š", 0xa8: "š", 0xb4: "Ž", 0xb8: "ž", 0xbc: "Œ", 0xbd: "œ", 0xbe: "Ÿ" };
    s = "";
    for (let i = 0; i < bytes.length; i++) s += map[bytes[i]] || String.fromCharCode(bytes[i]);
  }
  return repararAcentos(s);
}

// AEMET a veces sirve UTF-8 marcado como ISO-8859-15 y los acentos llegan como "CÃ³rdoba".
// Si el texto tiene esa huella, se vuelve a interpretar como UTF-8.
export function repararAcentos(s) {
  // cada secuencia "byte inicial + bytes de continuación" se reinterpreta por separado,
  // para no estropear el resto del texto (p. ej. un "·" suelto)
  const dec = new TextDecoder("utf-8", { fatal: true });
  return s.replace(/[\u00c2-\u00f4][\u0080-\u00bf]{1,3}/g, (m) => {
    try { return dec.decode(Uint8Array.from(m, (ch) => ch.charCodeAt(0))); } catch { return m; }
  });
}

async function pedir(env, ruta, fetchImpl = fetch) {
  const key = env.AEMET_API_KEY;
  if (!key) throw new AemetError("aemet_sin_clave");
  const base = env.AEMET_BASE || BASE_DEFECTO;
  // la clave va en cabecera y en la URL: AEMET documenta ambas formas
  const r1 = await fetchImpl(base + ruta + "?api_key=" + encodeURIComponent(key), { headers: { api_key: key, Accept: "application/json" } });
  if (r1.status === 401 || r1.status === 403) throw new AemetError("aemet_clave_invalida");
  if (r1.status === 429) throw new AemetError("aemet_limite");
  if (!r1.ok) throw new AemetError("aemet_http_" + r1.status);
  let meta;
  try { meta = JSON.parse(decodificar(await r1.arrayBuffer())); } catch { throw new AemetError("aemet_respuesta_rara"); }
  if (meta.estado === 401) throw new AemetError("aemet_clave_invalida");
  if (meta.estado === 429) throw new AemetError("aemet_limite");
  if (meta.estado !== 200 || !meta.datos) throw new AemetError("aemet_estado_" + meta.estado, meta.descripcion);
  const r2 = await fetchImpl(meta.datos);
  if (!r2.ok) throw new AemetError("aemet_datos_http_" + r2.status);
  try { return JSON.parse(decodificar(await r2.arrayBuffer())); } catch { throw new AemetError("aemet_datos_raros"); }
}

/* ---------------- Municipios ---------------- */

// Lista compacta [[codigoINE, nombre, lat, lon], ...] guardada en caché un mes.
export async function municipios(env, fetchImpl) {
  const r = await cached(env, "aemet:municipios:v2", TTL_MUNICIPIOS, async () => {
    const lista = await pedir(env, "/maestro/municipios", fetchImpl);
    const out = [];
    for (const m of lista) {
      const cod = String(m.id || "").replace(/\D/g, "").slice(0, 5);
      const lat = parseFloat(m.latitud_dec), lon = parseFloat(m.longitud_dec);
      if (cod.length === 5 && Number.isFinite(lat) && Number.isFinite(lon)) {
        out.push([cod, m.nombre, Math.round(lat * 1e4) / 1e4, Math.round(lon * 1e4) / 1e4]);
      }
    }
    if (out.length < 100) throw new AemetError("aemet_municipios_vacio");
    return out;
  });
  return r.value;
}

const kmEntre = (lat1, lon1, lat2, lon2) => {
  const k = Math.cos((lat1 * Math.PI) / 180);
  const dy = lat2 - lat1, dx = (lon2 - lon1) * k;
  return Math.sqrt(dx * dx + dy * dy) * 111.2;
};

// "Puebla de Cazalla, La" y "La Puebla de Cazalla" deben coincidir
const claveNombre = (t) => {
  let x = String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  const m = /^(.*),\s*(el|la|los|las|l')$/.exec(x);
  if (m) x = m[2] + " " + m[1];
  return x.replace(/[^a-z0-9]+/g, " ").trim();
};

// Municipio para la predicción: el que se llama como pide el catálogo si está cerca (el
// embalse puede caer más cerca del casco urbano del pueblo vecino); si no, el más cercano.
export function elegirMunicipio(lista, lat, lon, nombre) {
  let mejor = null, dMejor = Infinity;
  const clave = nombre ? claveNombre(nombre) : null;
  let porNombre = null, dNombre = Infinity;
  for (const m of lista) {
    const d = kmEntre(lat, lon, m[2], m[3]);
    if (d < dMejor) { dMejor = d; mejor = m; }
    if (clave && d < dNombre && d < 40 && claveNombre(m[1]) === clave) { dNombre = d; porNombre = m; }
  }
  const m = porNombre || mejor;
  if (!m) return null;
  return { codigo: m[0], nombre: m[1], lat: m[2], lon: m[3], km: Math.round((porNombre ? dNombre : dMejor) * 10) / 10 };
}

/* ---------------- Normalización ---------------- */

const n = (v) => {
  if (v === "" || v == null) return null;
  const x = Number(v);
  return Number.isFinite(x) ? x : null;
};

// Entre los tramos del día ("00-24", "00-12"...), el dato que resume el día completo.
function delDia(arr, campo = "value") {
  if (!Array.isArray(arr) || !arr.length) return null;
  const lleno = (x) => x && x[campo] !== "" && x[campo] != null;
  return arr.find((x) => lleno(x) && (x.periodo == null || x.periodo === "00-24"))
      || arr.find((x) => lleno(x) && x.periodo === "12-24")
      || arr.find(lleno) || null;
}

// Código de estado de cielo de AEMET -> icono propio de la app.
export function iconoCielo(codigo) {
  const c = String(codigo || "");
  const noche = /n$/.test(c);
  const b = parseInt(c, 10);
  let k = "nubes";
  if (b === 11) k = "sol";
  else if (b === 12 || b === 13 || b === 17) k = "sol-nubes";
  else if (b >= 14 && b <= 16) k = "nubes";
  else if ((b >= 23 && b <= 26) || (b >= 43 && b <= 46)) k = "lluvia";
  else if ((b >= 33 && b <= 36) || (b >= 71 && b <= 74)) k = "nieve";
  else if ((b >= 51 && b <= 54) || (b >= 61 && b <= 64)) k = "tormenta";
  else if (b === 81 || b === 82 || b === 83) k = "niebla";
  if (noche && (k === "sol" || k === "sol-nubes")) k = k === "sol" ? "luna" : "luna-nubes";
  return k;
}

export function normalizarDiaria(crudo) {
  const p = Array.isArray(crudo) ? crudo[0] : crudo;
  if (!p || !p.prediccion || !Array.isArray(p.prediccion.dia)) throw new AemetError("aemet_formato_diaria");
  const dias = p.prediccion.dia.map((d) => {
    const cielo = delDia(d.estadoCielo);
    const viento = delDia(d.viento, "velocidad");
    const racha = delDia(d.rachaMax);
    const prob = delDia(d.probPrecipitacion);
    return {
      fecha: String(d.fecha || "").slice(0, 10),
      tmax: n(d.temperatura && d.temperatura.maxima),
      tmin: n(d.temperatura && d.temperatura.minima),
      cielo: cielo ? { codigo: cielo.value, texto: cielo.descripcion || "", icono: iconoCielo(cielo.value) } : null,
      prob_precip: prob ? n(prob.value) : null,
      viento: viento ? { dir: viento.direccion || "", vel: n(viento.velocidad) } : null,
      racha: racha ? n(racha.value) : null,
      uv: n(d.uvMax),
    };
  });
  return { municipio: p.nombre || "", provincia: p.provincia || "", elaborado: p.elaborado || null, dias };
}

export function normalizarHoraria(crudo) {
  const p = Array.isArray(crudo) ? crudo[0] : crudo;
  if (!p || !p.prediccion || !Array.isArray(p.prediccion.dia)) throw new AemetError("aemet_formato_horaria");
  const horas = [];
  const sol = [];
  for (const d of p.prediccion.dia) {
    const fecha = String(d.fecha || "").slice(0, 10);
    sol.push({ fecha, orto: d.orto || null, ocaso: d.ocaso || null });
    const porHora = {};
    const pon = (arr, fn) => { for (const x of arr || []) { if (x && /^\d{2}$/.test(x.periodo || "")) fn(porHora[x.periodo] || (porHora[x.periodo] = {}), x); } };
    pon(d.estadoCielo, (h, x) => { if (x.value !== "") h.cielo = { codigo: x.value, texto: x.descripcion || "", icono: iconoCielo(x.value) }; });
    pon(d.temperatura, (h, x) => { h.temp = n(x.value); });
    pon(d.precipitacion, (h, x) => { h.precip = x.value === "Ip" ? 0 : n(x.value); });
    pon(d.humedadRelativa, (h, x) => { h.hr = n(x.value); });
    pon(d.vientoAndRachaMax, (h, x) => {
      if (Array.isArray(x.velocidad)) h.viento = { dir: (x.direccion && x.direccion[0]) || "", vel: n(x.velocidad[0]) };
      else if (x.value != null) h.racha = n(x.value);
    });
    // probabilidad de precipitación por tramos de 6 h ("0208", "0814", "1420", "2002")
    const tramos = (d.probPrecipitacion || []).filter((x) => /^\d{4}$/.test(x.periodo || ""));
    for (const hh of Object.keys(porHora).sort()) {
      const H = +hh;
      const t = tramos.find((x) => {
        const a = +x.periodo.slice(0, 2), b = +x.periodo.slice(2);
        return a < b ? H >= a && H < b : H >= a || H < b;
      });
      if (porHora[hh].temp == null && !porHora[hh].cielo) continue;
      horas.push({ hora: `${fecha}T${hh}:00`, ...porHora[hh], prob_precip: t ? n(t.value) : null });
    }
  }
  return { horas, sol };
}

/* ---------------- Consulta completa ---------------- */

export async function prediccion(env, lat, lon, nombreMunicipio, fetchImpl) {
  const lista = await municipios(env, fetchImpl);
  const muni = elegirMunicipio(lista, lat, lon, nombreMunicipio);
  if (!muni) throw new AemetError("aemet_sin_municipio");
  const r = await cached(env, "aemet:pred:v2:" + muni.codigo, TTL_PREDICCION, async () => {
    const [d, h] = await Promise.all([
      pedir(env, "/prediccion/especifica/municipio/diaria/" + muni.codigo, fetchImpl),
      // la horaria es un extra: si falla, se devuelve la diaria igualmente
      pedir(env, "/prediccion/especifica/municipio/horaria/" + muni.codigo, fetchImpl).catch(() => null),
    ]);
    const diaria = normalizarDiaria(d);
    let horaria = { horas: [], sol: [] };
    if (h) { try { horaria = normalizarHoraria(h); } catch { /* sin horas */ } }
    return { ...diaria, ...horaria };
  });
  return {
    ...r.value,
    municipio: r.value.municipio || muni.nombre,
    codigo: muni.codigo, distancia_km: muni.km,
    desactualizado: r.stale, guardado: r.savedAt,
    fuente: { nombre: "AEMET", url: "https://www.aemet.es/es/eltiempo/prediccion/municipios" },
  };
}
