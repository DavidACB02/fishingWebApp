/* «Dar asistencias»: botón que abre una ventana con los usuarios registrados. Solo se pueden
   marcar los que estaban en el equipo de la salida de esa captura; el resto sale atenuado. */
import { $, $$, esc, api, sesion, mensaje, fmtDate, hoyLocal } from "./nucleo.js";

let activo = null; // selector que tiene la ventana abierta

function inicioDia(fecha) {
  const [y, m, d] = String(fecha || "").split("-").map(Number);
  const ini = y ? new Date(y, m - 1, d) : new Date(new Date().setHours(0, 0, 0, 0));
  const fin = new Date(ini); fin.setDate(fin.getDate() + 1);
  return { ini: ini.getTime(), fin: fin.getTime() };
}

// campo: elemento .field con un <button class="asist-btn"> dentro
// contexto(): { fecha: "YYYY-MM-DD" } para una captura nueva o { catch_id } para una guardada
export function crearSelectorAsistencias(campo, contexto) {
  const btn = $(".asist-btn", campo);
  const estado = { ids: [], nombres: [], trip_id: null, tocado: false };
  const pintar = () => {
    btn.innerHTML = estado.ids.length
      ? `<span class="asist-n">${estado.ids.length}</span><span>${esc(estado.nombres.join(", "))}</span><span class="asist-cambiar">Cambiar</span>`
      : `<span>Nadie · toca para elegir quién te ayudó</span>`;
  };
  btn.addEventListener("click", () => abrir(sel));
  const sel = {
    campo, contexto, estado,
    reset() { Object.assign(estado, { ids: [], nombres: [], trip_id: null, tocado: false }); pintar(); },
    set(ids, nombres) { Object.assign(estado, { ids: [...(ids || [])], nombres: [...(nombres || [])], tocado: false }); pintar(); },
    visible(v) { campo.hidden = !v; },
    valor() { return { asistentes: estado.ids.slice(), trip_id: estado.trip_id, tocado: estado.tocado }; },
    pintar,
  };
  pintar();
  return sel;
}

async function abrir(sel) {
  if (!sesion()) return;
  activo = sel;
  const cuerpo = $("#asist-cuerpo");
  $("#sheet-asist").classList.add("show");
  cuerpo.innerHTML = `<div class="skeleton"><span class="spinner"></span>Cargando usuarios…</div>`;
  const ctx = sel.contexto() || {};
  const q = new URLSearchParams();
  if (ctx.catch_id) q.set("catch_id", ctx.catch_id);
  else { const d = inicioDia(ctx.fecha); q.set("ini", d.ini); q.set("fin", d.fin); }
  let r;
  try { r = await api("/equipo/para-captura?" + q); }
  catch (err) {
    cuerpo.innerHTML = `<div class="notice">${esc(err.code === "equipos_no_activos" ? "Las asistencias aún no están activadas en el servidor (falta la migración 4)." : mensaje(err))}</div>`;
    return;
  }
  if (activo !== sel) return;
  sel.estado.trip_id = r.salida ? r.salida.id : null;
  const marcados = new Set(sel.estado.tocado || !ctx.catch_id ? sel.estado.ids : r.elegidos);
  const enEquipo = r.usuarios.filter((u) => u.en_equipo), fuera = r.usuarios.filter((u) => !u.en_equipo);
  const fila = (u) => `<label class="persona${u.en_equipo ? "" : " fuera"}"><input type="checkbox" value="${esc(u.id)}" data-nick="${esc(u.nick)}"${marcados.has(u.id) && u.en_equipo ? " checked" : ""}${u.en_equipo ? "" : " disabled"}>
      <span>${esc(u.nick)}${u.en_equipo ? "" : '<small>no estaba en el equipo</small>'}</span></label>`;
  const salidaTxt = r.salida
    ? `Salida en <strong>${esc(r.salida.place || "sin lugar")}</strong> · ${fmtDate(hoyLocal(new Date(r.salida.started_at)))}, ${new Date(r.salida.started_at).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" })}`
    : "";
  cuerpo.innerHTML = `
    ${r.salida ? `<p class="equipo-nota" style="margin-top:0">${salidaTxt}</p>` : `<div class="notice">No hay ninguna salida tuya ${ctx.catch_id ? "asociada a esta captura" : "ese día"}. Solo se pueden dar asistencias a quien estaba en el equipo de la salida.</div>`}
    ${r.salida && !enEquipo.length ? `<div class="notice">En esa salida no añadiste a nadie al equipo. Hazlo desde el Panel, en la tarjeta de la salida.</div>` : ""}
    <div class="search" style="margin-bottom:8px"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>
      <input id="asist-buscar" type="search" placeholder="Buscar usuario" autocomplete="off" style="padding:10px 12px 10px 42px;font-size:16px"></div>
    <div class="lista-personas">
      ${enEquipo.length ? `<div class="lista-h">En tu equipo</div>${enEquipo.map(fila).join("")}` : ""}
      ${fuera.length ? `<div class="lista-h">Resto de usuarios</div>${fuera.map(fila).join("")}` : ""}
      ${!r.usuarios.length ? `<p class="view-lead">No hay más usuarios registrados.</p>` : ""}
    </div>`;
  $("#asist-buscar").addEventListener("input", (e) => {
    const k = e.target.value.toLowerCase();
    $$(".persona", cuerpo).forEach((l) => { l.hidden = !!k && !l.textContent.toLowerCase().includes(k); });
  });
}

function cerrar() { $("#sheet-asist").classList.remove("show"); activo = null; }

export function initSelectorAsistencias() {
  $("#asist-cancelar").addEventListener("click", cerrar);
  $("#sheet-asist").addEventListener("click", (e) => { if (e.target.id === "sheet-asist") cerrar(); });
  $("#asist-listo").addEventListener("click", () => {
    if (!activo) return cerrar();
    const marcados = $$('#asist-cuerpo .persona input:checked');
    Object.assign(activo.estado, { ids: marcados.map((i) => i.value), nombres: marcados.map((i) => i.dataset.nick), tocado: true });
    activo.pintar();
    cerrar();
  });
}
