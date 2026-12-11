import { test } from "node:test";
import assert from "node:assert/strict";
import { elegirMunicipio, decodificar, iconoCielo, normalizarDiaria, repararAcentos } from "../src/aemet.js";

const LISTA = [["14037", "Iznájar", 37.2579, -4.3083], ["14058", "Rute", 37.3269, -4.3686], ["41077", "Puebla de Cazalla, La", 37.2236, -5.3122]];

test("municipio: por nombre si está cerca, si no el más cercano", () => {
  assert.equal(elegirMunicipio(LISTA, 37.2745, -4.3847).codigo, "14058");
  assert.equal(elegirMunicipio(LISTA, 37.2745, -4.3847, "Iznájar").codigo, "14037");
  assert.equal(elegirMunicipio(LISTA, 37.2745, -4.3847, "iznajar").codigo, "14037");
  assert.equal(elegirMunicipio(LISTA, 37.13, -5.29, "La Puebla de Cazalla").codigo, "41077");
  assert.equal(elegirMunicipio(LISTA, 37.2745, -4.3847, "No Existe").codigo, "14058");
});

test("decodifica ISO-8859-15 y UTF-8", () => {
  assert.equal(decodificar(Buffer.from("Iznájar ñ", "latin1")), "Iznájar ñ");
  assert.equal(decodificar(new TextEncoder().encode("Iznájar ñ €")), "Iznájar ñ €");
});

test("iconos de estado del cielo", () => {
  assert.equal(iconoCielo("11"), "sol");
  assert.equal(iconoCielo("11n"), "luna");
  assert.equal(iconoCielo("25"), "lluvia");
  assert.equal(iconoCielo("52n"), "tormenta");
  assert.equal(iconoCielo("16"), "nubes");
});

test("diaria: elige el tramo que resume el día", () => {
  const r = normalizarDiaria([{ nombre: "X", provincia: "Y", prediccion: { dia: [{
    fecha: "2026-10-07T00:00:00",
    probPrecipitacion: [{ value: 20, periodo: "00-24" }, { value: 0, periodo: "00-12" }],
    estadoCielo: [{ value: "", periodo: "00-24", descripcion: "" }, { value: "12", periodo: "00-12", descripcion: "Poco nuboso" }, { value: "25", periodo: "12-24", descripcion: "Muy nuboso con lluvia" }],
    viento: [{ direccion: "SO", velocidad: 15, periodo: "00-24" }], rachaMax: [{ value: "", periodo: "00-24" }],
    temperatura: { maxima: 27, minima: 14 }, uvMax: 6,
  }] } }]);
  assert.deepEqual(r.dias[0], { fecha: "2026-10-07", tmax: 27, tmin: 14, cielo: { codigo: "25", texto: "Muy nuboso con lluvia", icono: "lluvia" }, prob_precip: 20, viento: { dir: "SO", vel: 15 }, racha: null, uv: 6 });
});

test("repara acentos de UTF-8 servido como ISO-8859-15", () => {
  assert.equal(repararAcentos("CÃ³rdoba"), "Córdoba");
  assert.equal(repararAcentos("Córdoba"), "Córdoba");
  assert.equal(decodificar(Buffer.from("CÃ³rdoba · IznÃ¡jar", "utf8")), "Córdoba · Iznájar");
  assert.equal(decodificar(Buffer.from("Córdoba", "utf8")), "Córdoba");
});
