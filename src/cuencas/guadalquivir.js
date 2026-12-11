// Proveedor de datos hidrológicos: cuenca del Guadalquivir.
// Fuente: SAIH de la Confederación Hidrográfica del Guadalquivir
// (https://www.chguadalquivir.es/saih/). No hay API: se leen las tablas HTML públicas.
// Los datos son de estaciones automáticas y el propio SAIH avisa de que NO están contrastados.

import { EMBALSES, RIOS, PUNTOS_EN_RIO } from "./guadalquivir-catalogo.js";
import { localizar as localizarEnCuenca, proyectarEnRio, estacion, presa, confluencia, kmEntre } from "./guadalquivir-lugar.js";

export const ID = "guadalquivir";
export const NOMBRE = "Guadalquivir";
export const FUENTE = { nombre: "SAIH Guadalquivir (CHG)", url: "https://www.chguadalquivir.es/saih/" };

const BASE_DEFECTO = "https://www.chguadalquivir.es/saih/";
const ZONAS = ["CO", "SE", "JA", "GR"];

/* ------------------------------------------------------------------ */
/* Utilidades de parseo                                                */
/* ------------------------------------------------------------------ */

const ENT = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", sup3: "³", sup2: "²", ordm: "º", deg: "°" };

export function decodeEntities(s) {
  return String(s)
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z0-9]+);/gi, (m, n) => (n in ENT ? ENT[n] : m));
}

export function textOf(html) {
  return decodeEntities(String(html).replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
}

// "3.877,951" -> 3877.951 · "6,89 m³/s" -> 6.89 · "" -> null
export function num(s) {
  if (s == null) return null;
  const m = /-?\d[\d.]*(?:,\d+)?/.exec(String(s));
  if (!m) return null;
  const v = parseFloat(m[0].replace(/\./g, "").replace(",", "."));
  return Number.isFinite(v) ? v : null;
}

// Devuelve las filas de la tabla con ese id: [{ cells:[texto...], raw:[html...] }]
export function tableRows(html, tableId) {
  const at = html.indexOf('id="' + tableId + '"');
  if (at < 0) return null;
  const start = html.lastIndexOf("<table", at);
  const end = html.indexOf("</table>", at);
  if (start < 0 || end < 0) return null;
  const block = html.slice(start, end);
  const rows = [];
  const reRow = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
  let r;
  while ((r = reRow.exec(block))) {
    const raw = [];
    const reCell = /<(td|th)\b([^>]*)>([\s\S]*?)<\/\1>/gi;
    let c;
    while ((c = reCell.exec(r[1]))) raw.push({ attrs: c[2], html: c[3] });
    rows.push({ cells: raw.map((x) => textOf(x.html)), raw });
  }
  return rows;
}

export function parseActualizado(html) {
  const m = /Actualizados?:\s*(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2})(?::(\d{2}))?/.exec(html);
  if (!m) return null;
  // Hora local peninsular tal cual la publica el SAIH (sin zona): se devuelve como texto ISO local.
  return `${m[3]}-${m[2]}-${m[1]}T${m[4]}:${m[5]}:${m[6] || "00"}`;
}

const sinAcentos = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/* ------------------------------------------------------------------ */
/* Embalses (páginas de zona: EmbalCO / EmbalSE / EmbalJA / EmbalGR)   */
/* ------------------------------------------------------------------ */

