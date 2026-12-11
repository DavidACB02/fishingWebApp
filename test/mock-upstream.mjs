// Servidor de pega para desarrollo local: imita al SAIH (páginas reales guardadas) y a
// AEMET OpenData (datos SINTÉTICOS con la forma documentada, en ISO-8859-15 como el real).
//   node test/mock-upstream.mjs   -> http://127.0.0.1:8799
import { createServer } from "node:http";
import { readFileSync, existsSync } from "node:fs";

const PORT = 8799;
const dir = new URL("./fixtures/", import.meta.url);
const latin1 = (obj) => Buffer.from(JSON.stringify(obj), "latin1");

function municipios() {
  const reales = [
    ["id14037", "Iznájar", 37.2579, -4.3083], ["id14058", "Rute", 37.3269, -4.3686], ["id18122", "Loja", 37.1689, -4.1513],
    ["id14021", "Córdoba", 37.8847, -4.7792], ["id41091", "Sevilla", 37.3886, -5.9953], ["id23050", "Jaén", 37.7796, -3.7849],
    ["id18087", "Granada", 37.1773, -3.5986], ["id23095", "Villanueva del Arzobispo", 38.169, -3.008],
  ];
  const out = reales.map(([id, nombre, la, lo]) => ({ id, nombre, latitud_dec: String(la), longitud_dec: String(lo), altitud: "500", num_hab: "1000" }));
  for (let i = 0; i < 150; i++) {
    out.push({ id: "id" + String(40000 + i), nombre: "Relleno " + i, latitud_dec: String(40 + (i % 15) * 0.1), longitud_dec: String(-3 + Math.floor(i / 15) * 0.1) });
  }
  return out;
}

const hoy = () => new Date(Date.now() + 2 * 3600e3).toISOString().slice(0, 10);
const mas = (n) => new Date(Date.now() + 2 * 3600e3 + n * 86400e3).toISOString().slice(0, 10);

function diaria(cod) {
  const cielos = [["11", "Despejado"], ["12", "Poco nuboso"], ["14", "Nuboso"], ["25", "Muy nuboso con lluvia"], ["51", "Intervalos nubosos con tormenta"], ["16", "Cubierto"], ["13", "Intervalos nubosos"]];
  const dia = [];
  for (let i = 0; i < 7; i++) {
    const [v, d] = cielos[i % cielos.length];
    const conTramos = i < 2;
    dia.push({
      fecha: mas(i) + "T00:00:00",
      probPrecipitacion: conTramos ? [{ value: 5 + i * 15, periodo: "00-24" }, { value: 0, periodo: "00-12" }, { value: 10, periodo: "12-24" }] : [{ value: i * 15 }],
      cotaNieveProv: [{ value: "" }],
      estadoCielo: conTramos ? [{ value: "", periodo: "00-24", descripcion: "" }, { value: "12", periodo: "00-12", descripcion: "Poco nuboso" }, { value: v, periodo: "12-24", descripcion: d }] : [{ value: v, descripcion: d }],
      viento: conTramos ? [{ direccion: "SO", velocidad: 10 + i, periodo: "00-24" }] : [{ direccion: "NE", velocidad: 5 + i * 3 }],
      rachaMax: [{ value: i === 1 ? "45" : "", periodo: "00-24" }],
      temperatura: { maxima: 27 - i, minima: 14 - (i % 3), dato: [] },
      sensTermica: { maxima: 27 - i, minima: 14, dato: [] },
      humedadRelativa: { maxima: 85, minima: 30, dato: [] },
      uvMax: i < 5 ? 6 - (i % 3) : undefined,
    });
  }
  return [{ origen: { productor: "Agencia Estatal de Meteorología - AEMET. Gobierno de España" }, elaborado: hoy() + "T09:12:08", nombre: cod === "14037" ? "Iznájar" : "Municipio " + cod, provincia: "Córdoba", prediccion: { dia }, id: Number(cod), version: 1.0 }];
}

