/* Panel de usuario: entrar con apodo + PIN, salida de pesca, picadas, capturas con cámara. */

import { $, $$, esc, api, sesion, setSesion, on, emit, toast, mensaje, nf, hoyLocal, enviarOEncolar, vaciarCola, cola, fmtDate } from "./nucleo.js";
import { ICONS } from "./iconos.js";
import { saveCatch, compressImage, identificar, opcionesEspecie } from "./bitacora.js";
import { SP_BY_ID } from "./especies.js";
import { crearSelectorAsistencias, initSelectorAsistencias } from "./chips.js";

let estado = null;        // respuesta de /api/me
let modoAuth = "login";   // login | registro
let codigoRequerido = false;
let reloj = null;
let lugarPorDefecto = "";
let desfase = 0;          // reloj del servidor - reloj del móvil

export const setLugarPorDefecto = (t) => { lugarPorDefecto = t || ""; const i = $("#salida-lugar"); if (i && !i.value) i.value = lugarPorDefecto; };
export const estadoPanel = () => estado;

/* ---------------- Entrar / crear usuario ---------------- */

function pintarAuth(error = "") {
  const reg = modoAuth === "registro";
  $("#panel-body").innerHTML = `<div class="card auth-card">
    <div class="card-head"><div><h2>${reg ? "Crea tu usuario" : "Entra en tu panel"}</h2>
      <div class="sub">${reg ? "Elige un apodo y un PIN. Con ellos entras desde cualquier móvil sin perder tus números." : "Con tu apodo y tu PIN. Tus picadas, capturas y salidas cuentan para el ranking."}</div></div></div>
    <form id="auth-form" autocomplete="on">
      <div class="field"><label for="a-nick">Apodo</label>
        <input id="a-nick" name="username" type="text" maxlength="20" autocomplete="username" autocapitalize="words" required placeholder="Ej. Javi"></div>
      <div class="field"><label for="a-pin">PIN <span style="font-weight:400;color:var(--muted)">(4 a 8 números)</span></label>
        <input id="a-pin" name="password" class="pin-input" type="password" inputmode="numeric" pattern="[0-9]{4,8}" maxlength="8" autocomplete="${reg ? "new-password" : "current-password"}" required placeholder="••••"></div>
      ${reg && codigoRequerido ? `<div class="field"><label for="a-cod">Código del grupo</label><input id="a-cod" type="text" maxlength="40" autocomplete="off" required placeholder="Te lo da quien montó la app"></div>` : ""}
      <button class="btn teal block" type="submit" id="auth-btn">${reg ? "Crear usuario" : "Entrar"}</button>
      <div class="form-msg err" id="auth-msg" role="alert">${esc(error)}</div>
    </form>
    <p class="view-lead" style="margin:14px 0 0;text-align:center">${reg ? "¿Ya tienes usuario?" : "¿Primera vez?"}
      <button type="button" class="link-btn" id="auth-switch">${reg ? "Entrar" : "Crear usuario"}</button></p>
    ${reg ? `<div class="source">El PIN no se puede recuperar: apúntalo. Se guarda cifrado y nadie puede verlo.</div>` : ""}
  </div>`;
  $("#auth-switch").addEventListener("click", () => { modoAuth = reg ? "login" : "registro"; pintarAuth(); });
  $("#auth-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = $("#auth-btn"), msg = $("#auth-msg");
    const body = { nick: $("#a-nick").value, pin: $("#a-pin").value };
    if (reg && codigoRequerido) body.codigo = $("#a-cod").value;
    btn.disabled = true; msg.textContent = "";
    try {
      const r = await api(reg ? "/auth/register" : "/auth/login", { method: "POST", body });
      setSesion({ token: r.token, user: r.user });
      toast(reg ? "Usuario creado. ¡A pescar!" : "Hola, " + r.user.nick);
    } catch (err) {
      msg.textContent = err.code === "credenciales" && err.data.intentos_restantes != null
        ? `Apodo o PIN incorrectos. Te quedan ${err.data.intentos_restantes} intento(s).` : mensaje(err);
      btn.disabled = false;
    }
  });
}

