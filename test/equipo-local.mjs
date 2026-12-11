// Prueba de equipos de salida y asistencias contra la app en local (con migracion-4 aplicada).
//   node test/equipo-local.mjs [http://127.0.0.1:8788]
import assert from "node:assert/strict";
const B = process.argv[2] || "http://127.0.0.1:8788";
const call = async (method, path, { body, token } = {}) => {
  const res = await fetch(B + path, { method, headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: "Bearer " + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let data = null; try { data = await res.json(); } catch {}
  return { status: res.status, data };
};
const paso = (t) => console.log("  ✓ " + t);
const suf = Math.random().toString(36).slice(2, 6);
const alta = async (n) => (await call("POST", "/api/auth/register", { body: { nick: n + " " + suf, pin: "1234" } })).data;
const ana = await alta("Ana"), beto = await alta("Beto"), carla = await alta("Carla"), dani = await alta("Dani");

let r = await call("GET", "/api/equipo/usuarios", { token: ana.token });
assert.ok(r.data.usuarios.some((u) => u.id === beto.user.id) && !r.data.usuarios.some((u) => u.id === ana.user.id)); paso("lista de usuarios para elegir equipo (sin uno mismo)");

r = await call("PUT", "/api/trips/equipo", { token: ana.token, body: { miembros: [beto.user.id] } }); assert.equal(r.data.error, "sin_salida");
await call("POST", "/api/trips", { token: ana.token, body: { place: "Embalse de Iznájar" } });
r = await call("PUT", "/api/trips/equipo", { token: ana.token, body: { miembros: [beto.user.id, carla.user.id, "no-existe"] } });
assert.equal(r.status, 200); assert.deepEqual(r.data.salida.equipo.miembros.map((m) => m.estado).sort(), ["invitado", "invitado"]);
assert.equal(r.data.salida.equipo.soy_anfitrion, true); paso("Ana empieza salida y elige equipo (Beto y Carla invitados)");

r = await call("GET", "/api/me", { token: beto.token }); assert.equal(r.data.invitaciones.length, 1); assert.equal(r.data.invitaciones[0].anfitrion, "Ana " + suf);
r = await call("POST", "/api/equipo/responder", { token: beto.token, body: { grupo: r.data.invitaciones[0].group_id, unirme: true } });
assert.equal(r.data.salida.place, "Embalse de Iznájar"); assert.equal(r.data.stats.salidas, 1); assert.equal(r.data.salida.equipo.anfitrion.nick, "Ana " + suf);
assert.equal(r.data.invitaciones.length, 0); paso("Beto acepta: empieza su salida en el mismo sitio (+1 salida)");
const grupo = r.data.salida.group_id;
r = await call("POST", "/api/equipo/responder", { token: carla.token, body: { grupo, unirme: false } });
assert.equal(r.data.salida, null); assert.equal(r.data.stats.salidas, 0); paso("Carla rechaza: no se le cuenta salida");
r = await call("GET", "/api/me", { token: ana.token });
assert.deepEqual(r.data.salida.equipo.miembros.map((m) => m.nick + ":" + m.estado), ["Beto " + suf + ":unido"]); paso("Ana ve a Beto unido y a Carla fuera");

// Ana pesca con ayuda de Beto (y trata de colar a Dani, que no es del equipo)
r = await call("POST", "/api/catches", { token: ana.token, body: { species: "black-bass", quantity: 1, date: "2026-10-17", asistentes: [beto.user.id, dani.user.id] } });
assert.deepEqual(r.data.catch.asistentes, ["Beto " + suf]); const c1 = r.data.catch;
r = await call("GET", "/api/me", { token: beto.token }); assert.equal(r.data.stats.asistencias, 1); paso("la asistencia que marca quien pesca cuenta al momento (y solo para el equipo)");
r = await call("GET", "/api/me", { token: dani.token }); assert.equal(r.data.stats.asistencias, 0);

// Beto pesca sin marcar a nadie; Ana pide la asistencia después y Beto la acepta
r = await call("POST", "/api/catches", { token: beto.token, body: { species: "carpa", quantity: 2, date: "2026-10-17" } }); const c2 = r.data.catch;
r = await call("GET", "/api/asistencias/disponibles", { token: ana.token }); assert.ok(r.data.capturas.some((c) => c.id === c2._id)); assert.ok(!r.data.capturas.some((c) => c.id === c1._id));
r = await call("GET", "/api/asistencias/disponibles", { token: dani.token }); assert.equal(r.data.capturas.length, 0);
r = await call("POST", "/api/asistencias/pedir", { token: dani.token, body: { catch_id: c2._id } }); assert.equal(r.data.error, "no_puedes_pedirla"); paso("solo los del equipo pueden pedir asistencia");
r = await call("POST", "/api/asistencias/pedir", { token: ana.token, body: { catch_id: c2._id } }); assert.equal(r.status, 200);
r = await call("POST", "/api/asistencias/pedir", { token: ana.token, body: { catch_id: c2._id } }); assert.equal(r.data.error, "no_puedes_pedirla");
r = await call("GET", "/api/me", { token: beto.token }); assert.equal(r.data.solicitudes.length, 1); assert.equal(r.data.solicitudes[0].nick, "Ana " + suf);
r = await call("GET", "/api/me", { token: ana.token }); assert.equal(r.data.stats.asistencias, 0); paso("Ana pide la asistencia a posteriori: queda pendiente de Beto");
r = await call("POST", "/api/asistencias/responder", { token: ana.token, body: { catch_id: c2._id, user_id: ana.user.id, aceptar: true } }); assert.equal(r.data.error, "solicitud_no_valida");
r = await call("POST", "/api/asistencias/responder", { token: beto.token, body: { catch_id: c2._id, user_id: ana.user.id, aceptar: true } }); assert.equal(r.data.solicitudes.length, 0);
r = await call("GET", "/api/me", { token: ana.token }); assert.equal(r.data.stats.asistencias, 1); paso("Beto la acepta y cuenta (nadie más puede aceptarla)");
r = await call("GET", "/api/catches"); assert.deepEqual(r.data.catches.find((c) => c._id === c2._id).asistentes, ["Ana " + suf]); paso("la bitácora muestra quién ayudó");

// Carla rechazó, pero el anfitrión puede volver a invitarla
r = await call("PUT", "/api/trips/equipo", { token: ana.token, body: { miembros: [beto.user.id, carla.user.id] } });
r = await call("GET", "/api/me", { token: carla.token }); assert.equal(r.data.invitaciones.length, 1); paso("volver a invitar a quien había rechazado");
r = await call("PUT", "/api/trips/equipo", { token: beto.token, body: { miembros: [dani.user.id] } }); assert.equal(r.data.error, "solo_anfitrion"); paso("solo el anfitrión cambia el equipo");

r = await call("GET", "/api/leaderboard"); const la = r.data.usuarios.find((u) => u.id === ana.user.id); assert.equal(la.asistencias, 1); paso("asistencias en el ranking");

// borrar una captura quita sus asistencias
await call("DELETE", "/api/catches/" + c1._id, { token: ana.token });
r = await call("GET", "/api/me", { token: beto.token }); assert.equal(r.data.stats.asistencias, 0); paso("si se borra la captura, desaparece su asistencia");

// al terminar el anfitrión, las invitaciones pendientes caducan
await call("POST", "/api/trips/end", { token: ana.token });
r = await call("GET", "/api/me", { token: carla.token }); assert.equal(r.data.invitaciones.length, 0); paso("al terminar la salida del anfitrión, la invitación desaparece");
r = await call("GET", "/api/me", { token: beto.token }); assert.ok(r.data.salida); paso("la salida de Beto sigue hasta que él la termine");
console.log("\nTodo correcto.");

// ---- «Dar asistencias» desde la bitácora, con la salida ya terminada
{
  const s2 = Math.random().toString(36).slice(2, 6);
  const alta2 = async (n) => (await call("POST", "/api/auth/register", { body: { nick: n + " " + s2, pin: "1234" } })).data;
  const eva = await alta2("Eva"), fran = await alta2("Fran"), gil = await alta2("Gil");
  await call("POST", "/api/trips", { token: eva.token, body: { place: "Río Genil" } });
  await call("PUT", "/api/trips/equipo", { token: eva.token, body: { miembros: [fran.user.id] } });
  await call("POST", "/api/trips/end", { token: eva.token });
  const hoy = new Date(); const ini = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate()).getTime();
  let q = await call("GET", `/api/equipo/para-captura?ini=${ini}&fin=${ini + 86400000}`, { token: eva.token });
  assert.equal(q.data.salida.place, "Río Genil");
  assert.equal(q.data.usuarios.find((u) => u.id === fran.user.id).en_equipo, true);
  assert.equal(q.data.usuarios.find((u) => u.id === gil.user.id).en_equipo, false);
  assert.ok(!q.data.usuarios.some((u) => u.id === eva.user.id)); paso("ventana de asistencias: todos los usuarios, marcando quién estaba en el equipo de la salida de ese día");
  q = await call("GET", `/api/equipo/para-captura?ini=${ini - 86400000 * 3}&fin=${ini - 86400000 * 2}`, { token: eva.token });
  assert.equal(q.data.salida, null); paso("otro día sin salida: nadie seleccionable");
  const tripId = (await call("GET", `/api/equipo/para-captura?ini=${ini}&fin=${ini + 86400000}`, { token: eva.token })).data.salida.id;
  let c = await call("POST", "/api/catches", { token: eva.token, body: { species: "barbo", quantity: 1, date: "2026-10-18", trip_id: tripId, asistentes: [fran.user.id, gil.user.id] } });
  assert.deepEqual(c.data.catch.asistentes, ["Fran " + s2]); const cid = c.data.catch._id; paso("captura de una salida ya terminada con su asistente (Gil, fuera del equipo, se descarta)");
  q = await call("GET", `/api/equipo/para-captura?catch_id=${cid}`, { token: eva.token }); assert.deepEqual(q.data.elegidos, [fran.user.id]);
  q = await call("GET", `/api/equipo/para-captura?catch_id=${cid}`, { token: gil.token }); assert.equal(q.status, 403);
  let e = await call("PUT", "/api/catches/" + cid, { token: eva.token, body: { species: "barbo", quantity: 1, date: "2026-10-18", asistentes: [] } });
  assert.deepEqual(e.data.catch.asistentes, []);
  e = await call("PUT", "/api/catches/" + cid, { token: eva.token, body: { species: "barbo", quantity: 2, date: "2026-10-18", asistentes: [fran.user.id] } });
  assert.deepEqual(e.data.catch.asistentes, ["Fran " + s2]);
  e = await call("PUT", "/api/catches/" + cid, { token: eva.token, body: { species: "barbo", quantity: 3, date: "2026-10-18" } });
  assert.deepEqual(e.data.catch.asistentes, ["Fran " + s2]); paso("al editar la captura se pueden quitar o dar asistencias (y si no se tocan, se mantienen)");
  console.log("\nTodo correcto (Dar asistencias).");
}
