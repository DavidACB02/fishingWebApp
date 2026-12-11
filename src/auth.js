// Usuarios con apodo + PIN y sesiones por token.
// - El PIN nunca se guarda: se guarda su hash PBKDF2-SHA256 con sal por usuario.
// - El token de sesión vive en el navegador; en la base de datos solo está su SHA-256.

const enc = new TextEncoder();
const PBKDF2_ITER = 100000;
export const MAX_FALLOS = 5;
export const BLOQUEO_MS = 10 * 60 * 1000;

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

export function randomHex(bytes = 32) {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return hex(a);
}

export async function sha256Hex(text) {
  return hex(await crypto.subtle.digest("SHA-256", enc.encode(text)));
}

export async function hashPin(pin, saltHex) {
  const key = await crypto.subtle.importKey("raw", enc.encode(pin), "PBKDF2", false, ["deriveBits"]);
  const salt = Uint8Array.from(saltHex.match(/../g).map((h) => parseInt(h, 16)));
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: PBKDF2_ITER }, key, 256);
  return hex(bits);
}

// comparación en tiempo constante
export function sameHex(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export function limpiarApodo(raw) {
  const nick = String(raw || "").replace(/\s+/g, " ").trim();
  if (nick.length < 3 || nick.length > 20) return null;
  if (!/^[\p{L}\p{N} ._-]+$/u.test(nick)) return null;
  return nick;
}
// clave única: sin mayúsculas ni acentos, para que "Javi" y "jáví" no convivan
export const claveApodo = (nick) => nick.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export const pinValido = (pin) => typeof pin === "string" && /^\d{4,8}$/.test(pin);

export async function crearSesion(env, userId) {
  const token = randomHex(32);
  await env.DB.prepare("INSERT INTO sessions (token_hash, user_id, created_at) VALUES (?, ?, ?)")
    .bind(await sha256Hex(token), userId, Date.now()).run();
  return token;
}

export function tokenDe(request) {
  const h = request.headers.get("Authorization") || "";
  const m = /^Bearer\s+([0-9a-f]{64})$/i.exec(h);
  return m ? m[1].toLowerCase() : null;
}

// Usuario de la sesión, o null si no hay sesión válida.
export async function usuarioDe(request, env) {
  const token = tokenDe(request);
  if (!token) return null;
  const hash = await sha256Hex(token);
  let row;
  try {
    row = await env.DB.prepare(
      "SELECT u.id, u.nick, u.is_admin FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?"
    ).bind(hash).first();
  } catch {
    // sin la migración 3 todavía: nadie es administrador
    row = await env.DB.prepare(
      "SELECT u.id, u.nick FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?"
    ).bind(hash).first();
  }
  if (!row) return null;
  return { id: row.id, nick: row.nick, admin: row.is_admin === 1 };
}

// Para los endpoints de administración: el usuario de la sesión solo si es administrador
export async function adminDe(request, env) {
  const u = await usuarioDe(request, env);
  return u && u.admin ? u : null;
}