/* ---------------- Panel con sesión ---------------- */

const mmss = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };
function duracion(ms) {
  const m = Math.floor(ms / 60000);
  return m < 60 ? m + " min" : Math.floor(m / 60) + " h " + String(m % 60).padStart(2, "0") + " min";
}

function pintarPanel() {
  const s = sesion();
  if (!s) { pintarAuth(); return; }
  if (!estado) {
    $("#panel-body").innerHTML = `<div class="card"><div class="skeleton"><span class="spinner"></span>Cargando tu panel…</div></div>`;
    return;
  }
  const st = estado.stats || { salidas: 0, picadas: 0, capturas: 0, perdidas: 0, efectividad: null, peces: 0 };
  const enCola = cola().length;
  const salida = estado.salida;
  const pend = estado.pendiente;

  const eq = salida && salida.equipo;
  const ESTADO_EQ = { anfitrion: "anfitrión", invitado: "invitado", unido: "" };
  const bloqueEquipo = !estado.equipos_activos || !salida ? "" : `<div class="equipo">
      <div class="equipo-cab"><span class="eyebrow">Equipo</span>${eq && eq.soy_anfitrion ? `<button type="button" class="link-btn" id="btn-equipo">${eq.miembros.length ? "Cambiar" : "Añadir compañeros"}</button>` : ""}</div>
      ${eq && eq.miembros.length
        ? `<div class="chips">${eq.miembros.map((m) => `<span class="chip-persona${m.estado === "invitado" ? " pend" : ""}">${esc(m.nick)}${ESTADO_EQ[m.estado] ? `<small>${ESTADO_EQ[m.estado]}</small>` : ""}</span>`).join("")}</div>`
        : `<p class="equipo-nota">Vas solo. Añade a quien venga contigo para poder darle asistencias en tus capturas.</p>`}
      ${eq && !eq.soy_anfitrion && eq.anfitrion ? `<p class="equipo-nota">Vas en el equipo de ${esc(eq.anfitrion.nick)}.</p>` : ""}
    </div>`;
  const tarjetaSalida = salida
    ? `<div class="card salida-card on">
        <div class="card-head" style="margin-bottom:8px"><div><span class="live">Salida en curso</span>
          <h3 style="margin-top:6px">${esc(salida.place || "Sin lugar")}</h3>
          <div class="sub">Empezó a las ${new Date(salida.started_at).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" })} · <span id="salida-tiempo">${duracion(Date.now() + desfase - salida.started_at)}</span></div></div>
          <button type="button" class="btn ghost" id="salida-fin">Terminar</button></div>
        ${bloqueEquipo}
      </div>`
    : `<div class="card salida-card">
        <div class="card-head" style="margin-bottom:10px"><div><div class="eyebrow">Salida de pesca</div><h3>¿Sales a pescar?</h3>
          <div class="sub">Empieza la salida al llegar: suma +1 a tus salidas y agrupa lo que pesques hoy.</div></div></div>
        <div class="salida-row"><input id="salida-lugar" type="text" maxlength="80" placeholder="Lugar (ej. Embalse de Iznájar)" value="${esc(lugarPorDefecto)}">
          <button type="button" class="btn teal" id="salida-ini">${ICONS.boat}Empezar</button></div>
      </div>`;

  const invitaciones = (estado.invitaciones || []).map((i) => `<div class="card invitacion">
      <div class="eyebrow">Invitación a pescar</div>
      <h3>${esc(i.anfitrion)} te ha metido en su equipo</h3>
      <div class="sub">${esc(i.place || "Sin lugar")} · desde las ${new Date(i.started_at).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" })}</div>
      <div class="botones"><button type="button" class="btn teal" data-unirme="${esc(i.group_id)}">Unirme</button><button type="button" class="btn ghost" data-novoy="${esc(i.group_id)}">No voy</button></div>
      <p class="equipo-nota">Al unirte empieza tu salida en ese sitio (+1 salida)${salida ? " y se termina la que tienes en curso" : ""}.</p>
    </div>`).join("");
  const solicitudes = (estado.solicitudes || []).length ? `<div class="card">
      <div class="eyebrow" style="margin-bottom:4px">Te piden asistencia</div>
      <div class="list">${estado.solicitudes.map((q) => `<div class="row">
        <span><span class="t">${esc(q.nick)}</span><span class="d" style="display:block">dice que te ayudó con ${esc(nombreEspecie(q.species))} ×${nf(q.quantity)} · ${fmtDate(q.date)}</span></span>
        <span class="botones-mini"><button type="button" class="btn teal" data-aceptar="${esc(q.catch_id)}|${esc(q.user_id)}">Aceptar</button><button type="button" class="btn ghost" data-rechazar="${esc(q.catch_id)}|${esc(q.user_id)}">No</button></span>
      </div>`).join("")}</div></div>` : "";
  const bannerPend = pend
    ? `<div class="pendiente" role="status">
        <div class="txt"><strong>Picada apuntada</strong>Sube la captura en <span class="num" id="pend-tiempo">${mmss(pend.expires_at - (Date.now() + desfase))}</span> o contará como pérdida.</div>
        <button type="button" class="btn ghost" id="btn-perdida">Se escapó</button>
      </div>` : "";

  $("#panel-body").innerHTML = `
    ${enCola ? `<div class="notice">${ICONS.warn}<span>Sin conexión: ${enCola} ${enCola === 1 ? "apunte guardado" : "apuntes guardados"} en el móvil. Se enviarán solos cuando vuelva la cobertura.</span></div>` : ""}
    ${invitaciones}
    ${tarjetaSalida}
    ${bannerPend}
    <div class="acciones">
      <button type="button" class="accion picada" id="btn-picada"><span class="mas">+1</span>${ICONS.hook}<span class="t">Picada</span><span class="d">Ha picado un pez</span></button>
      <button type="button" class="accion captura" id="btn-captura">${ICONS.camera}<span class="t">Captura</span><span class="d">Foto y a la bitácora</span></button>
    </div>
    <input id="cam-input" type="file" accept="image/*" capture="environment" hidden>
    ${solicitudes}
    <div class="card">
      <div class="card-head" style="margin-bottom:12px"><div><div class="eyebrow">Tus números</div><h3>${esc(s.user.nick)}</h3></div>
        <button type="button" class="link-btn" data-ir="ranking">Ver ranking</button></div>
      <div class="mis-stats seis">
        <div class="s"><div class="n">${nf(st.salidas)}</div><div class="l">Salidas</div></div>
        <div class="s"><div class="n">${nf(st.picadas)}</div><div class="l">Picadas</div></div>
        <div class="s"><div class="n">${nf(st.capturas)}</div><div class="l">Capturas</div></div>
        <div class="s"><div class="n">${nf(st.perdidas)}</div><div class="l">Pérdidas</div></div>
        <div class="s"><div class="n">${nf(st.asistencias || 0)}</div><div class="l">Asistencias</div></div>
        <div class="s"><div class="n">${nf(st.peces)}</div><div class="l">Peces</div></div>
      </div>
      <div class="efect"><div class="n">${st.efectividad == null ? "—" : nf(st.efectividad, 0) + " %"}</div>
        <div class="d"><strong style="color:var(--ink)">Efectividad</strong><br>${st.efectividad == null ? "Aparecerá con tu primera picada resuelta." : `${nf(st.capturas)} ${st.capturas === 1 ? "captura" : "capturas"} de ${nf(st.capturas + st.perdidas)} ${st.capturas + st.perdidas === 1 ? "picada resuelta" : "picadas resueltas"} · ${nf(st.peces)} ${st.peces === 1 ? "pez" : "peces"} en total`}</div></div>
      <div class="eff-bar${st.efectividad == null ? " vacio" : ""}" style="margin-top:12px"><span style="width:${st.efectividad ?? 0}%"></span></div>
      ${estado.equipos_activos ? `<button type="button" class="btn ghost block" id="btn-pedir" style="margin-top:14px"${estado.puede_pedir ? "" : " disabled"}>${ICONS.user}${estado.puede_pedir ? `Pedir una asistencia (${nf(estado.puede_pedir)})` : "Pedir una asistencia"}</button>
        ${estado.puede_pedir ? "" : `<p class="equipo-nota" style="text-align:center">Podrás pedirla en capturas de tus compañeros de equipo de los últimos 30 días.</p>`}` : ""}
    </div>
    ${estado.user.admin ? `<button type="button" class="card admin-acceso" data-ir="admin">${ICONS.user}<span><span class="t">Administración</span><br><span class="d">Usuarios, contadores, apodos y PIN</span></span><span class="flecha">›</span></button>` : ""}
    <div class="panel-foot">
      <span>${estado.puede_deshacer ? `<button type="button" class="link-btn" id="btn-deshacer">Deshacer la última picada</button>` : "¿Captura sin foto? Regístrala desde Bitácora."}</span>
      <button type="button" class="link-btn" id="btn-salir" style="color:var(--muted)">Cerrar sesión</button>
    </div>`;

  const accion = (id, fn) => { const el = $(id); if (el) el.addEventListener("click", fn); };
  accion("#salida-ini", () => llamar("/trips", { place: $("#salida-lugar").value.trim() }, "Salida empezada. ¡Suerte!", false));
  accion("#salida-fin", () => { if (confirm("¿Terminar la salida?" + (pend ? " La picada pendiente contará como pérdida." : ""))) llamar("/trips/end", {}, "Salida terminada", false); });
  accion("#btn-picada", picada);
  accion("#btn-perdida", () => llamar("/bites/lost", {}, "Apuntada como pérdida", true));
  accion("#btn-captura", () => $("#cam-input").click());
  accion("#btn-deshacer", deshacer);
  accion("#btn-salir", salir);
  accion("#btn-equipo", abrirEquipo);
  accion("#btn-pedir", abrirPedir);
  $$("[data-unirme]").forEach((b) => b.addEventListener("click", () => llamar("/equipo/responder", { grupo: b.dataset.unirme, unirme: true }, "Te has unido. ¡Salida empezada!", false)));
  $$("[data-novoy]").forEach((b) => b.addEventListener("click", () => llamar("/equipo/responder", { grupo: b.dataset.novoy, unirme: false }, "Invitación rechazada", false)));
  $$("[data-aceptar]").forEach((b) => b.addEventListener("click", () => { const [c, u] = b.dataset.aceptar.split("|"); llamar("/asistencias/responder", { catch_id: c, user_id: u, aceptar: true }, "Asistencia aceptada", false); }));
  $$("[data-rechazar]").forEach((b) => b.addEventListener("click", () => { const [c, u] = b.dataset.rechazar.split("|"); llamar("/asistencias/responder", { catch_id: c, user_id: u, aceptar: false }, "Asistencia rechazada", false); }));
  $("#cam-input").addEventListener("change", (e) => { const f = e.target.files && e.target.files[0]; e.target.value = ""; if (f) abrirCaptura(f); });
  arrancarReloj();
}

