/* Inicio: zona de pesca (buscador + tu ubicación) y tres secciones, una a la vista:
   Aguas (embalse o río), Clima (AEMET) y Cielo (Luna y Sol). */

import { $, $$, esc, api, store, emit, nf } from "./nucleo.js";
import { ICONS, WX } from "./iconos.js";
import { luna, svgLuna } from "./luna.js";
import { sol } from "./sol.js";

const SITIO_DEFECTO = { tipo: "embalse", id: "E48", cuenca: "guadalquivir", nombre: "Iznájar", foco: null };
const SUBS = ["aguas", "clima", "cielo"];
const DIAS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];

let catalogo = [];
let sitio = store.json("fx_sitio") || SITIO_DEFECTO;
let sub = SUBS.includes(store.get("fx_sub")) ? store.get("fx_sub") : "aguas";
let ficha = null;            // datos del agua del sitio actual
let tiempo = null;           // predicción de AEMET del sitio actual
let tiempoClave = null;      // para qué coordenadas se pidió
let seleccion = -1;
let ultimaCarga = 0;
let localizando = false;

const plano = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const horaTxt = (iso) => (iso ? iso.slice(11, 16) + " · " + iso.slice(8, 10) + "/" + iso.slice(5, 7) : "—");
const hhmm = (d) => (d ? d.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" }) : "—");
const kmTxt = (km) => (km == null ? "" : km < 1 ? nf(km * 1000, 0) + " m" : nf(km, km < 10 ? 1 : 0) + " km");

export const sitioActual = () => sitio;
export const nombreSitio = (s = sitio) => (s.tipo === "rio" ? "Río " : "Embalse de ") + s.nombre;

function guardarSitio(nuevo) {
  sitio = nuevo;
  store.set("fx_sitio", JSON.stringify(sitio));
  if (!sitio.foco || sitio.foco.origen !== "gps") {
    const rec = [{ tipo: sitio.tipo, id: sitio.id, cuenca: sitio.cuenca, nombre: sitio.nombre },
      ...(store.json("fx_recientes") || []).filter((r) => !(r.tipo === sitio.tipo && r.id === sitio.id))].slice(0, 5);
    store.set("fx_recientes", JSON.stringify(rec));
  }
  emit("sitio", sitio);
}

// Coordenadas que representan el sitio: tu posición, la estación elegida o la presa
function coordenadas() {
  if (sitio.foco && sitio.foco.lat != null) return { lat: sitio.foco.lat, lon: sitio.foco.lon, muni: null };
  if (ficha && ficha.lat != null) return { lat: ficha.lat, lon: ficha.lon, muni: ficha.municipio || null };
  return null;
}

/* ================================================================ Buscador */

function buscar(q) {
  const k = plano(q).replace(/^(embalse|pantano|rio|presa)\s+(de\s+|del\s+)?/, "").trim();
  if (!k) return [];
  const puntua = (it) => {
    const n = plano(it.nombre);
    if (n === k) return 0;
    if (n.startsWith(k)) return 1;
    if (n.split(/\s+/).some((w) => w.startsWith(k))) return 2;
    if (n.includes(k)) return 3;
    if (plano(it.detalle).includes(k)) return 4;
    return -1;
  };
  return catalogo.map((it) => ({ it, p: puntua(it) })).filter((x) => x.p >= 0)
    .sort((a, b) => a.p - b.p || a.it.nombre.localeCompare(b.it.nombre, "es")).slice(0, 10).map((x) => x.it);
}

function pintarSugerencias(q) {
  const box = $("#sugg");
  seleccion = -1;
  if (!q.trim()) { box.hidden = true; return; }
  const res = buscar(q);
  box._res = res;
  box.innerHTML = res.length
    ? res.map((it, i) => `<button type="button" class="sugg-item" role="option" data-i="${i}">
        <span class="ico ${it.tipo}">${it.tipo === "rio" ? ICONS.rio : ICONS.embalse}</span>
        <span><span class="t">${it.tipo === "rio" ? "Río " : ""}${esc(it.nombre)}</span><br><span class="d">${it.tipo === "rio" ? esc(it.detalle) : "Embalse · " + esc(it.detalle)}</span></span>
      </button>`).join("")
    : `<div class="sugg-empty">No encuentro «${esc(q)}» en la cuenca del Guadalquivir, la única integrada por ahora.</div>`;
  $$(".sugg-item", box).forEach((b) => b.addEventListener("click", () => elegirBusqueda(res[+b.dataset.i])));
  box.hidden = false;
}

function elegirBusqueda(it) {
  $("#q").value = ""; $("#sugg").hidden = true; $("#q").blur();
  // si ya estabas localizado cerca de ese río, se mantiene tu tramo
  const foco = sitio.foco && sitio.foco.origen === "gps" && it.tipo === "rio" ? sitio.foco : null;
  guardarSitio({ tipo: it.tipo, id: it.id, cuenca: it.cuenca, nombre: it.nombre, foco });
  cargarSitio();
  irSub("aguas");
}

/* ================================================================ Mi ubicación */

function ubicarme({ silencioso = false } = {}) {
  if (localizando) return;
  if (!navigator.geolocation) { if (!silencioso) avisoZona("Este navegador no da la ubicación."); return; }
  localizando = true;
  pintarZona();
  navigator.geolocation.getCurrentPosition(async (pos) => {
    const { latitude: lat, longitude: lon, accuracy } = pos.coords;
    try {
      const r = await api(`/hydro/cerca?lat=${lat.toFixed(6)}&lon=${lon.toFixed(6)}`);
      store.set("fx_gps", JSON.stringify({ lat, lon, t: Date.now() }));
      guardarSitio({
        tipo: r.tipo, id: r.id, cuenca: r.cuenca, nombre: r.nombre,
        foco: { origen: "gps", lat, lon, precision_m: Math.round(accuracy), t: Date.now() },
        distancia_km: r.distancia_km, radio_km: r.radio_km, alternativas: r.alternativas,
      });
      localizando = false;
      cargarSitio();
    } catch (err) {
      localizando = false;
      avisoZona(err.code === "fuera_de_cobertura"
        ? "No hay ningún embalse ni río del Guadalquivir a menos de 20 km de ti. Búscalo por su nombre."
        : err.code === "sin_conexion" ? "Sin conexión: no se puede consultar tu zona." : "No se pudo localizar tu zona.");
    }
  }, (e) => {
    localizando = false;
    if (!silencioso) avisoZona(e.code === 1 ? "Has denegado la ubicación. Actívala para este sitio en los ajustes del navegador." : "No se pudo obtener tu posición. Prueba al aire libre.");
    else pintarZona();
  }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 });
}