function horaria(cod) {
  const dia = [];
  for (let d = 0; d < 2; d++) {
    const ec = [], te = [], pr = [], hu = [], vi = [];
    for (let h = d === 0 ? new Date().getUTCHours() : 0; h < 24; h++) {
      const hh = String(h).padStart(2, "0");
      const noche = h < 8 || h > 19;
      ec.push({ value: (h % 7 === 0 ? "25" : "12") + (noche ? "n" : ""), periodo: hh, descripcion: h % 7 === 0 ? "Muy nuboso con lluvia" : "Poco nuboso" });
      te.push({ value: String(14 + Math.round(8 * Math.sin(((h - 6) / 24) * Math.PI * 2) + 4)), periodo: hh });
      pr.push({ value: h % 7 === 0 ? "0.4" : h % 5 === 0 ? "Ip" : "0", periodo: hh });
      hu.push({ value: String(40 + (h % 10) * 4), periodo: hh });
      vi.push({ direccion: ["SO"], velocidad: [String(6 + (h % 6))], periodo: hh });
      vi.push({ value: String(15 + (h % 6) * 2), periodo: hh });
    }
    dia.push({
      estadoCielo: ec, precipitacion: pr, temperatura: te, humedadRelativa: hu, vientoAndRachaMax: vi,
      probPrecipitacion: [{ value: "0", periodo: "0208" }, { value: "10", periodo: "0814" }, { value: "35", periodo: "1420" }, { value: "5", periodo: "2002" }],
      fecha: mas(d) + "T00:00:00", orto: "08:21", ocaso: "19:52",
    });
  }
  return [{ elaborado: hoy() + "T09:12:08", nombre: cod === "14037" ? "Iznájar" : "Municipio " + cod, provincia: "Córdoba", prediccion: { dia }, id: cod }];
}

let caida = false; // /__caida?on=1 simula que las fuentes dejan de responder

createServer((req, res) => {
  const u = new URL(req.url, "http://x");
  const send = (code, body, type = "application/json;charset=ISO-8859-15") => { res.writeHead(code, { "Content-Type": type }); res.end(body); };
  if (u.pathname === "/__caida") { caida = u.searchParams.get("on") === "1"; return send(200, JSON.stringify({ caida })); }
  if (caida) return send(503, "caido", "text/plain");

  let m;
  if ((m = /^\/saih\/(\w+)\.aspx$/.exec(u.pathname))) {
    const f = new URL(`saih/${m[1]}.aspx.html`, dir);
    return existsSync(f) ? send(200, readFileSync(f), "text/html; charset=utf-8") : send(404, "no", "text/plain");
  }
  if (u.pathname.startsWith("/aemet/")) {
    const key = req.headers["api_key"] || u.searchParams.get("api_key");
    if (key !== "clave-de-prueba-local") return send(401, latin1({ descripcion: "API key invalido", estado: 401 }));
    const ruta = u.pathname.slice("/aemet".length);
    const datos = (id) => latin1({ descripcion: "exito", estado: 200, datos: `http://127.0.0.1:${PORT}/aemet-datos/${id}`, metadatos: "x" });
    if (ruta === "/maestro/municipios") return send(200, datos("municipios"));
    if ((m = /^\/prediccion\/especifica\/municipio\/(diaria|horaria)\/(\d{5})$/.exec(ruta))) return send(200, datos(m[1] + "-" + m[2]));
    return send(404, latin1({ descripcion: "No hay datos que satisfagan esos criterios", estado: 404 }));
  }
  if ((m = /^\/aemet-datos\/(\w+)(?:-(\d{5}))?$/.exec(u.pathname))) {
    if (m[1] === "municipios") return send(200, latin1(municipios()));
    if (m[1] === "diaria") return send(200, latin1(diaria(m[2])));
    if (m[1] === "horaria") return send(200, latin1(horaria(m[2])));
  }
  send(404, "no", "text/plain");
}).listen(PORT, "127.0.0.1", () => console.log("mock de fuentes en http://127.0.0.1:" + PORT));
