/* Administración: usuarios, sus contadores, apodo, PIN, permisos y registro de cambios.
   Solo aparece para cuentas con permiso de administrador (el servidor lo comprueba siempre). */

import { $, $$, esc, api, sesion, toast, mensaje, nf, on } from "./nucleo.js";
import { ICONS } from "./iconos.js";

const CAMPOS = [
  ["salidas", "Salidas"], ["picadas", "Picadas"], ["capturas", "Capturas"], ["perdidas", "Pérdidas"], ["peces", "Peces"], ["asistencias", "Asistencias"],
];
let datos = null;      // { yo, usuarios }
let registro = [];
let editando = null;   // usuario abierto en la hoja
let filtro = "";

const fecha = (t) => (t ? new Date(t).toLocaleString("es-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—");
const conSigno = (n) => (n > 0 ? "+" + nf(n) : nf(n));

const MSG = {
  solo_admin: "Tu cuenta no tiene permiso de administrador.",
  no_quitarte_admin: "No puedes quitarte el permiso de administrador a ti mismo.",
  no_borrarte: "No puedes borrar tu propia cuenta desde aquí.",
  total_invalido: "Los contadores deben ser números enteros entre 0 y 100.000.",
};
const msgError = (err) => MSG[err.code] || mensaje(err);

/* ---------------- Lista ---------------- */

function pintarLista() {
  const box = $("#admin-lista");
  if (!datos) { box.innerHTML = `<div class="skeleton"><span class="spinner"></span>Cargando usuarios…</div>`; return; }
  const k = filtro.trim().toLowerCase();
  const us = datos.usuarios.filter((u) => !k || u.nick.toLowerCase().includes(k));
  $("#admin-resumen").textContent = `${datos.usuarios.length} ${datos.usuarios.length === 1 ? "usuario registrado" : "usuarios registrados"}`;
  if (!us.length) { box.innerHTML = `<p class="view-lead">Ningún usuario coincide con «${esc(filtro)}».</p>`; return; }
  box.innerHTML = us.map((u) => {
    const t = u.total || {}, a = u.ajustes || {};
    const ajustado = CAMPOS.some(([c]) => a[c]);
    return `<button type="button" class="card admin-user" data-u="${esc(u.id)}">
      <div class="admin-user-top">
        <span class="rank-nick">${esc(u.nick)}${u.id === datos.yo ? '<span class="tu">tú</span>' : ""}</span>
        <span class="admin-chips">${u.admin ? '<span class="chip teal">Admin</span>' : ""}${u.bloqueado_hasta ? '<span class="chip bad">Bloqueado</span>' : ""}${ajustado ? '<span class="chip warn">Ajustado</span>' : ""}</span>
      </div>
      <div class="rank-stats">
        ${CAMPOS.map(([c, l]) => `<div><div class="n">${nf(t[c])}</div><div class="l">${l}</div></div>`).join("")}
      </div>
      <div class="admin-user-pie">Alta ${fecha(u.creado)} · última actividad ${fecha(u.ultima_actividad)} · ${u.sesiones} ${u.sesiones === 1 ? "sesión abierta" : "sesiones abiertas"}</div>
    </button>`;
  }).join("");
  $$("[data-u]", box).forEach((b) => b.addEventListener("click", () => abrir(datos.usuarios.find((x) => x.id === b.dataset.u))));
}

function textoRegistro(r) {
  const d = r.detalle || {};
  const quien = `<strong>${esc(r.admin_nick || "?")}</strong>`;
  const a = r.user_nick ? `<strong>${esc(r.user_nick)}</strong>` : "un usuario";
  if (r.accion === "borrar_usuario") return `${quien} borró a ${a} (capturas ${d.capturas === "borrar" ? "borradas" : "pasadas a anónimas"})`;
  if (r.accion === "editar_captura") return `${quien} editó una captura de ${a}`;
  if (r.accion === "borrar_captura") return `${quien} borró una captura de ${a}`;
  const partes = [];
  if (d.apodo) partes.push(`apodo «${esc(d.apodo.antes)}» → «${esc(d.apodo.ahora)}»`);
  if (d.pin) partes.push("PIN cambiado");
  if (d.desbloqueo) partes.push("desbloqueado");
  if (d.admin !== undefined) partes.push(d.admin ? "ahora es admin" : "ya no es admin");
  if (d.totales) partes.push(Object.entries(d.totales).map(([k, v]) => `${k} ${nf(v.antes)} → ${nf(v.ahora)}`).join(", "));
  if (d.sesiones) partes.push("sesiones cerradas");
  return `${quien} cambió a ${a}: ${partes.join(" · ") || "sin detalles"}`;
}

function pintarRegistro() {
  const box = $("#admin-registro");
  box.innerHTML = registro.length
    ? registro.map((r) => `<div class="row"><span><span class="d" style="display:block">${fecha(r.created_at)}</span><span class="t" style="font-weight:500">${textoRegistro(r)}</span></span></div>`).join("")
    : `<p class="view-lead" style="margin:0">Todavía no se ha cambiado nada desde aquí.</p>`;
}

export async function cargarAdmin() {
  if (!datos) pintarLista();
  try {
    const [u, r] = await Promise.all([api("/admin/usuarios"), api("/admin/registro")]);
    datos = u; registro = r.registro || [];
    pintarLista(); pintarRegistro();
  } catch (err) {
    $("#admin-lista").innerHTML = `<div class="notice">${ICONS.warn}<span>${esc(msgError(err))}</span></div>`;
  }
}

/* ---------------- Hoja de edición ---------------- */

function abrir(u) {
  if (!u) return;
  editando = u;
  const yo = u.id === datos.yo;
  const r = u.real || {}, a = u.ajustes || {}, t = u.total || {};
  $("#adm-titulo").textContent = u.nick;
  $("#adm-nick").value = u.nick;
  $("#adm-pin").value = "";
  $("#adm-admin").checked = !!u.admin;
  $("#adm-admin").disabled = yo;
  $("#adm-admin-nota").textContent = yo ? "No puedes quitarte el permiso a ti mismo." : "Podrá ver y cambiar todo lo de esta pantalla.";
  $("#adm-contadores").innerHTML = CAMPOS.map(([c, l]) => `<div class="adm-campo">
      <label for="adm-${c}">${l}</label>
      <input id="adm-${c}" type="number" min="0" max="100000" step="1" inputmode="numeric" value="${t[c] ?? 0}" data-real="${r[c] ?? 0}">
      <div class="adm-hint" id="adm-hint-${c}"></div>
    </div>`).join("");
  CAMPOS.forEach(([c]) => { const i = $("#adm-" + c); i.addEventListener("input", () => pista(c)); pista(c); });
  $("#adm-bloqueo").hidden = !u.bloqueado_hasta;
  $("#adm-bloqueo-txt").textContent = u.bloqueado_hasta ? `Bloqueado por PIN incorrecto hasta las ${new Date(u.bloqueado_hasta).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" })}.` : "";
  $("#adm-sesiones-txt").textContent = `${u.sesiones} ${u.sesiones === 1 ? "sesión abierta" : "sesiones abiertas"}${yo ? " (la tuya se mantiene)" : ""}`;
  $("#adm-peligro").hidden = yo;
  $("#adm-confirma").value = "";
  $("#adm-msg").textContent = ""; $("#adm-msg").className = "form-msg";
  $("#sheet-admin").classList.add("show");
}

function pista(c) {
  const i = $("#adm-" + c);
  const real = Number(i.dataset.real), v = Number(i.value);
  const aj = Number.isFinite(v) ? v - real : 0;
  $("#adm-hint-" + c).textContent = aj ? `real ${nf(real)} · ajuste ${conSigno(aj)}` : `real ${nf(real)}`;
  $("#adm-hint-" + c).classList.toggle("on", !!aj);
}

function cerrar() { $("#sheet-admin").classList.remove("show"); editando = null; }

async function guardar(e) {
  e.preventDefault();
  if (!editando) return;
  const u = editando, msg = $("#adm-msg"), btn = $("#adm-guardar");
  const body = { totales: {} };
  const nick = $("#adm-nick").value.trim();
  if (nick !== u.nick) body.nick = nick;
  const pin = $("#adm-pin").value.trim();
  if (pin) {
    if (!/^\d{4,8}$/.test(pin)) { msg.className = "form-msg err"; msg.textContent = "El PIN debe tener entre 4 y 8 números."; return; }
    body.pin = pin;
  }
  if ($("#adm-admin").checked !== !!u.admin) body.admin = $("#adm-admin").checked;
  for (const [c] of CAMPOS) {
    const v = $("#adm-" + c).value;
    if (v === "" || !/^\d+$/.test(v)) { msg.className = "form-msg err"; msg.textContent = "Los contadores deben ser números enteros (0 o más)."; return; }
    if (Number(v) !== (u.total || {})[c]) body.totales[c] = Number(v);
  }
  if (!Object.keys(body.totales).length) delete body.totales;
  if (Object.keys(body).length === 0) { cerrar(); return; }
  btn.disabled = true; msg.className = "form-msg"; msg.textContent = "Guardando…";
  try {
    await api("/admin/usuarios/" + encodeURIComponent(u.id), { method: "PUT", body });
    toast(pin ? `Cambios guardados. Nuevo PIN de ${nick}: díselo en persona.` : "Cambios guardados");
    cerrar();
    cargarAdmin();
  } catch (err) {
    msg.className = "form-msg err"; msg.textContent = msgError(err);
  } finally { btn.disabled = false; }
}

async function accionRapida(body, ok) {
  if (!editando) return;
  try {
    await api("/admin/usuarios/" + encodeURIComponent(editando.id), { method: "PUT", body });
    toast(ok); cerrar(); cargarAdmin();
  } catch (err) { toast(msgError(err), true); }
}

async function borrar() {
  if (!editando) return;
  const u = editando;
  if ($("#adm-confirma").value.trim() !== u.nick) {
    $("#adm-msg").className = "form-msg err";
    $("#adm-msg").textContent = `Para borrar, escribe exactamente «${u.nick}» en la casilla de confirmación.`;
    return;
  }
  const modo = $("#adm-capturas").value;
  try {
    await api(`/admin/usuarios/${encodeURIComponent(u.id)}?capturas=${modo}`, { method: "DELETE" });
    toast(`${u.nick} borrado`); cerrar(); cargarAdmin();
  } catch (err) { $("#adm-msg").className = "form-msg err"; $("#adm-msg").textContent = msgError(err); }
}

export function initAdmin() {
  $("#admin-buscar").addEventListener("input", (e) => { filtro = e.target.value; pintarLista(); });
  $("#adm-form").addEventListener("submit", guardar);
  $("#adm-cancelar").addEventListener("click", cerrar);
  $("#sheet-admin").addEventListener("click", (e) => { if (e.target.id === "sheet-admin") cerrar(); });
  $("#adm-reales").addEventListener("click", () => { CAMPOS.forEach(([c]) => { const i = $("#adm-" + c); i.value = i.dataset.real; pista(c); }); });
  $("#adm-desbloquear").addEventListener("click", () => accionRapida({ desbloquear: true }, "Usuario desbloqueado"));
  $("#adm-cerrar-sesiones").addEventListener("click", () => accionRapida({ cerrar_sesiones: true }, "Sesiones cerradas"));
  $("#adm-borrar").addEventListener("click", borrar);
  on("sesion", () => { datos = null; registro = []; });
}