function arrancarReloj() {
  clearInterval(reloj);
  if (!estado || (!estado.pendiente && !estado.salida)) return;
  reloj = setInterval(() => {
    const ahora = Date.now() + desfase;
    const t = $("#pend-tiempo");
    if (estado.pendiente) {
      const queda = estado.pendiente.expires_at - ahora;
      if (queda <= 0) { clearInterval(reloj); cargarPanel(); return; } // caducó: pasa a pérdida
      if (t) t.textContent = mmss(queda);
    }
    const d = $("#salida-tiempo");
    if (d && estado.salida) d.textContent = duracion(ahora - estado.salida.started_at);
  }, 1000);
}

function aplicar(nuevo) {
  if (!nuevo || !nuevo.user) return;
  // el permiso de administrador llega con /api/me: se guarda en la sesión sin recargar nada
  const s = sesion();
  if (s && !!s.user.admin !== !!nuevo.user.admin) { setSesion({ ...s, user: { ...s.user, admin: !!nuevo.user.admin } }, { silencioso: true }); emit("admin", !!nuevo.user.admin); }
  estado = nuevo;
  desfase = (nuevo.ahora || Date.now()) - Date.now();
  pintarPanel();
  pintarBadge();
  emit("panel", estado);
}

async function llamar(path, body, okMsg, encolable) {
  try {
    const r = encolable ? await enviarOEncolar(path, body) : await api(path, { method: "POST", body });
    if (r.encolado) { toast("Sin cobertura: guardado en el móvil"); pintarPanel(); return; }
    aplicar(r);
    if (okMsg) toast(okMsg);
    emit("datos");
  } catch (err) { toast(mensaje(err), true); }
}

