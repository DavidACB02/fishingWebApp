// ¿Dónde está el pescador? Localización sobre la geometría real de la cuenca.
//
// 1. Barridos de distancia crecientes alrededor del punto (RADIOS_KM). En cada barrido se
//    buscan contornos de embalse y cauces de río. El primer barrido que encuentra algo manda:
//    así, estando en la orilla del Guadalquivir no aparece un embalse que está a 30 km.
// 2. Si el punto cae dentro de un embalse (o a menos de ORILLA_KM de su contorno), es ese embalse.
// 3. Si es un río, se proyecta el punto sobre el cauce y se obtiene su "km": la distancia hasta
//    la desembocadura siguiendo el río. Con ese km se sabe qué estaciones están río arriba o
//    río abajo y qué embalses (del propio río o de afluentes que entran antes) influyen en él.

import { GEO } from "./guadalquivir-geo.js";

export const RADIOS_KM = [0.2, 0.5, 1, 2, 3, 5, 8, 12, 20];
const ORILLA_KM = 0.15;

const KM_POR_GRADO = 111.2;

// distancia (km) del punto p=[lon,lat] al segmento a-b y fracción t de la proyección
function distSeg(p, a, b) {
  const k = Math.cos((p[1] * Math.PI) / 180);
  const ax = a[0] * k, ay = a[1], bx = b[0] * k, by = b[1], px = p[0] * k, py = p[1];
  const dx = bx - ax, dy = by - ay;
  const L = dx * dx + dy * dy;
  const t = L === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L));
  return { d: Math.hypot(px - (ax + t * dx), py - (ay + t * dy)) * KM_POR_GRADO, t };
}

export function kmEntre(a, b) {
  const k = Math.cos((((a[1] + b[1]) / 2) * Math.PI) / 180);
  return Math.hypot((a[0] - b[0]) * k, a[1] - b[1]) * KM_POR_GRADO;
}

// Proyección sobre el cauce de un río: { d: km al cauce, km: km hasta la desembocadura, lon, lat }
export function proyectarEnRio(rio, lon, lat) {
  const lineas = GEO.rios[rio];
  if (!lineas) return null;
  const p = [lon, lat];
  let best = null;
  for (const l of lineas) {
    for (let i = 0; i < l.length - 1; i++) {
      const a = l[i], b = l[i + 1];
      // descarte rápido: si los dos extremos están lejos en latitud no hace falta calcular
      if (best && Math.min(Math.abs(a[1] - lat), Math.abs(b[1] - lat)) * KM_POR_GRADO > best.d + 2) continue;
      const r = distSeg(p, a, b);
      if (!best || r.d < best.d) {
        best = { d: r.d, km: a[2] + (b[2] - a[2]) * r.t, lon: a[0] + (b[0] - a[0]) * r.t, lat: a[1] + (b[1] - a[1]) * r.t };
      }
    }
  }
  return best;
}

function dentro(p, anillo) {
  let c = false;
  for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
    const [xi, yi] = anillo[i], [xj, yj] = anillo[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

// km desde el punto hasta el contorno del embalse (0 si está dentro)
export function distEmbalse(id, lon, lat) {
  const anillos = GEO.contornos[id];
  if (!anillos) return null;
  const p = [lon, lat];
  if (anillos.some((a) => dentro(p, a))) return 0;
  let best = Infinity;
  for (const a of anillos) {
    for (let i = 0; i < a.length; i++) {
      const r = distSeg(p, a[i], a[(i + 1) % a.length]);
      if (r.d < best) best = r.d;
    }
  }
  return best;
}

// Barridos: devuelve { tipo, id, distancia_km, radio_km, km?, alternativas } o null si no hay nada a 20 km
export function localizar(lat, lon) {
  const cands = [];
  for (const id of Object.keys(GEO.contornos)) {
    const d = distEmbalse(id, lon, lat);
    if (d != null && d <= RADIOS_KM[RADIOS_KM.length - 1]) cands.push({ tipo: "embalse", id, distancia_km: d });
  }
  for (const id of Object.keys(GEO.rios)) {
    const pr = proyectarEnRio(id, lon, lat);
    if (pr && pr.d <= RADIOS_KM[RADIOS_KM.length - 1]) cands.push({ tipo: "rio", id, distancia_km: pr.d, km: pr.km });
  }
  if (!cands.length) return null;
  // en la orilla o dentro de un embalse: es el embalse aunque el cauce del río lo atraviese
  const orilla = cands.filter((c) => c.tipo === "embalse" && c.distancia_km <= ORILLA_KM).sort((a, b) => a.distancia_km - b.distancia_km);
  for (const radio of RADIOS_KM) {
    const enRadio = cands.filter((c) => c.distancia_km <= radio);
    if (!enRadio.length) continue;
    enRadio.sort((a, b) => a.distancia_km - b.distancia_km);
    const elegido = orilla[0] || enRadio[0];
    const alternativas = cands
      .filter((c) => c !== elegido && c.distancia_km <= Math.max(radio * 2, elegido.distancia_km + 2))
      .sort((a, b) => a.distancia_km - b.distancia_km)
      .slice(0, 4);
    return { ...elegido, radio_km: radio, alternativas };
  }
  return null;
}

export const estacion = (codigo) => GEO.estaciones[codigo] || null;
export const presa = (id) => GEO.presas[id] || null;
export const confluencia = (rio) => (rio in GEO.confluencias ? GEO.confluencias[rio] : null);
export const tieneCauce = (rio) => !!GEO.rios[rio];