function avisoZona(txt) { pintarZona(); $("#zona-info").insertAdjacentHTML("beforeend", `<div class="zona-aviso">${esc(txt)}</div>`); }

// Línea bajo el buscador: qué sitio se está viendo y por qué
function pintarZona() {
  const el = $("#zona-info");
  const btn = $("#btn-gps");
  btn.classList.toggle("on", !!(sitio.foco && sitio.foco.origen === "gps"));
  btn.classList.toggle("busy", localizando);
  if (localizando) { el.innerHTML = `<div class="zona-linea"><span class="spinner"></span>Buscando el agua más cercana a ti…</div>`; return; }
  const icono = sitio.tipo === "rio" ? ICONS.rio : ICONS.embalse;
  let det = "";
  if (sitio.foco && sitio.foco.origen === "gps") {
    det = sitio.distancia_km === 0 ? "estás dentro del embalse" : `a ${kmTxt(sitio.distancia_km)} de ti`;
    if (sitio.foco.precision_m > 150) det += ` · GPS ±${nf(sitio.foco.precision_m)} m`;
  } else if (sitio.foco && sitio.foco.punto) {
    det = "tramo de " + esc(sitio.foco.lugar || sitio.foco.punto);
  } else if (sitio.tipo === "rio") {
    det = "elige tu tramo o usa tu ubicación";
  }
  const alts = sitio.foco && sitio.foco.origen === "gps" && (sitio.alternativas || []).length
    ? `<div class="zona-alts">¿No es aquí? ${sitio.alternativas.map((a, i) => `<button type="button" class="pill-btn" data-alt="${i}">${a.tipo === "rio" ? "Río " : ""}${esc(a.nombre)} <span>${kmTxt(a.distancia_km)}</span></button>`).join("")}</div>` : "";
  el.innerHTML = `<div class="zona-linea">${icono}<strong>${esc(nombreSitio())}</strong>${det ? `<span class="det">${det}</span>` : ""}</div>${alts}`;
  $$("[data-alt]", el).forEach((b) => b.addEventListener("click", () => {
    const a = sitio.alternativas[+b.dataset.alt];
    guardarSitio({ ...sitio, tipo: a.tipo, id: a.id, nombre: a.nombre, distancia_km: a.distancia_km,
      alternativas: [{ tipo: sitio.tipo, id: sitio.id, cuenca: sitio.cuenca, nombre: sitio.nombre, distancia_km: sitio.distancia_km }, ...sitio.alternativas.filter((x) => x !== a)] });
    cargarSitio();
  }));
}

/* ================================================================ Aguas */

const flecha = (t) => (t === "subiendo" ? " ↑" : t === "bajando" ? " ↓" : "");
function chipSuelta(s) {
  if (!s || s.estado === "sin_dato") return `<span class="chip off">Sin dato</span>`;
  return `<span class="chip ${s.estado === "soltando" ? "go" : s.estado === "minima" ? "min" : "off"}">${esc(s.texto)}</span>`;
}
const aguasArribaTxt = (e) => e.km_aguas_arriba == null ? ""
  : e.relacion === "afluente" ? `entra ${kmTxt(Math.max(0, e.km_aguas_arriba))} río arriba por el ${esc((e.via || []).slice(-1)[0] || "")}`
  : `${kmTxt(Math.max(0, e.km_aguas_arriba))} río arriba`;