async function picada() {
  const btn = $("#btn-picada");
  btn.classList.remove("pop"); void btn.offsetWidth; btn.classList.add("pop");
  if (navigator.vibrate) navigator.vibrate(35);
  try {
    const r = await enviarOEncolar("/bites", {});
    if (r.encolado) {
      // sin cobertura: se refleja ya en pantalla y se enviará luego con su hora real
      if (estado && estado.stats) { estado.stats.picadas += 1; }
      toast("Picada guardada en el móvil (sin cobertura)");
      pintarPanel();
      return;
    }
    aplicar(r);
    toast("¡Picada! +1");
    emit("datos");
  } catch (err) { toast(mensaje(err), true); }
}

async function deshacer() {
  try {
    const r = await api("/bites/last", { method: "DELETE" });
    aplicar(r);
    toast(r.deshecho ? "Picada deshecha" : "Ya no se puede deshacer");
    emit("datos");
  } catch (err) { toast(mensaje(err), true); }
}

async function salir() {
  if (!confirm("¿Cerrar sesión en este dispositivo?")) return;
  try { await api("/auth/logout", { method: "POST" }); } catch {}
  setSesion(null);
}

function pintarBadge() {
  const b = $("#nav-panel-dot");
  if (b) b.hidden = !(estado && (estado.pendiente || estado.salida));
}

