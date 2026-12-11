// Registro de cuencas. Para añadir una cuenca nueva: crear src/cuencas/<cuenca>.js con la
// misma interfaz que guadalquivir.js (ID, NOMBRE, FUENTE, catalogo, descargar, embalse, rio)
// y añadirla a la lista CUENCAS.

import * as guadalquivir from "./cuencas/guadalquivir.js";
import { cached } from "./cache.js";

export const CUENCAS = [guadalquivir];
const POR_ID = Object.fromEntries(CUENCAS.map((c) => [c.ID, c]));

const TTL_FOTO = 10 * 60 * 1000; // el SAIH refresca cada pocos minutos; 10 min es de sobra

export const cuenca = (id) => POR_ID[id] || null;

export function catalogoCompleto() {
  const items = [];
  for (const c of CUENCAS) {
    const cat = c.catalogo();
    items.push(...cat.embalses, ...cat.rios);
  }
  return { cuencas: CUENCAS.map((c) => ({ id: c.ID, nombre: c.NOMBRE, fuente: c.FUENTE })), items };
}

export async function foto(env, c) {
  return cached(env, "hydro:" + c.ID, TTL_FOTO, () => c.descargar(env));
}