function bloqueSuelta(d) {
  const s = d.suelta || { estado: "sin_dato", texto: "Sin dato de salida" };
  const explic = {
    soltando: "Está soltando agua al río.",
    minima: "Solo sale el caudal mínimo.",
    cerrado: "No sale agua ahora mismo.",
    sin_dato: "El SAIH no publica su caudal de salida.",
  }[s.estado];
  return `<div class="suelta ${s.estado}">
    <div class="ico">${s.estado === "cerrado" || s.estado === "sin_dato" ? ICONS.cerrado : ICONS.suelta}</div>
    <div><div class="t">${esc(s.texto)}${flecha(s.tendencia)}</div><div class="d">${explic}${d.salida_media_diaria_m3s != null ? " Media de hoy: " + nf(d.salida_media_diaria_m3s, 2) + " m³/s." : ""}</div></div>
    ${d.salida_m3s != null ? `<div class="q">${nf(d.salida_m3s, 2)}<small>m³/s</small></div>` : ""}
  </div>`;
}

function filaEmbalse(e) {
  const sub = [aguasArribaTxt(e), e.pct != null ? nf(e.pct, 0) + " % lleno" : ""].filter(Boolean).join(" · ");
  return `<button type="button" class="row" data-emb="${esc(e.id)}" data-nombre="${esc(e.nombre)}">
    <span><span class="t">${esc(e.nombre)}</span><span class="d" style="display:block">${sub}</span></span>
    <span class="r">${chipSuelta(e.suelta)}<span class="q">${e.salida_m3s != null ? nf(e.salida_m3s, 2) + flecha(e.suelta && e.suelta.tendencia) + " <small>m³/s</small>" : "—"}</span></span>
  </button>`;
}

function nivelAviso(p) {
  const u = p.umbrales;
  if (!u) return "";
  const v = /m³/.test(u.unidad) ? p.caudal_m3s : /s\.n\.m/.test(u.unidad) ? p.cota_msnm : p.calado_m;
  if (v == null) return "";
  if (u.rojo != null && v >= u.rojo) return '<span class="chip bad">Aviso rojo</span>';
  if (u.naranja != null && v >= u.naranja) return '<span class="chip warn">Aviso naranja</span>';
  if (u.amarillo != null && v >= u.amarillo) return '<span class="chip warn">Aviso amarillo</span>';
  return "";
}

const relTxt = (km) => km == null ? "" : Math.abs(km) < 0.3 ? "aquí mismo" : km > 0 ? `${kmTxt(km)} río arriba` : `${kmTxt(-km)} río abajo`;

function tarjetaLectura(p, titulo, d) {
  const datos = [];
  if (p.caudal_m3s != null) datos.push(`<div class="dato"><div class="k">Caudal</div><div class="v">${nf(p.caudal_m3s, 2)} <small>m³/s</small></div></div>`);
  if (p.calado_m != null) datos.push(`<div class="dato"><div class="k">Nivel</div><div class="v">${nf(p.calado_m, 2)} <small>m</small></div></div>`);
  if (p.media_diaria_m3s != null) datos.push(`<div class="dato"><div class="k">Media de hoy</div><div class="v">${nf(p.media_diaria_m3s, 2)} <small>m³/s</small></div></div>`);
  if (p.cota_msnm != null && p.calado_m == null) datos.push(`<div class="dato"><div class="k">Cota</div><div class="v">${nf(p.cota_msnm, 2)} <small>m</small></div></div>`);
  return `<div class="lectura">
    <div class="eyebrow">${titulo}</div>
    <div class="lectura-t"><span>${esc(p.lugar || p.nombre_saih)}</span><span class="cod">${esc(p.codigo)}</span></div>
    <div class="lectura-d">${relTxt(p.km_aguas_arriba)}${nivelAviso(p) ? " " + nivelAviso(p) : ""}</div>
    ${datos.length ? `<div class="datos" style="margin-top:12px">${datos.join("")}</div>` : `<div class="lectura-d">Sin lecturas ahora mismo.</div>`}
  </div>`;
}