export async function cargarPanel() {
  if (!sesion()) { estado = null; pintarPanel(); pintarBadge(); return; }
  if (!estado) pintarPanel();
  await vaciarCola();
  try { aplicar(await api("/me")); }
  catch (err) {
    if (err.code === "sin_sesion") return; // setSesion(null) ya repinta
    if (!estado) $("#panel-body").innerHTML = `<div class="card"><div class="notice">${ICONS.warn}<span>${esc(mensaje(err))}</span></div><button type="button" class="btn ghost" id="panel-retry">Reintentar</button></div>`;
    const r = $("#panel-retry"); if (r) r.addEventListener("click", cargarPanel);
  }
}

/* ---------------- Captura rápida (cámara -> bitácora) ---------------- */

let fotoCaptura = null;
let capAsist = null;

async function abrirCaptura(file) {
  const bg = $("#sheet-captura");
  const msg = $("#cap-msg"), ia = $("#cap-ia");
  fotoCaptura = null;
  opcionesEspecie($("#cap-especie"));
  $("#cap-qty").value = 1;
  $("#cap-lugar").value = (estado && estado.salida && estado.salida.place) || lugarPorDefecto || "";
  capAsist.reset();
  capAsist.visible(!!(estado && estado.equipos_activos));
  $("#cap-foto").removeAttribute("src");
  msg.textContent = ""; msg.className = "form-msg";
  ia.className = "ai-result"; ia.textContent = "Preparando la foto…";
  $("#cap-guardar").disabled = true;
  bg.classList.add("show");
  try {
    fotoCaptura = await compressImage(file);
  } catch {
    ia.className = "ai-result err"; ia.textContent = "No se pudo procesar la foto. Vuelve a intentarlo.";
    return;
  }
  $("#cap-foto").src = fotoCaptura;
  $("#cap-guardar").disabled = false;
  // identificación automática: es una sugerencia, el usuario confirma la especie
  ia.textContent = "Identificando la especie con IA…";
  try {
    const r = await identificar(fotoCaptura);
    if (!bg.classList.contains("show")) return;
    if (r.id && SP_BY_ID[r.id]) {
      if (!$("#cap-especie").value) $("#cap-especie").value = r.id;
      ia.className = "ai-result ok"; ia.textContent = "Sugerencia de la IA: " + r.name + ". Revísala antes de guardar.";
    } else { ia.className = "ai-result"; ia.textContent = "La IA no la reconoce con seguridad. Elige la especie a mano."; }
  } catch {
    ia.className = "ai-result"; ia.textContent = "Sin identificación automática ahora mismo. Elige la especie a mano.";
  }
}

