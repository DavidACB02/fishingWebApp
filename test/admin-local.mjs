// Prueba del panel de administración contra la app en local.
// Necesita una cuenta Admin con PIN 0000 y permiso de administrador en la base local.
//   node test/admin-local.mjs [http://127.0.0.1:8788]
import assert from "node:assert/strict";
const B = process.argv[2] || "http://127.0.0.1:8788";
const call = async (method, path, { body, token, headers } = {}) => {
  const res = await fetch(B + path, { method, headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: "Bearer " + token } : {}), ...(headers || {}) }, body: body ? JSON.stringify(body) : undefined });
  let data = null; try { data = await res.json(); } catch {}
  return { status: res.status, data };
};
const paso = (t) => console.log("  ✓ " + t);
const suf = Math.random().toString(36).slice(2, 6);

let r = await call("POST", "/api/auth/login", { body: { nick: "Admin", pin: "0000" } });
assert.equal(r.status, 200, "falta la cuenta Admin/0000 en local"); const adm = r.data.token;
r = await call("GET", "/api/me", { token: adm }); assert.equal(r.data.user.admin, true); paso("Admin es administrador (/api/me)");

r = await call("POST", "/api/auth/register", { body: { nick: "Pescador " + suf, pin: "1111" } }); const p = r.data;
r = await call("GET", "/api/me", { token: p.token }); assert.equal(r.data.user.admin, false);
r = await call("GET", "/api/admin/usuarios", { token: p.token }); assert.equal(r.status, 403);
r = await call("GET", "/api/admin/usuarios"); assert.equal(r.status, 403);
r = await call("PUT", "/api/admin/usuarios/" + p.user.id, { token: p.token, body: { pin: "0000" } }); assert.equal(r.status, 403); paso("un usuario normal no entra en administración");

// actividad real del pescador: 1 salida, 3 picadas, 1 captura
await call("POST", "/api/trips", { token: p.token, body: { place: "Iznájar" } });
await call("POST", "/api/bites", { token: p.token }); await call("POST", "/api/bites", { token: p.token }); await call("POST", "/api/bites", { token: p.token });
await call("POST", "/api/catches", { token: p.token, body: { species: "barbo", quantity: 2, date: "2026-10-17" } });

r = await call("GET", "/api/admin/usuarios", { token: adm }); assert.equal(r.status, 200);
let u = r.data.usuarios.find((x) => x.id === p.user.id);
assert.deepEqual([u.real.salidas, u.real.picadas, u.real.capturas, u.real.perdidas, u.real.peces], [1, 3, 1, 2, 2]);
assert.ok(!("pin_hash" in u) && !("pin_salt" in u)); paso("lista de usuarios con contadores reales, sin datos del PIN");

r = await call("PUT", "/api/admin/usuarios/" + p.user.id, { token: adm, body: { totales: { capturas: 10, picadas: 12, salidas: 4, perdidas: 2, peces: 30 } } });
assert.equal(r.status, 200); assert.deepEqual(r.data.cambios.totales.capturas, { antes: 1, ahora: 10 });
r = await call("GET", "/api/admin/usuarios", { token: adm }); u = r.data.usuarios.find((x) => x.id === p.user.id);
assert.deepEqual([u.total.capturas, u.ajustes.capturas, u.real.capturas], [10, 9, 1]); paso("totales cambiados: se guarda el ajuste y los datos reales siguen intactos");
r = await call("GET", "/api/leaderboard"); let l = r.data.usuarios.find((x) => x.id === p.user.id);
assert.deepEqual([l.capturas, l.picadas, l.salidas, l.perdidas, l.peces, l.efectividad], [10, 12, 4, 2, 30, 83.3]);
assert.ok(!("ajuste_capturas" in l)); paso("el ranking «Siempre» refleja los totales y la efectividad recalculada");
r = await call("GET", "/api/leaderboard?periodo=mes"); l = r.data.usuarios.find((x) => x.id === p.user.id);
assert.equal(l.capturas, 1); paso("el ranking del mes usa solo los datos reales");
r = await call("GET", "/api/me", { token: p.token }); assert.equal(r.data.stats.capturas, 10); paso("su panel muestra los totales ajustados");
r = await call("PUT", "/api/admin/usuarios/" + p.user.id, { token: adm, body: { totales: { capturas: -1 } } }); assert.equal(r.data.error, "total_invalido");