function pintarEmbalse(d) {
  const tieneVaso = d.pct != null;
  const margen = d.nmn_msnm != null && d.nivel_msnm != null ? d.nmn_msnm - d.nivel_msnm : null;
  const vaso = tieneVaso ? `<div class="vaso${d.pct >= 58 ? " alto" : ""}" style="--pct:${Math.max(0, Math.min(100, d.pct))}%">
      <div class="agua"></div><div class="marca" style="top:25%"></div><div class="marca" style="top:50%"></div><div class="marca" style="top:75%"></div>
      <div class="valor"><span>${nf(d.pct, 0)}<span style="font-size:.6em">%</span><small>lleno</small></span></div></div>` : "";
  const datos = tieneVaso ? `<div class="datos">
      <div class="dato"><div class="k">Embalsado</div><div class="v">${nf(d.volumen_hm3, 1)} <small>hm³</small></div></div>
      <div class="dato"><div class="k">Capacidad</div><div class="v">${nf(d.capacidad_hm3, 1)} <small>hm³</small></div></div>
      <div class="dato"><div class="k">Cota</div><div class="v">${nf(d.nivel_msnm, 2)} <small>m</small></div></div>
      <div class="dato"><div class="k">Bajo el máximo</div><div class="v">${margen != null ? nf(Math.max(0, margen), 2) + " <small>m</small>" : "—"}</div></div>
    </div>` : `<div class="notice info">${ICONS.info}<span>Es un azud: el SAIH no publica volumen, solo el caudal que deja pasar.</span></div>`;
  const arriba = (d.aguas_arriba || []);
  return `<div class="card">
    <div class="card-head"><div><div class="eyebrow">Embalse · ${esc(d.provincia)}</div><h2>${esc(d.nombre)}</h2>
      <div class="sub">${d.rio ? `Río <button type="button" class="link-btn" data-rio="${esc(d.rio.id)}" data-nombre="${esc(d.rio.nombre)}">${esc(d.rio.nombre)}</button> · ` : ""}${esc(d.municipio)}</div></div></div>
    ${avisoDesactualizado(d)}
    ${tieneVaso ? `<div class="embalse">${vaso}${datos}</div>` : datos}
    <div style="margin-top:16px">${bloqueSuelta(d)}</div>
  </div>
  ${arriba.length ? `<div class="card"><div class="eyebrow" style="margin-bottom:6px">Embalses que le mandan agua</div>
    <div class="list">${listaCorta(arriba, "arriba", 4)}</div></div>` : ""}
  ${pieFuente(d)}`;
}

function listaCorta(arr, clave, tope = 5) {
  if (arr.length <= tope) return arr.map(filaEmbalse).join("");
  return arr.slice(0, tope).map(filaEmbalse).join("")
    + `<div class="more" data-mas="${clave}"><button type="button" class="link-btn">Ver ${arr.length - tope} más</button></div><div hidden data-resto="${clave}">${arr.slice(tope).map(filaEmbalse).join("")}</div>`;
}

function filaEstacion(p, d) {
  const sel = d.cercana === p.codigo;
  const det = [p.provincia, p.calado_m != null ? "nivel " + nf(p.calado_m, 2) + " m" : ""].filter(Boolean).join(" · ");
  return `<button type="button" class="row estacion${sel ? " sel" : ""}" data-punto="${esc(p.codigo)}" data-lugar="${esc(p.lugar || "")}">
    <span><span class="t">${esc(p.lugar || p.nombre_saih)}</span><span class="d" style="display:block">${d.foco ? relTxt(p.km_aguas_arriba) + " · " : ""}${esc(det)}</span></span>
    <span class="r">${nivelAviso(p)}<span class="q">${p.caudal_m3s != null ? nf(p.caudal_m3s, 2) + " <small>m³/s</small>" : '<small>sin caudal</small>'}</span></span>
  </button>`;
}