function cerrarCaptura() { $("#sheet-captura").classList.remove("show"); fotoCaptura = null; }

async function guardarCaptura(e) {
  e.preventDefault();
  const msg = $("#cap-msg"), btn = $("#cap-guardar");
  const species = $("#cap-especie").value;
  const quantity = parseInt($("#cap-qty").value, 10);
  if (!species) { msg.className = "form-msg err"; msg.textContent = "Elige la especie."; return; }
  if (!quantity || quantity < 1) { msg.className = "form-msg err"; msg.textContent = "La cantidad debe ser 1 o más."; return; }
  btn.disabled = true; msg.className = "form-msg"; msg.textContent = "Subiendo a la bitácora…";
  try {
    await saveCatch({ species, quantity, date: hoyLocal(), location: $("#cap-lugar").value.trim(), weather: "", bait: "", photos: fotoCaptura ? [fotoCaptura] : [], asistentes: capAsist.valor().asistentes, ...(capAsist.valor().trip_id ? { trip_id: capAsist.valor().trip_id } : {}) });
    cerrarCaptura();
    toast("¡Captura guardada! +1");
    if (navigator.vibrate) navigator.vibrate([30, 60, 30]);
    cargarPanel();
  } catch (err) {
    msg.className = "form-msg err";
    msg.textContent = err.code === "sin_conexion" ? "Sin cobertura. La foto sigue aquí: pulsa Guardar cuando tengas conexión." : mensaje(err);
    btn.disabled = false;
  }
}

/* ---------------- Equipo y asistencias ---------------- */

const nombreEspecie = (id) => (SP_BY_ID[id] ? SP_BY_ID[id].n : id);

function hoja(titulo, cuerpo, pie = "") {
  $("#lista-titulo").textContent = titulo;
  $("#lista-cuerpo").innerHTML = cuerpo;
  $("#lista-pie").innerHTML = pie;
  $("#sheet-lista").classList.add("show");
}
function cerrarHoja() { $("#sheet-lista").classList.remove("show"); }

async function abrirEquipo() {
  hoja("Tu equipo", `<div class="skeleton"><span class="spinner"></span>Cargando usuarios…</div>`);
  let usuarios = [];
  try { usuarios = (await api("/equipo/usuarios")).usuarios || []; }
  catch (err) { $("#lista-cuerpo").innerHTML = `<div class="notice">${ICONS.warn}<span>${esc(mensaje(err))}</span></div>`; return; }
  const actuales = new Set(((estado.salida && estado.salida.equipo && estado.salida.equipo.miembros) || []).map((m) => m.id));
  $("#lista-cuerpo").innerHTML = `<p class="equipo-nota" style="margin-top:0">Marca con quién has salido. Les llegará una invitación a su panel; al aceptarla se les cuenta la salida.</p>
    <div class="search" style="margin-bottom:10px"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>
      <input id="eq-buscar" type="search" placeholder="Buscar" autocomplete="off" style="padding:10px 12px 10px 42px;font-size:16px"></div>
    <div class="lista-personas">${usuarios.length ? usuarios.map((u) => `<label class="persona"><input type="checkbox" value="${esc(u.id)}"${actuales.has(u.id) ? " checked" : ""}><span>${esc(u.nick)}</span></label>`).join("")
      : `<p class="view-lead">Todavía no hay más usuarios registrados.</p>`}</div>`;
  $("#lista-pie").innerHTML = `<button type="button" class="btn ghost" data-cerrar>Cancelar</button><button type="button" class="btn teal block" id="eq-guardar">Guardar equipo</button>`;
  $("#eq-buscar").addEventListener("input", (e) => {
    const k = e.target.value.toLowerCase();
    $$(".persona", $("#lista-cuerpo")).forEach((l) => { l.hidden = !!k && !l.textContent.toLowerCase().includes(k); });
  });
  $("[data-cerrar]", $("#lista-pie")).addEventListener("click", cerrarHoja);
  $("#eq-guardar").addEventListener("click", async () => {
    const miembros = $$('.persona input:checked', $("#lista-cuerpo")).map((i) => i.value);
    try {
      const r = await api("/trips/equipo", { method: "PUT", body: { miembros } });
      aplicar(r); cerrarHoja();
      toast(miembros.length ? "Equipo guardado: les llega la invitación" : "Equipo vaciado");
    } catch (err) { toast(mensaje(err), true); }
  });
}

