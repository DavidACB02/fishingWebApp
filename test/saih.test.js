import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as G from "../src/cuencas/guadalquivir.js";
import { EMBALSES } from "../src/cuencas/guadalquivir-catalogo.js";

const fx = (n) => readFileSync(new URL(`./fixtures/saih/${n}.aspx.html`, import.meta.url), "utf8");
export const foto = () => G.construirFoto({
  zonas: ["EmbalCO", "EmbalSE", "EmbalJA", "EmbalGR"].map(fx),
  des: fx("DesembalsesTabla"), afo: fx("AforosTabla"), cau: fx("CaudalesTabla"),
});

test("num entiende el formato español", () => {
  assert.equal(G.num("3.877,951"), 3877.951);
  assert.equal(G.num("6,89 m³/s"), 6.89);
  assert.equal(G.num(""), null);
  assert.equal(G.num(" "), null);
});

test("todos los embalses del catálogo tienen volumen y capacidad", () => {
  const f = foto();
  // Peñaflor (E53) es un azud de derivación: el SAIH solo publica su caudal de salida.
  const sin = EMBALSES.filter((e) => e.id !== "E53" && (f.embalses[e.id].volumen_hm3 == null || f.embalses[e.id].capacidad_hm3 == null)).map((e) => e.id);
  assert.deepEqual(sin, []);
});

test("Iznájar: valores de la captura del 07/10/2026", () => {
  const e = G.embalse(foto(), "E48");
  assert.equal(e.capacidad_hm3, 920.233);
  assert.equal(e.nmn_msnm, 421.06);
  assert.ok(e.volumen_hm3 > 600 && e.volumen_hm3 < 700);
  assert.ok(e.pct > 70 && e.pct < 76);
  assert.ok(e.salida_m3s > 6 && e.salida_m3s < 8);
  assert.equal(e.suelta.estado, "soltando");
  assert.equal(e.rio.id, "genil");
  assert.match(e.actualizado, /^2026-10-07T13:/);
});

test("río Genil: estaciones propias y embalses que influyen", () => {
  const r = G.rio(foto(), "genil");
  const cod = r.puntos.map((p) => p.codigo);
  for (const c of ["A15", "A17", "A20", "A23", "A32", "M39", "M40", "H10"]) assert.ok(cod.includes(c), c);
  const emb = Object.fromEntries(r.embalses.map((e) => [e.id, e]));
  assert.equal(emb.E48.relacion, "propio");
  assert.equal(emb.E41.relacion, "propio");
  assert.equal(emb.E44.relacion, "afluente");
  assert.deepEqual(emb.E44.via, ["Colomera", "Cubillas"]);
  assert.ok(!emb.E32, "Vadomojón (Guadajoz) no influye en el Genil");
  assert.ok(!emb.E01, "Tranco (Guadalquivir) no influye en el Genil");
});

test("río Guadalquivir recoge los embalses de toda la cuenca", () => {
  const r = G.rio(foto(), "guadalquivir");
  assert.equal(r.embalses.length, EMBALSES.length);
  assert.ok(r.puntos.some((p) => p.codigo === "A08" && p.lugar === "Mengíbar"));
  assert.ok(r.puntos.some((p) => p.codigo === "H05"));
});

test("nombres de estación abreviados", () => {
  assert.deepEqual(G.ubicarPunto("A26", "Río Gdiana Men. Freila (5019)"), { rio: "guadiana-menor", lugar: "Freila" });
  assert.deepEqual(G.ubicarPunto("A33", "Río Rv Huelva Guillena (5077)"), { rio: "rivera-huelva", lugar: "Guillena" });
  assert.deepEqual(G.ubicarPunto("A74", "Río Aguas B. Quéntar"), { rio: "aguas-blancas", lugar: "Quéntar" });
  assert.equal(G.ubicarPunto("A11", "Río Salado Porcuna (5142)").rio, null);
});

test("estado de la suelta", () => {
  assert.equal(G.estadoSuelta(0, 0).estado, "cerrado");
  assert.equal(G.estadoSuelta(0.4, 0.4).estado, "minima");
  assert.equal(G.estadoSuelta(27.4, 35.1).estado, "soltando");
  assert.equal(G.estadoSuelta(40, 10).tendencia, "subiendo");
  assert.equal(G.estadoSuelta(2, 10).tendencia, "bajando");
  assert.equal(G.estadoSuelta(null, null).estado, "sin_dato");
});

test("localización por barridos sobre la geometría real", () => {
  // Puente Romano de Córdoba: Guadalquivir, no La Breña
  let l = G.localizar(37.8770, -4.7779);
  assert.equal(l.tipo, "rio"); assert.equal(l.id, "guadalquivir"); assert.ok(l.distancia_km < 0.2);
  const r = G.rio(foto(), "guadalquivir", { lat: 37.8770, lon: -4.7779 });
  assert.equal(r.cercana, "M13");                          // la lectura de Córdoba, no la de Jaén
  const ids = r.embalses.map((e) => e.id);
  assert.ok(ids.includes("E29") && ids.includes("E01"));   // Guadalmellato y Tranco: río arriba
  assert.ok(!ids.includes("E36") && !ids.includes("E48")); // La Breña y el Genil entran río abajo
  assert.ok(r.aguas_abajo.some((e) => e.id === "E36"));
  // dentro del embalse de Iznájar
  l = G.localizar(37.2610, -4.3260);
  assert.equal(l.tipo, "embalse"); assert.equal(l.id, "E48");
  // Loja: Genil, estación A15
  assert.equal(G.rio(foto(), "genil", { lat: 37.17, lon: -4.146 }).cercana, "A15");
  // fuera de la cuenca
  assert.equal(G.localizar(40.4168, -3.7038), null);
});

test("embalse: embalses que le mandan agua", () => {
  const e = G.embalse(foto(), "E48");
  const ids = e.aguas_arriba.map((x) => x.id);
  assert.ok(ids.includes("E41") && ids.includes("E46"));   // Canales y Bermejales sí
  assert.ok(!ids.includes("E01"));                          // Tranco (Guadalquivir) no
});