// Cada embalse sale en una tablita class="tabla" con filas etiqueta -> valor.
export function parseZonaEmbalses(html) {
  const out = {};
  const reTabla = /<table\b[^>]*class="tabla"[^>]*>([\s\S]*?)<\/table>/gi;
  let t;
  while ((t = reTabla.exec(html))) {
    const celdas = [];
    const reCell = /<(td|th|caption)\b[^>]*>([\s\S]*?)<\/\1>/gi;
    let c;
    while ((c = reCell.exec(t[1]))) celdas.push(textOf(c[2]));
    const cab = celdas.find((x) => /^E\d{2}\b/.test(x));
    if (!cab) continue;
    const id = cab.slice(0, 3);
    const rec = out[id] || (out[id] = { id });
    for (let i = 0; i < celdas.length; i++) {
      const etiqueta = celdas[i];
      const campo =
        etiqueta === "NMN" ? "nmn_msnm" :
        etiqueta === "Capacidad" ? "capacidad_hm3" :
        etiqueta === "Nivel" ? "nivel_msnm" :
        etiqueta === "Volumen" ? "volumen_hm3" :
        etiqueta === "%" ? "pct" :
        etiqueta === "Caudal" ? "caudal_m3s" : null;
      if (!campo) continue;
      // el valor es la siguiente celda no vacía (entre medias hay una celda con el icono de gráfica)
      for (let j = i + 1; j < Math.min(i + 3, celdas.length); j++) {
        const v = num(celdas[j]);
        if (v != null) { if (rec[campo] == null) rec[campo] = v; break; }
      }
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Desembalses (DesembalsesTabla.aspx)                                 */
/* ------------------------------------------------------------------ */

// El SAIH colorea la celda del caudal instantáneo según su propio nivel de aviso.
function avisoPorColor(attrs) {
  const m = /background-color:\s*#([0-9a-f]{6})/i.exec(attrs || "");
  if (!m) return null;
  const n = parseInt(m[1], 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  if (r > 230 && g > 230 && b > 230) return null;            // blanco: sin dato de color
  if (g > r && g > b) return "verde";
  if (r > 200 && g > 170 && b < 120) return "amarillo";
  if (r > 200 && g > 90 && b < 90) return "naranja";
  if (r > 170 && g < 100) return "rojo";
  return null;
}

export function parseDesembalses(html) {
  const rows = tableRows(html, "ContentPlaceHolder1_GridDesembalses");
  if (!rows) return null;
  const out = {};
  for (const row of rows) {
    const m = /^(E\d{2})\b/.exec(row.cells[0] || "");
    if (!m) continue;
    out[m[1]] = {
      instantaneo_m3s: num(row.cells[1]),
      medio_diario_m3s: num(row.cells[2]),
      aviso_saih: avisoPorColor(row.raw[1] && row.raw[1].attrs),
    };
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Ríos (AforosTabla.aspx + CaudalesTabla.aspx)                        */
/* ------------------------------------------------------------------ */

const GRIDS_AFORO = [
  "ContentPlaceHolder1_GridViewAforo",
  "ContentPlaceHolder1_GridViewMarco",
  "ContentPlaceHolder1_GridViewCentral",
  "ContentPlaceHolder1_GridViewOtro",
];

export function parseAforos(html) {
  const puntos = {};
  for (const gid of GRIDS_AFORO) {
    const rows = tableRows(html, gid);
    if (!rows || rows.length < 2) continue;
    const head = rows[0].cells.map((h) => sinAcentos(h));
    const col = (frag) => head.findIndex((h) => h.startsWith(frag));
    const iProv = col("provincia"), iCal = col("calado"), iCota = col("cota"), iQ = col("caudal");
    const iAm = col("umbral amarillo"), iNa = col("umbral naranja"), iRo = col("umbral rojo"), iUd = col("umbral unidad");
    for (const row of rows.slice(1)) {
      const m = /^([A-Z]\d{2})\s+(.*)$/.exec(row.cells[0] || "");
      if (!m) continue;
      const g = (i) => (i >= 0 ? num(row.cells[i]) : null);
      const p = {
        codigo: m[1],
        nombre_saih: m[2].trim(),
        provincia: iProv >= 0 ? row.cells[iProv] : "",
        calado_m: g(iCal),
        cota_msnm: g(iCota),
        caudal_m3s: g(iQ),
      };
      const ud = iUd >= 0 ? row.cells[iUd] : "";
      if (ud) p.umbrales = { amarillo: g(iAm), naranja: g(iNa), rojo: g(iRo), unidad: ud };
      puntos[p.codigo] = p; // algún código viene repetido en la tabla: nos quedamos con uno
    }
  }
  return puntos;
}

export function parseCaudales(html) {
  const rows = tableRows(html, "ContentPlaceHolder1_GVcaudal");
  if (!rows) return null;
  const out = {};
  for (const row of rows.slice(1)) {
    const m = /^([A-Z]\d{2})\b/.exec(row.cells[0] || "");
    if (!m) continue;
    out[m[1]] = { instantaneo_m3s: num(row.cells[2]), media_horaria_m3s: num(row.cells[3]), media_diaria_m3s: num(row.cells[4]) };
  }
  return out;
}

// "Río Gdquivir Mengíbar (5004)" -> { rio:"guadalquivir", lugar:"Mengíbar" }
const ALIAS_RIO = (() => {
  const lista = [];
  for (const r of RIOS) {
    for (const a of [r.nombre, ...(r.alias || [])]) lista.push({ clave: sinAcentos(a), rio: r.id });
  }
  return lista.sort((a, b) => b.clave.length - a.clave.length); // primero el alias más largo
})();

export function ubicarPunto(codigo, nombreSaih) {
  let resto = String(nombreSaih || "").replace(/\s*\(\d+\)\s*$/, "").trim();
  if (PUNTOS_EN_RIO[codigo]) {
    return { rio: PUNTOS_EN_RIO[codigo], lugar: resto.replace(/^CH\s+/, "Central ") };
  }
  const m = /^(R[ií]o|Ayo|Arroyo)\s+(.*)$/i.exec(resto);
  if (!m) return { rio: null, lugar: resto };
  const cuerpo = m[2];
  const plano = sinAcentos(cuerpo);
  for (const a of ALIAS_RIO) {
    if (plano === a.clave || plano.startsWith(a.clave + " ")) {
      // los alias no alteran la longitud (quitar acentos conserva el número de caracteres)
      return { rio: a.rio, lugar: cuerpo.slice(a.clave.length).trim() || null };
    }
  }
  return { rio: null, lugar: resto }; // río que no está en el catálogo
}

/* ------------------------------------------------------------------ */
/* Interpretación de la suelta                                         */
/* ------------------------------------------------------------------ */

// El SAIH publica el caudal que sale del embalse (m³/s), no la posición de cada compuerta.
// Con ese caudal se resume en tres estados; los umbrales están aquí a la vista.
export const UMBRAL_SIN_SUELTA = 0.05; // por debajo: prácticamente cerrado
export const UMBRAL_MINIMA = 1.0;      // por debajo: caudal mínimo / ecológico

export function estadoSuelta(inst, medioDiario) {
  if (inst == null) return { estado: "sin_dato", texto: "Sin dato de salida" };
  let estado, texto;
  if (inst < UMBRAL_SIN_SUELTA) { estado = "cerrado"; texto = "Sin suelta"; }
  else if (inst < UMBRAL_MINIMA) { estado = "minima"; texto = "Suelta mínima"; }
  else { estado = "soltando"; texto = "Soltando agua"; }
  let tendencia = "estable";
  if (medioDiario != null && Math.max(inst, medioDiario) >= 0.3) {
    if (inst > medioDiario * 1.3 + 0.1) tendencia = "subiendo";
    else if (inst < medioDiario * 0.7 - 0.1) tendencia = "bajando";
  }
  return { estado, texto, tendencia };
}

/* ------------------------------------------------------------------ */
/* Catálogo y consultas                                                */
/* ------------------------------------------------------------------ */

const RIO_POR_ID = Object.fromEntries(RIOS.map((r) => [r.id, r]));
const EMB_POR_ID = Object.fromEntries(EMBALSES.map((e) => [e.id, e]));

export function catalogo() {
  return {
    cuenca: { id: ID, nombre: NOMBRE },
    embalses: EMBALSES.map((e) => ({
      tipo: "embalse", id: e.id, cuenca: ID, nombre: e.nombre,
      detalle: `Río ${RIO_POR_ID[e.rio] ? RIO_POR_ID[e.rio].nombre : e.rio} · ${e.provincia}`,
      lat: e.lat, lon: e.lon,
    })),
    rios: RIOS.map((r) => ({
      tipo: "rio", id: r.id, cuenca: ID, nombre: r.nombre,
      detalle: r.padre ? `Afluente del ${RIO_POR_ID[r.padre].nombre}` : "Río principal de la cuenca",
    })),
  };
}

// ¿"rio" acaba desembocando en "destino"? Devuelve la cadena de ríos intermedios o null.
function caminoHasta(rio, destino) {
  const camino = [];
  let actual = RIO_POR_ID[rio];
  const vistos = new Set();
  while (actual && !vistos.has(actual.id)) {
    if (actual.id === destino) return camino;
    vistos.add(actual.id);
    camino.push(actual.id);
    actual = actual.padre ? RIO_POR_ID[actual.padre] : null;
  }
  return null;
}

export async function descargar(env, fetchImpl = fetch) {
  const base = (env && env.SAIH_GUADALQUIVIR_BASE) || BASE_DEFECTO;
  const get = async (pagina) => {
    const res = await fetchImpl(base + pagina + ".aspx", {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; FichingApp/1.0; consulta de datos publicos)", "Accept": "text/html" },
    });
    if (!res.ok) throw new Error(`SAIH ${pagina} HTTP ${res.status}`);
    return res.text();
  };
  const [zonas, des, afo, cau] = await Promise.all([
    Promise.all(ZONAS.map((z) => get("Embal" + z))),
    get("DesembalsesTabla"),
    get("AforosTabla"),
    get("CaudalesTabla"),
  ]);
  return construirFoto({ zonas, des, afo, cau });
}

// Junta todas las tablas en una "foto" compacta de la cuenca.
export function construirFoto({ zonas, des, afo, cau }) {
  const emb = {};
  for (const html of zonas) Object.assign(emb, mezclar(emb, parseZonaEmbalses(html)));
  const desemb = parseDesembalses(des) || {};
  const aforos = parseAforos(afo);
  const caudales = parseCaudales(cau) || {};
  const actualizado = parseActualizado(des) || parseActualizado(zonas[0] || "") || null;

  const embalses = {};
  for (const e of EMBALSES) {
    const d = emb[e.id] || {};
    const s = desemb[e.id] || {};
    const inst = s.instantaneo_m3s != null ? s.instantaneo_m3s : (d.caudal_m3s != null ? d.caudal_m3s : null);
    embalses[e.id] = {
      capacidad_hm3: d.capacidad_hm3 ?? null,
      volumen_hm3: d.volumen_hm3 ?? null,
      pct: d.pct ?? (d.capacidad_hm3 && d.volumen_hm3 != null ? Math.round((d.volumen_hm3 / d.capacidad_hm3) * 10000) / 100 : null),
      nivel_msnm: d.nivel_msnm ?? null,
      nmn_msnm: d.nmn_msnm ?? null,
      salida_m3s: inst,
      salida_media_diaria_m3s: s.medio_diario_m3s ?? null,
      aviso_saih: s.aviso_saih ?? null,
    };
  }

  const puntos = [];
  for (const p of Object.values(aforos)) {
    const u = ubicarPunto(p.codigo, p.nombre_saih);
    const c = caudales[p.codigo] || {};
    puntos.push({
      ...p, rio: u.rio, lugar: u.lugar,
      caudal_m3s: p.caudal_m3s ?? c.instantaneo_m3s ?? null,
      media_horaria_m3s: c.media_horaria_m3s ?? null,
      media_diaria_m3s: c.media_diaria_m3s ?? null,
    });
  }
  const nEmb = Object.values(embalses).filter((e) => e.volumen_hm3 != null).length;
  if (!nEmb && !puntos.length) throw new Error("SAIH: no se reconoció ninguna tabla (¿ha cambiado la web?)");
  return { cuenca: ID, actualizado, embalses, puntos };
}

function mezclar(a, b) {
  const out = {};
  for (const [id, rec] of Object.entries(b)) out[id] = { ...(a[id] || {}), ...rec };
  return out;
}

function fichaEmbalse(foto, id) {
  const e = EMB_POR_ID[id];
  if (!e) return null;
  const d = foto.embalses[id] || {};
  const rio = RIO_POR_ID[e.rio];
  return {
    tipo: "embalse", id, cuenca: ID, nombre: e.nombre,
    rio: rio ? { id: rio.id, nombre: rio.nombre } : null,
    municipio: e.municipio, provincia: e.provincia, lat: e.lat, lon: e.lon,
    ...d,
    suelta: estadoSuelta(d.salida_m3s, d.salida_media_diaria_m3s),
  };
}

const red = (v, n = 1) => (v == null ? null : Math.round(v * 10 ** n) / 10 ** n);

// Embalses que influyen en el río "id" en el punto situado a "kmFoco" de su desembocadura:
// los del propio río que están río arriba y los de afluentes que entran río arriba.
// Con kmFoco = null influyen todos. Devuelve { influyen, aguas_abajo }.
function influencias(foto, id, kmFoco, excluir = null) {
  const influyen = [], abajo = [];
  for (const e of EMBALSES) {
    if (e.id === excluir) continue;
    const camino = caminoHasta(e.rio, id);
    if (camino == null) continue;
    const f = fichaEmbalse(foto, e.id);
    f.relacion = camino.length === 0 ? "propio" : "afluente";
    if (camino.length) f.via = camino.map((x) => RIO_POR_ID[x].nombre);
    // km (hacia la desembocadura) del punto por el que su agua llega a este río
    const kmEntrada = camino.length === 0 ? (presa(e.id) || {}).km ?? null : confluencia(camino[camino.length - 1]);
    if (kmFoco != null && kmEntrada != null) {
      f.km_aguas_arriba = red(kmEntrada - kmFoco);
      if (kmEntrada < kmFoco - 0.3) { abajo.push({ id: f.id, nombre: f.nombre }); continue; }
    }
    influyen.push(f);
  }
  if (kmFoco != null) {
    influyen.sort((a, b) => (a.km_aguas_arriba ?? 1e9) - (b.km_aguas_arriba ?? 1e9));
  } else {
    influyen.sort((a, b) => (a.relacion === "propio" ? 0 : 1) - (b.relacion === "propio" ? 0 : 1) || (b.salida_m3s ?? -1) - (a.salida_m3s ?? -1));
  }
  return { influyen, aguas_abajo: abajo };
}

export function embalse(foto, id) {
  const f = fichaEmbalse(foto, id);
  if (!f) return null;
  const p = presa(id);
  const arriba = f.rio && p && p.km != null ? influencias(foto, f.rio.id, p.km, id).influyen : [];
  return {
    ...f,
    // embalses que le mandan agua (río arriba en su río o en sus afluentes)
    aguas_arriba: arriba.map((x) => ({ id: x.id, nombre: x.nombre, relacion: x.relacion, via: x.via, pct: x.pct, salida_m3s: x.salida_m3s, suelta: x.suelta, km_aguas_arriba: x.km_aguas_arriba })),
    actualizado: foto.actualizado, fuente: FUENTE,
  };
}

// Estaciones del río con sus lecturas, ordenadas desde el nacimiento hacia la desembocadura.
function estacionesDe(foto, id) {
  const out = [];
  for (const p of foto.puntos) {
    const g = estacion(p.codigo);
    const rio = g ? g.rio : p.rio;
    if (rio !== id) continue;
    out.push({ ...p, rio, lugar: (g && g.lugar) || p.lugar, lat: g ? g.lat : null, lon: g ? g.lon : null, km: g ? g.km : null });
  }
  return out.sort((a, b) => (b.km ?? -1) - (a.km ?? -1) || a.codigo.localeCompare(b.codigo));
}

const tieneLectura = (p) => p.caudal_m3s != null || p.calado_m != null || p.cota_msnm != null;

// foco: { lat, lon } (posición del pescador) o { punto: "M13" } (estación elegida)
export function rio(foto, id, foco = null) {
  const r = RIO_POR_ID[id];
  if (!r) return null;
  const puntos = estacionesDe(foto, id);

  let f = null;
  if (foco && foco.punto) {
    const g = estacion(foco.punto);
    if (g && g.rio === id && g.km != null) f = { origen: "estacion", punto: foco.punto, km: g.km, lat: g.lat, lon: g.lon };
  } else if (foco && foco.lat != null && foco.lon != null) {
    const pr = proyectarEnRio(id, foco.lon, foco.lat);
    if (pr) f = { origen: "ubicacion", km: pr.km, lat: foco.lat, lon: foco.lon, distancia_cauce_km: red(pr.d, 2) };
  }

  let cercana = null, cercanaCaudal = null;
  if (f) {
    for (const p of puntos) {
      if (p.km == null) continue;
      p.km_aguas_arriba = red(p.km - f.km); // > 0: río arriba de ti · < 0: río abajo
      if (!tieneLectura(p)) continue;
      const d = Math.abs(p.km - f.km);
      if (!cercana || d < Math.abs(cercana.km - f.km)) cercana = p;
      if (p.caudal_m3s != null && (!cercanaCaudal || d < Math.abs(cercanaCaudal.km - f.km))) cercanaCaudal = p;
    }
    if (f.origen === "ubicacion" && cercana) f.distancia_lectura_km = red(kmEntre([f.lon, f.lat], [cercana.lon, cercana.lat]));
    f.km = red(f.km);
  }
  const { influyen, aguas_abajo } = influencias(foto, id, f ? f.km : null);
  return {
    tipo: "rio", id, cuenca: ID, nombre: r.nombre,
    desemboca_en: r.padre ? { id: r.padre, nombre: RIO_POR_ID[r.padre].nombre } : null,
    foco: f,
    cercana: cercana ? cercana.codigo : null,
    cercana_caudal: cercanaCaudal ? cercanaCaudal.codigo : null,
    puntos, embalses: influyen, aguas_abajo,
    // la predicción del tiempo se pide para el punto concreto (tu posición o la estación elegida)
    lat: f ? f.lat : null, lon: f ? f.lon : null, municipio: null,
    actualizado: foto.actualizado, fuente: FUENTE,
  };
}

// Barridos de cercanía: qué embalse o río tienes al lado y su punto de lectura
export function localizar(lat, lon) {
  const r = localizarEnCuenca(lat, lon);
  if (!r) return null;
  const nombre = (c) => (c.tipo === "embalse" ? EMB_POR_ID[c.id].nombre : RIO_POR_ID[c.id].nombre);
  return {
    tipo: r.tipo, id: r.id, cuenca: ID, nombre: nombre(r),
    distancia_km: red(r.distancia_km, 2), radio_km: r.radio_km,
    alternativas: r.alternativas.map((c) => ({ tipo: c.tipo, id: c.id, cuenca: ID, nombre: nombre(c), distancia_km: red(c.distancia_km, 2) })),
  };
}