function pintarRio(d) {
  const f = d.foco;
  const cercana = d.puntos.find((p) => p.codigo === d.cercana);
  const conCaudal = d.cercana_caudal && d.cercana_caudal !== d.cercana ? d.puntos.find((p) => p.codigo === d.cercana_caudal) : null;
  const soltando = d.embalses.filter((e) => e.suelta && e.suelta.estado === "soltando");
  const conDato = d.embalses.filter((e) => e.suelta && e.suelta.estado !== "sin_dato");

  // estaciones de nacimiento a desembocadura, con "tú" intercalado
  let lista = "";
  let puesto = !f;
  for (const p of d.puntos) {
    if (!puesto && p.km != null && p.km < f.km) { lista += `<div class="aqui">${ICONS.loc}<span>${f.origen === "gps" || f.origen === "ubicacion" ? "Tú estás aquí" : "Tramo elegido"}</span></div>`; puesto = true; }
    lista += filaEstacion(p, d);
  }
  if (!puesto) lista += `<div class="aqui">${ICONS.loc}<span>Tú estás aquí</span></div>`;

  const cabecera = `<div class="card">
    <div class="card-head"><div><div class="eyebrow">Río · cuenca del Guadalquivir</div><h2>${esc(d.nombre)}</h2>
      <div class="sub">${d.desemboca_en ? `Desemboca en el <button type="button" class="link-btn" data-rio="${esc(d.desemboca_en.id)}" data-nombre="${esc(d.desemboca_en.nombre)}">${esc(d.desemboca_en.nombre)}</button>` : "Río principal de la cuenca"}</div></div></div>
    ${avisoDesactualizado(d)}
    ${f && cercana ? tarjetaLectura(cercana, "Punto de lectura más cercano", d)
      : f ? `<div class="notice info">${ICONS.info}<span>No hay estaciones con lectura en este río cerca de ti.</span></div>`
      : `<div class="notice info">${ICONS.info}<span>Toca una estación de la lista (o el botón de ubicación) para ver tu tramo: su lectura y los embalses que le afectan.</span></div>`}
    ${conCaudal ? `<div class="lectura-extra">Caudal más cercano: <strong>${esc(conCaudal.lugar)}</strong>, ${relTxt(conCaudal.km_aguas_arriba)}: <span class="num">${nf(conCaudal.caudal_m3s, 2)} m³/s</span></div>` : ""}
  </div>`;

  const embalses = `<div class="card">
    <div class="eyebrow" style="margin-bottom:8px">${f ? "Embalses río arriba que influyen aquí" : "Embalses que influyen en el río"}</div>
    ${d.embalses.length ? `<div class="resumen-rio"><div class="big${soltando.length ? " on" : ""}"><div class="n">${soltando.length}<span style="font-size:.5em;color:var(--muted)"> de ${conDato.length}</span></div>
        <div class="l">${soltando.length === 1 ? "está soltando agua" : "están soltando agua"} (más de 1 m³/s)</div></div></div>
      <div class="list">${listaCorta(d.embalses, "emb", f ? 6 : 5)}</div>`
      : `<p class="view-lead" style="margin:0">${f ? "Ningún embalse del catálogo vierte río arriba de este punto." : "No hay embalses del catálogo en este río ni en sus afluentes."}</p>`}
    ${f && d.aguas_abajo.length ? `<div class="source" style="margin-top:12px">No influyen aquí porque su agua entra río abajo: ${d.aguas_abajo.slice(0, 6).map((e) => esc(e.nombre)).join(", ")}${d.aguas_abajo.length > 6 ? ` y ${d.aguas_abajo.length - 6} más` : ""}.</div>` : ""}
  </div>`;

  const estaciones = d.puntos.length ? `<div class="card">
    <div class="eyebrow" style="margin-bottom:2px">Estaciones del río · del nacimiento a la desembocadura</div>
    <div class="list">${lista}</div></div>` : "";
  return cabecera + embalses + estaciones + pieFuente(d);
}

function avisoDesactualizado(d) {
  return d.desactualizado ? `<div class="notice">${ICONS.warn}<span>El SAIH no responde: se muestran los últimos datos guardados (${horaTxt(d.actualizado)}).</span></div>` : "";
}
function pieFuente(d) {
  return `<p class="source pie">Datos de las ${horaTxt(d.actualizado)} · <a href="${esc(d.fuente.url)}" target="_blank" rel="noopener">${esc(d.fuente.nombre)}</a>, lecturas automáticas sin contrastar. «Soltando» = sale más de 1 m³/s del embalse (el SAIH da el caudal, no la posición de las compuertas).</p>`;
}

async function cargarSitio() {
  const box = $("#sub-aguas");
  const pedido = sitio;
  ultimaCarga = Date.now();
  ficha = null;
  pintarZona();
  box.innerHTML = `<div class="card"><div class="skeleton"><span class="spinner"></span>Consultando ${esc(nombreSitio())}…</div></div>`;
  const q = new URLSearchParams({ cuenca: sitio.cuenca, tipo: sitio.tipo, id: sitio.id });
  if (sitio.tipo === "rio" && sitio.foco) {
    if (sitio.foco.punto) q.set("punto", sitio.foco.punto);
    else if (sitio.foco.lat != null) { q.set("lat", sitio.foco.lat.toFixed(6)); q.set("lon", sitio.foco.lon.toFixed(6)); }
  }
  let d;
  try { d = await api("/hydro/sitio?" + q); }
  catch (err) {
    if (pedido !== sitio) return;
    const msg = err.code === "sin_conexion" ? "Sin conexión. Los datos del agua necesitan internet."
      : err.code === "fuente_no_disponible" ? "El SAIH del Guadalquivir no responde y aún no hay datos guardados. Prueba en unos minutos."
      : "No se pudieron cargar los datos del agua.";
    box.innerHTML = `<div class="card"><div class="notice">${ICONS.warn}<span>${msg}</span></div><button type="button" class="btn ghost" id="reintentar">Reintentar</button></div>`;
    $("#reintentar").addEventListener("click", cargarSitio);
    pintarCielo(); cargarClima();
    return;
  }
  if (pedido !== sitio) return;
  ficha = d;
  box.innerHTML = d.tipo === "rio" ? pintarRio(d) : pintarEmbalse(d);
  $$("[data-rio]", box).forEach((b) => b.addEventListener("click", () => {
    const foco = sitio.foco && sitio.foco.origen === "gps" ? sitio.foco : null;
    guardarSitio({ tipo: "rio", id: b.dataset.rio, cuenca: sitio.cuenca, nombre: b.dataset.nombre, foco });
    cargarSitio(); window.scrollTo(0, 0);
  }));
  $$("[data-emb]", box).forEach((b) => b.addEventListener("click", () => {
    guardarSitio({ tipo: "embalse", id: b.dataset.emb, cuenca: sitio.cuenca, nombre: b.dataset.nombre, foco: null });
    cargarSitio(); window.scrollTo(0, 0);
  }));
  $$("[data-punto]", box).forEach((b) => b.addEventListener("click", () => {
    guardarSitio({ ...sitio, foco: { origen: "estacion", punto: b.dataset.punto, lugar: b.dataset.lugar }, alternativas: [] });
    cargarSitio(); window.scrollTo(0, 0);
  }));
  $$("[data-mas]", box).forEach((m) => m.addEventListener("click", () => { $(`[data-resto="${m.dataset.mas}"]`, box).hidden = false; m.remove(); }));
  pintarCielo();
  cargarClima();
}