async function abrirPedir() {
  hoja("Pedir una asistencia", `<div class="skeleton"><span class="spinner"></span>Buscando capturas de tus compañeros…</div>`,
    `<button type="button" class="btn ghost block" data-cerrar>Cerrar</button>`);
  $("[data-cerrar]", $("#lista-pie")).addEventListener("click", cerrarHoja);
  let capturas = [];
  try { capturas = (await api("/asistencias/disponibles")).capturas || []; }
  catch (err) { $("#lista-cuerpo").innerHTML = `<div class="notice">${ICONS.warn}<span>${esc(mensaje(err))}</span></div>`; return; }
  const pintar = () => {
    $("#lista-cuerpo").innerHTML = capturas.length
      ? `<p class="equipo-nota" style="margin-top:0">Capturas de compañeros con los que saliste en los últimos 30 días. Quien la pescó tendrá que aceptarla.</p>
        <div class="list">${capturas.map((c, i) => `<div class="row">
          <span><span class="t">${esc(nombreEspecie(c.species))} ×${nf(c.quantity)}</span><span class="d" style="display:block">de ${esc(c.pescador)} · ${fmtDate(c.date)}${c.location ? " · " + esc(c.location) : ""}</span></span>
          <span><button type="button" class="btn teal" data-pedir="${i}">Pedir</button></span></div>`).join("")}</div>`
      : `<p class="view-lead">No hay capturas de compañeros de equipo en las que puedas pedir asistencia.</p>`;
    $$("[data-pedir]", $("#lista-cuerpo")).forEach((b) => b.addEventListener("click", async () => {
      const c = capturas[+b.dataset.pedir];
      b.disabled = true;
      try {
        const r = await api("/asistencias/pedir", { method: "POST", body: { catch_id: c.id } });
        aplicar(r); capturas = capturas.filter((x) => x !== c); pintar();
        toast(`Pedida a ${c.pescador}: tiene que aceptarla`);
      } catch (err) { b.disabled = false; toast(mensaje(err), true); }
    }));
  };
  pintar();
}

/* ---------------- Arranque ---------------- */

export async function initPanel() {
  $("#cap-cancelar").addEventListener("click", cerrarCaptura);
  initSelectorAsistencias();
  capAsist = crearSelectorAsistencias($("#cap-asist"), () => ({ fecha: hoyLocal() }));
  $("#sheet-lista").addEventListener("click", (e) => { if (e.target.id === "sheet-lista") cerrarHoja(); });
  $("#cap-form").addEventListener("submit", guardarCaptura);
  $("#cap-menos").addEventListener("click", () => { const i = $("#cap-qty"); i.value = Math.max(1, (parseInt(i.value, 10) || 1) - 1); });
  $("#cap-mas").addEventListener("click", () => { const i = $("#cap-qty"); i.value = Math.min(999, (parseInt(i.value, 10) || 0) + 1); });
  $("#sheet-captura").addEventListener("click", (e) => { if (e.target.id === "sheet-captura") cerrarCaptura(); });

  on("sesion", () => { estado = null; cargarPanel(); });
  on("estado", aplicar);                       // llega al vaciar la cola sin conexión
  on("cola", () => { if (sesion() && estado) pintarPanel(); });
  on("datos", () => { /* otras secciones cambian datos: se refresca al volver al panel */ });

  pintarPanel();
  cargarPanel();
  try { codigoRequerido = !!(await api("/auth/register")).codigo_requerido; if (!sesion() && modoAuth === "registro") pintarAuth(); } catch {}
}
