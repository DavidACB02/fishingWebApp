/* Ranking: quién lleva más capturas, picadas, pérdidas, salidas y mejor efectividad. */

import { $, $$, esc, api, sesion, on, nf, store } from "./nucleo.js";
import { ICONS } from "./iconos.js";

const METRICAS = [
  { k: "capturas", t: "Capturas", l: "capturas" },
  { k: "efectividad", t: "Efectividad", l: "efectividad" },
  { k: "picadas", t: "Picadas", l: "picadas" },
  { k: "perdidas", t: "Pérdidas", l: "pérdidas" },
  { k: "salidas", t: "Salidas", l: "salidas" },
  { k: "asistencias", t: "Asistencias", l: "asistencias" },
  { k: "peces", t: "Peces", l: "peces" },
];
const MIN_EFECT = 5; // picadas resueltas mínimas para competir en efectividad

let periodo = store.get("fx_rank_periodo") || "todo";
let metrica = store.get("fx_rank_metrica") || "capturas";
let datos = null;
let cargando = false;

function ordenar(us) {
  const arr = us.slice();
  if (metrica === "efectividad") {
    const resueltas = (u) => u.capturas + u.perdidas;
    // con muy pocas picadas un 100 % no dice nada: esos van detrás
    arr.sort((a, b) => (resueltas(b) >= MIN_EFECT) - (resueltas(a) >= MIN_EFECT)
      || (b.efectividad ?? -1) - (a.efectividad ?? -1) || b.capturas - a.capturas || a.nick.localeCompare(b.nick, "es"));
  } else if (metrica === "perdidas") {
    arr.sort((a, b) => b.perdidas - a.perdidas || b.picadas - a.picadas || a.nick.localeCompare(b.nick, "es"));
  } else {
    arr.sort((a, b) => b[metrica] - a[metrica] || (b.efectividad ?? -1) - (a.efectividad ?? -1) || b.capturas - a.capturas || a.nick.localeCompare(b.nick, "es"));
  }
  return arr;
}

function pintar() {
  const box = $("#rank-list");
  $$("#rank-periodo button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.p === periodo)));
  $$("#rank-metrica button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.m === metrica)));
  if (!datos) {
    box.innerHTML = cargando ? `<div class="skeleton"><span class="spinner"></span>Cargando clasificación…</div>`
      : `<div class="notice">${ICONS.warn}<span>No se pudo cargar la clasificación. <button type="button" class="link-btn" id="rank-retry">Reintentar</button></span></div>`;
    const r = $("#rank-retry"); if (r) r.addEventListener("click", cargarRanking);
    return;
  }
  const us = ordenar(datos.usuarios);
  const yo = sesion() && sesion().user.id;
  const activos = us.filter((u) => u.picadas || u.salidas || u.capturas);
  if (!activos.length) {
    box.innerHTML = `<div class="card"><div class="empty-state" style="padding:14px 6px"><h3>${us.length ? "Nadie ha pescado todavía" + (periodo === "mes" ? " este mes" : periodo === "anio" ? " este año" : "") : "Aún no hay participantes"}</h3>
      <p>Entra en <button type="button" class="link-btn" data-ir="panel">Panel</button>, empieza una salida y marca tus picadas y capturas: aparecerás aquí.</p></div></div>`;
    return;
  }
  const m = METRICAS.find((x) => x.k === metrica);
  let pos = 0, anterior = null;
  box.innerHTML = activos.map((u, i) => {
    const valor = u[metrica];
    const resueltas = u.capturas + u.perdidas;
    const pocos = metrica === "efectividad" && resueltas < MIN_EFECT;
    // misma puntuación = mismo puesto
    const clave = pocos ? "pocos" : valor;
    if (clave !== anterior) { pos = i + 1; anterior = clave; }
    const principal = metrica === "efectividad"
      ? (u.efectividad == null ? "—" : nf(u.efectividad, 0) + "<span style='font-size:.55em'>%</span>")
      : nf(valor);
    const st = (k, l, v) => `<div class="${k === metrica ? "sel" : ""}"><div class="n">${v}</div><div class="l">${l}</div></div>`;
    return `<div class="card rank-item${u.id === yo ? " me" : ""}${pos === 1 && !pocos ? " p1" : ""}">
      <div class="rank-pos">${pocos ? "·" : pos}</div>
      <div><div class="rank-nick">${esc(u.nick)}${u.id === yo ? '<span class="tu">tú</span>' : ""}</div></div>
      <div class="rank-main"><div class="n">${principal}</div><div class="l">${pocos ? "pocos datos" : m.l}</div></div>
      <div class="eff-bar${u.efectividad == null ? " vacio" : ""}" title="Verde: capturas · rojo: pérdidas"><span style="width:${u.efectividad ?? 0}%"></span></div>
      <div class="rank-stats">
        ${st("capturas", "Capturas", nf(u.capturas))}${st("picadas", "Picadas", nf(u.picadas))}${st("perdidas", "Pérdidas", nf(u.perdidas))}
        ${st("salidas", "Salidas", nf(u.salidas))}${st("asistencias", "Asist.", nf(u.asistencias || 0))}${st("efectividad", "Efectiv.", u.efectividad == null ? "—" : nf(u.efectividad, 0) + "%")}
      </div>
    </div>`;
  }).join("") + `<p class="source" style="border:0;margin-top:4px">Efectividad = capturas ÷ (capturas + pérdidas). Para puntuar en efectividad hacen falta al menos ${MIN_EFECT} picadas resueltas.
    ${us.length > activos.length ? ` Hay ${us.length - activos.length} participante(s) más sin actividad en este periodo.` : ""}</p>`;
}

export async function cargarRanking() {
  cargando = true;
  if (!datos) pintar();
  try { datos = await api("/leaderboard?periodo=" + periodo); }
  catch { datos = null; }
  cargando = false;
  pintar();
}

export function initRanking() {
  $("#rank-metrica").innerHTML = METRICAS.map((m) => `<button type="button" data-m="${m.k}" aria-pressed="false">${m.t}</button>`).join("");
  $$("#rank-periodo button").forEach((b) => b.addEventListener("click", () => {
    periodo = b.dataset.p; store.set("fx_rank_periodo", periodo); datos = null; cargarRanking();
  }));
  $$("#rank-metrica button").forEach((b) => b.addEventListener("click", () => {
    metrica = b.dataset.m; store.set("fx_rank_metrica", metrica); pintar();
  }));
  on("sesion", pintar);
  pintar();
}
