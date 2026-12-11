/* Núcleo compartido: sesión, llamadas a la API, avisos y cola sin conexión. */

export const API = "/api";
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
}

// localStorage puede no estar disponible (modo privado, datos bloqueados): nunca debe romper la app
export const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} },
  json(k, def = null) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : def; } catch { return def; } },
};

/* Identidad anónima por navegador (id público + token secreto) — igual que en la bitácora original */
export const OWNER = (() => {
  let id = store.get("bp_owner_id"), tok = store.get("bp_owner_token");
  if (!id) { id = "u-" + Math.random().toString(36).slice(2, 10); store.set("bp_owner_id", id); }
  if (!tok) { tok = crypto.randomUUID ? crypto.randomUUID() : Date.now() + "-" + Math.random().toString(36).slice(2); store.set("bp_owner_token", tok); }
  return { id, tok };
})();

/* ---------- Eventos entre secciones ---------- */
const bus = new EventTarget();
export const on = (name, fn) => bus.addEventListener(name, (e) => fn(e.detail));
export const emit = (name, detail) => bus.dispatchEvent(new CustomEvent(name, { detail }));

/* ---------- Sesión (apodo + PIN) ---------- */
let _sesion = store.json("fx_sesion"); // { token, user:{id,nick} }
export const sesion = () => _sesion;
export function setSesion(s, { silencioso = false } = {}) {
  _sesion = s || null;
  if (s) store.set("fx_sesion", JSON.stringify(s)); else store.del("fx_sesion");
  if (!silencioso) emit("sesion", _sesion);
}

/* ---------- API ---------- */
export class ApiError extends Error {
  constructor(code, status, data) { super(code); this.code = code; this.status = status; this.data = data || {}; }
}

export async function api(path, { method = "GET", body, headers = {} } = {}) {
  const h = { ...headers };
  if (body !== undefined) h["Content-Type"] = "application/json";
  if (_sesion) h["Authorization"] = "Bearer " + _sesion.token;
  let res;
  try {
    res = await fetch(API + path, { method, headers: h, body: body !== undefined ? JSON.stringify(body) : undefined });
  } catch {
    throw new ApiError("sin_conexion", 0);
  }
  let data = null;
  try { data = await res.json(); } catch {}
  if (!res.ok) {
    // la sesión ya no vale (se cerró en el servidor): se limpia para volver a pedir el PIN
    if (res.status === 401 && data && data.error === "sin_sesion" && _sesion) setSesion(null);
    throw new ApiError((data && data.error) || "HTTP " + res.status, res.status, data);
  }
  return data;
}

/* ---------- Cola sin conexión ----------
   En el pantano muchas veces no hay cobertura. Las picadas y los «se escapó» que no se
   pueden enviar se guardan aquí con su hora y se mandan en cuanto vuelve la conexión. */
const COLA = "fx_cola";
export const cola = () => store.json(COLA, []);
const guardarCola = (c) => { store.set(COLA, JSON.stringify(c)); emit("cola", c.length); };

export async function enviarOEncolar(path, body = {}) {
  const item = { path, body: { ...body, at: Date.now() }, user: _sesion && _sesion.user.id };
  if (cola().length) { guardarCola([...cola(), item]); vaciarCola(); return { encolado: true }; }
  try { return await api(path, { method: "POST", body: item.body }); }
  catch (err) {
    if (err.code !== "sin_conexion") throw err;
    guardarCola([...cola(), item]);
    return { encolado: true };
  }
}

let vaciando = false;
export async function vaciarCola() {
  if (vaciando || !_sesion) return;
  vaciando = true;
  let ultimo = null;
  try {
    let c = cola();
    while (c.length) {
      const item = c[0];
      if (item.user && item.user !== _sesion.user.id) { c = c.slice(1); guardarCola(c); continue; } // era de otro usuario
      try { ultimo = await api(item.path, { method: "POST", body: item.body }); }
      catch (err) { if (err.code === "sin_conexion") break; /* otro error: se descarta para no atascar la cola */ }
      c = cola().slice(1); guardarCola(c);
    }
  } finally { vaciando = false; }
  if (ultimo) emit("estado", ultimo);
}
window.addEventListener("online", vaciarCola);

/* ---------- Avisos ---------- */
let toastTimer = null;
export function toast(msg, isError = false) {
  const el = $("#toast");
  if (!el) return;
  el.textContent = msg;
  el.className = "toast show" + (isError ? " err" : "");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = "toast" + (isError ? " err" : ""); }, isError ? 4200 : 2600);
}

export const MENSAJES = {
  sin_conexion: "Sin conexión. Inténtalo cuando tengas cobertura.",
  sin_sesion: "Tu sesión ha caducado. Vuelve a entrar con tu PIN.",
  credenciales: "Apodo o PIN incorrectos.",
  bloqueado: "Demasiados intentos. Espera unos minutos y prueba otra vez.",
  apodo_invalido: "El apodo debe tener entre 3 y 20 caracteres (letras, números, espacios, . _ -).",
  apodo_en_uso: "Ese apodo ya está cogido. Si es tuyo, entra con tu PIN.",
  pin_invalido: "El PIN debe tener entre 4 y 8 números.",
  codigo_incorrecto: "El código de grupo no es correcto.",
  not_owner: "Solo quien subió esta captura puede cambiarla.",
  solo_admin: "Tu cuenta no tiene permiso de administrador.",
  equipos_no_activos: "Los equipos aún no están activados (falta la migración 4).",
  sin_salida: "Empieza una salida para formar equipo.",
  solo_anfitrion: "Solo quien empezó la salida puede cambiar el equipo.",
  invitacion_no_valida: "Esa invitación ya no está disponible.",
  no_puedes_pedirla: "No puedes pedir asistencia en esa captura.",
  solicitud_no_valida: "Esa petición ya no está pendiente.",
  photo_too_large: "La foto pesa demasiado.",
  missing_fields: "Rellena especie, cantidad y fecha.",
};
export const mensaje = (err) => MENSAJES[err && err.code] || "No se pudo completar. Inténtalo de nuevo.";

/* ---------- Formato ---------- */
export const nf = (v, dec = 0) => v == null || Number.isNaN(v) ? "—" : Number(v).toLocaleString("es-ES", { minimumFractionDigits: dec, maximumFractionDigits: dec });
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
export function fmtDate(iso) {
  if (!iso) return "—";
  const [y, m, d] = String(iso).slice(0, 10).split("-").map(Number);
  if (!y) return esc(iso);
  return `${d} ${MESES[(m || 1) - 1]} ${y}`;
}
// fecha local de hoy (YYYY-MM-DD); toISOString daría la de UTC y de madrugada marcaría el día anterior
export function hoyLocal(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