/* ================================================================ Clima (AEMET) */

const wx = (k) => WX[k] || WX.nubes;

function pintarClima(t) {
  const ahora = new Date();
  const clave = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}T${String(d.getHours()).padStart(2, "0")}:00`;
  const desde = clave(ahora);
  const horas = (t.horas || []).filter((h) => h.hora >= desde).slice(0, 18);
  const hoy = t.dias && (t.dias.find((d) => d.fecha === desde.slice(0, 10)) || t.dias[0]);
  const h0 = horas[0];
  const cielo = (h0 && h0.cielo) || (hoy && hoy.cielo) || { texto: "", icono: "nubes" };
  const temp = h0 && h0.temp != null ? h0.temp : null;
  const viento = (h0 && h0.viento) || (hoy && hoy.viento);
  const prob = h0 && h0.prob_precip != null ? h0.prob_precip : hoy && hoy.prob_precip;
  const racha = (h0 && h0.racha) || (hoy && hoy.racha);
  const minG = Math.min(...t.dias.map((d) => d.tmin ?? 99)), maxG = Math.max(...t.dias.map((d) => d.tmax ?? -99));
  const span = Math.max(1, maxG - minG);
  return `<div class="card">
    <div class="card-head"><div><div class="eyebrow">El tiempo · AEMET</div><h2>${esc(t.municipio)}</h2>
      <div class="sub">${esc(t.provincia || "")}${t.distancia_km != null ? ` · predicción del municipio, a ${nf(t.distancia_km, 0)} km` : ""}</div></div></div>
    ${t.desactualizado ? `<div class="notice">${ICONS.warn}<span>AEMET no responde: última predicción guardada.</span></div>` : ""}
    <div class="ahora">
      <div class="wx">${wx(cielo.icono).replace("<svg", '<svg width="58" height="58"')}</div>
      <div>${temp != null ? `<div class="temp">${nf(temp)}<sup>°C</sup></div>` : hoy ? `<div class="temp">${nf(hoy.tmax)}<sup>° máx</sup></div>` : ""}</div>
      <div><div class="txt">${esc(cielo.texto || "Sin descripción")}</div>${hoy ? `<div class="mm">Hoy ${nf(hoy.tmin)}° / ${nf(hoy.tmax)}°</div>` : ""}</div>
    </div>
    <div class="wx-facts">
      <div class="wx-fact"><div class="k">Viento</div><div class="v">${viento && viento.vel != null ? esc(viento.dir || "") + " " + nf(viento.vel) + " km/h" : "—"}</div></div>
      <div class="wx-fact"><div class="k">Racha</div><div class="v">${racha != null ? nf(racha) + " km/h" : "—"}</div></div>
      <div class="wx-fact"><div class="k">Lluvia</div><div class="v">${prob != null ? nf(prob) + " %" : "—"}</div></div>
    </div>
    ${horas.length > 1 ? `<div class="horas">${horas.map((h, i) => `<div class="hora">
        <div class="h">${i === 0 ? "ahora" : h.hora.slice(11, 13) + " h"}</div>${wx(h.cielo && h.cielo.icono)}
        <div class="t">${h.temp != null ? nf(h.temp) + "°" : "—"}</div>
        <div class="p">${h.precip ? nf(h.precip, 1) + " mm" : h.prob_precip >= 30 ? nf(h.prob_precip) + "%" : ""}</div></div>`).join("")}</div>` : ""}
  </div>
  <div class="card">
    <div class="eyebrow" style="margin-bottom:4px">Próximos días</div>
    <div class="dias">${t.dias.slice(0, 7).map((d, i) => {
      const fch = new Date(d.fecha + "T12:00:00");
      const izq = d.tmin != null ? ((d.tmin - minG) / span) * 100 : 0, der = d.tmax != null ? ((maxG - d.tmax) / span) * 100 : 0;
      return `<div class="dia">
        <div class="n">${i === 0 && d.fecha === desde.slice(0, 10) ? "Hoy" : DIAS[fch.getDay()]}<small>${d.fecha.slice(8, 10)}/${d.fecha.slice(5, 7)}</small></div>
        <span title="${esc(d.cielo ? d.cielo.texto : "")}">${wx(d.cielo && d.cielo.icono)}</span>
        <div class="pp">${d.prob_precip ? nf(d.prob_precip) + "%" : ""}</div>
        <div class="rango"><span class="min">${nf(d.tmin)}°</span><span class="tb"><span style="left:${izq}%;right:${der}%"></span></span><span>${nf(d.tmax)}°</span></div>
        <div class="vi">${d.viento && d.viento.vel ? esc(d.viento.dir || "") + " " + nf(d.viento.vel) : ""}</div></div>`;
    }).join("")}</div>
  </div>
  <p class="source pie">Información elaborada por la <a href="https://www.aemet.es" target="_blank" rel="noopener">Agencia Estatal de Meteorología (AEMET)</a>${t.elaborado ? ". Predicción del " + esc(t.elaborado.slice(8, 10) + "/" + t.elaborado.slice(5, 7) + " a las " + t.elaborado.slice(11, 16)) : ""}.</p>`;
}

async function cargarClima() {
  const box = $("#sub-clima");
  const c = coordenadas();
  if (!c) {
    tiempo = null; tiempoClave = null;
    box.innerHTML = `<div class="card"><div class="eyebrow">El tiempo · AEMET</div>
      <p class="view-lead" style="margin:8px 0 12px">¿En qué punto del río estás? Usa tu ubicación o elige una estación en Aguas y aquí verás su predicción.</p>
      <button type="button" class="btn teal" data-gps>${ICONS.aim}Usar mi ubicación</button></div>`;
    $("[data-gps]", box).addEventListener("click", () => ubicarme());
    return;
  }
  const clave = `${c.lat.toFixed(3)},${c.lon.toFixed(3)}`;
  if (clave === tiempoClave && tiempo) return;
  tiempoClave = clave;
  box.innerHTML = `<div class="card"><div class="skeleton"><span class="spinner"></span>Cargando la predicción…</div></div>`;
  try {
    const t = await api(`/tiempo?lat=${c.lat.toFixed(5)}&lon=${c.lon.toFixed(5)}${c.muni ? "&muni=" + encodeURIComponent(c.muni) : ""}`);
    if (clave !== tiempoClave) return;
    tiempo = t;
    box.innerHTML = pintarClima(t);
  } catch (err) {
    if (clave !== tiempoClave) return;
    tiempoClave = null;
    const msg = {
      aemet_sin_clave: "Falta configurar la clave de AEMET (AEMET_API_KEY).",
      aemet_clave_invalida: "AEMET rechaza la clave configurada.",
      aemet_limite: "AEMET ha limitado las consultas. Prueba en un minuto.",
      sin_conexion: "Sin conexión. La predicción necesita internet.",
    }[err.code] || "AEMET no ha devuelto la predicción. Prueba más tarde.";
    box.innerHTML = `<div class="card"><div class="notice">${ICONS.warn}<span>${msg}</span></div></div>`;
  }
}

/* ================================================================ Cielo */

function pintarCielo() {
  const ahora = new Date();
  const l = luna(ahora);
  const c = coordenadas() || { lat: 37.6, lon: -4.6 };
  const s = sol(ahora, c.lat, c.lon);
  const mañana = new Date(ahora); mañana.setDate(mañana.getDate() + 1);
  const sm = sol(mañana, c.lat, c.lon);
  const f = (d) => d.toLocaleDateString("es-ES", { weekday: "short", day: "numeric", month: "short" });
  const dias = (d) => { const n = Math.round((d - Date.now()) / 86400000); return n <= 0 ? "hoy" : n === 1 ? "mañana" : "en " + n + " días"; };
  // barra del día: noche · luz · noche, con la hora actual marcada
  const ini = new Date(ahora); ini.setHours(0, 0, 0, 0);
  const pos = (d) => d ? Math.max(0, Math.min(100, ((d - ini) / 86400000) * 100)) : 0;
  const luzDia = s.sale && s.pone ? `<div class="dia-luz" role="img" aria-label="Horas de luz de hoy">
      <span class="crep" style="left:${pos(s.primeraLuz)}%;right:${100 - pos(s.ultimaLuz)}%"></span>
      <span class="sol-tramo" style="left:${pos(s.sale)}%;right:${100 - pos(s.pone)}%"></span>
      <span class="ahora-marca" style="left:${pos(ahora)}%"></span>
    </div>
    <div class="dia-luz-ejes"><span>0 h</span><span>6</span><span>12</span><span>18</span><span>24 h</span></div>` : "";
  const proxSol = ahora < s.sale ? `Amanece en ${durTxt(s.sale - ahora)}` : ahora < s.pone ? `Anochece en ${durTxt(s.pone - ahora)}` : `Mañana amanece a las ${hhmm(sm.sale)}`;
  $("#sub-cielo").innerHTML = `<div class="card">
    <div class="card-head"><div><div class="eyebrow">Sol</div><h2>${proxSol}</h2>
      <div class="sub">${sitio.foco && sitio.foco.origen === "gps" ? "Calculado para tu posición" : coordenadas() ? "Calculado para " + esc(nombreSitio()) : "Calculado para el centro de Andalucía"}</div></div></div>
    ${luzDia}
    <div class="luna-prox">
      <div class="wx-fact"><div class="k">${ICONS.sunrise.replace("<svg", '<svg width="13" height="13" style="vertical-align:-2px"')} Amanecer</div><div class="v">${hhmm(s.sale)}<span>primera luz ${hhmm(s.primeraLuz)}</span></div></div>
      <div class="wx-fact"><div class="k">${ICONS.sunset.replace("<svg", '<svg width="13" height="13" style="vertical-align:-2px"')} Anochecer</div><div class="v">${hhmm(s.pone)}<span>última luz ${hhmm(s.ultimaLuz)}</span></div></div>
    </div>
  </div>
  <div class="card">
    <div class="card-head" style="margin-bottom:8px"><div><div class="eyebrow">Luna</div></div></div>
    <div class="luna">${svgLuna(l.elongacion)}
      <div><div class="nombre">${l.nombre}</div><div class="il">${nf(l.iluminacion * 100, 0)} % iluminada · ${l.creciente ? "creciendo" : "menguando"}</div></div></div>
    <div class="luna-prox">
      <div class="wx-fact"><div class="k">Luna llena</div><div class="v">${f(l.proxima_llena)}<span>${dias(l.proxima_llena)}</span></div></div>
      <div class="wx-fact"><div class="k">Luna nueva</div><div class="v">${f(l.proxima_nueva)}<span>${dias(l.proxima_nueva)}</span></div></div>
    </div>
  </div>
  <p class="source pie">Sol y Luna calculados en tu móvil, sin conexión.</p>`;
}
function durTxt(ms) { const m = Math.round(ms / 60000); return m < 60 ? m + " min" : Math.floor(m / 60) + " h " + String(m % 60).padStart(2, "0") + " min"; }

/* ================================================================ Subsecciones */

export function irSub(nombre) {
  sub = SUBS.includes(nombre) ? nombre : "aguas";
  store.set("fx_sub", sub);
  $$(".subview").forEach((v) => v.classList.toggle("active", v.id === "sub-" + sub));
  $$(".sub-btn").forEach((b) => b.setAttribute("aria-current", b.dataset.sub === sub ? "page" : "false"));
  if (sub === "cielo") pintarCielo();
  window.scrollTo(0, 0);
}

/* ================================================================ Arranque */

export async function initInicio() {
  const q = $("#q");
  q.addEventListener("input", () => pintarSugerencias(q.value));
  q.addEventListener("focus", () => { if (q.value.trim()) pintarSugerencias(q.value); });
  q.addEventListener("keydown", (e) => {
    const box = $("#sugg"), res = box._res || [];
    if (e.key === "Escape") { box.hidden = true; return; }
    if (box.hidden || !res.length) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      seleccion = (seleccion + (e.key === "ArrowDown" ? 1 : -1) + res.length) % res.length;
      $$(".sugg-item", box).forEach((b, i) => b.classList.toggle("sel", i === seleccion));
    } else if (e.key === "Enter") { e.preventDefault(); elegirBusqueda(res[Math.max(0, seleccion)]); }
  });
  document.addEventListener("click", (e) => { if (!e.target.closest(".search")) $("#sugg").hidden = true; });
  $("#btn-gps").addEventListener("click", () => ubicarme());
  $$(".sub-btn").forEach((b) => b.addEventListener("click", () => irSub(b.dataset.sub)));

  irSub(sub);
  pintarCielo();
  cargarSitio();
  try { catalogo = (await api("/hydro/catalogo")).items || []; } catch { catalogo = []; }

  // si ya diste permiso de ubicación, se refresca tu zona al abrir (sin preguntar)
  try {
    const p = navigator.permissions && (await navigator.permissions.query({ name: "geolocation" }));
    const viejo = !sitio.foco || sitio.foco.origen !== "gps" || Date.now() - (sitio.foco.t || 0) > 15 * 60 * 1000;
    if (p && p.state === "granted" && viejo && (sitio.foco ? sitio.foco.origen === "gps" : !store.get("fx_sitio"))) ubicarme({ silencioso: true });
  } catch { /* sin API de permisos: el usuario pulsa el botón */ }
}

// Al volver a Inicio se refrescan los datos si llevan más de 10 minutos en pantalla
export function alMostrarInicio() {
  if (Date.now() - ultimaCarga > 10 * 60 * 1000) { tiempoClave = null; cargarSitio(); }
}