r = await call("PUT", "/api/admin/usuarios/" + p.user.id, { token: adm, body: { nick: "Admin" } }); assert.equal(r.status, 409);
r = await call("PUT", "/api/admin/usuarios/" + p.user.id, { token: adm, body: { nick: "Pescadora " + suf } }); assert.equal(r.status, 200); paso("cambio de apodo (y rechazo de uno ocupado)");

r = await call("PUT", "/api/admin/usuarios/" + p.user.id, { token: adm, body: { pin: "12" } }); assert.equal(r.data.error, "pin_invalido");
r = await call("PUT", "/api/admin/usuarios/" + p.user.id, { token: adm, body: { pin: "9090" } }); assert.equal(r.status, 200);
r = await call("GET", "/api/me", { token: p.token }); assert.equal(r.status, 401); paso("nuevo PIN: sus sesiones se cierran");
r = await call("POST", "/api/auth/login", { body: { nick: "Pescadora " + suf, pin: "1111" } }); assert.equal(r.status, 401);
r = await call("POST", "/api/auth/login", { body: { nick: "Pescadora " + suf, pin: "9090" } }); assert.equal(r.status, 200); const p2 = r.data.token; paso("entra con el PIN nuevo y no con el viejo");

for (let i = 0; i < 5; i++) await call("POST", "/api/auth/login", { body: { nick: "Pescadora " + suf, pin: "0000" } });
r = await call("POST", "/api/auth/login", { body: { nick: "Pescadora " + suf, pin: "9090" } }); assert.equal(r.status, 429);
r = await call("PUT", "/api/admin/usuarios/" + p.user.id, { token: adm, body: { desbloquear: true } }); assert.equal(r.status, 200);
r = await call("POST", "/api/auth/login", { body: { nick: "Pescadora " + suf, pin: "9090" } }); assert.equal(r.status, 200); paso("desbloqueo tras 5 PIN incorrectos");

r = await call("PUT", "/api/admin/usuarios/" + p.user.id, { token: adm, body: { admin: true } }); assert.equal(r.status, 200);
r = await call("GET", "/api/admin/usuarios", { token: p2 }); assert.equal(r.status, 200);
r = await call("PUT", "/api/admin/usuarios/" + p.user.id, { token: adm, body: { admin: false } });
r = await call("GET", "/api/admin/usuarios", { token: p2 }); assert.equal(r.status, 403); paso("dar y quitar el permiso de administrador");
const yo = (await call("GET", "/api/me", { token: adm })).data.user.id;
r = await call("PUT", "/api/admin/usuarios/" + yo, { token: adm, body: { admin: false } }); assert.equal(r.data.error, "no_quitarte_admin");
r = await call("DELETE", "/api/admin/usuarios/" + yo, { token: adm }); assert.equal(r.data.error, "no_borrarte"); paso("no puede quitarse el permiso ni borrarse a sí mismo");

// el admin corrige una captura ajena
const cap = (await call("POST", "/api/catches", { token: p2, body: { species: "carpa", quantity: 1, date: "2026-10-17", owner_token: "tok-p" } })).data.catch;
r = await call("PUT", "/api/catches/" + cap._id, { token: adm, body: { species: "carpa", quantity: 3, date: "2026-10-17" } }); assert.equal(r.status, 200); assert.equal(r.data.catch.quantity, 3);
paso("el administrador puede corregir capturas de otros");

r = await call("DELETE", "/api/admin/usuarios/" + p.user.id + "?capturas=anonimas", { token: adm }); assert.equal(r.status, 200);
r = await call("POST", "/api/auth/login", { body: { nick: "Pescadora " + suf, pin: "9090" } }); assert.equal(r.status, 401);
r = await call("GET", "/api/catches"); const c = r.data.catches.find((x) => x._id === cap._id); assert.ok(c && c.author === null); paso("borrar usuario dejando sus capturas como anónimas");
await call("DELETE", "/api/catches/" + cap._id, { token: adm });

r = await call("GET", "/api/admin/registro", { token: adm });
const acc = r.data.registro.map((x) => x.accion);
assert.ok(acc.includes("borrar_usuario") && acc.includes("editar_usuario") && acc.includes("editar_captura"));
assert.ok(!JSON.stringify(r.data).includes("9090")); paso("todo queda en el registro de cambios (sin ningún PIN)");
console.log("\nTodo correcto.");
