// Prueba de extremo a extremo contra la app en local (necesita `npm run dev` + mock de fuentes).
//   node test/api-local.mjs [http://127.0.0.1:8788]
import assert from "node:assert/strict";
const B = process.argv[2] || "http://127.0.0.1:8788";
const call = async (method, path, { body, token, headers } = {}) => {
  const res = await fetch(B + path, {
    method,
    headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: "Bearer " + token } : {}), ...(headers || {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null; try { data = await res.json(); } catch {}
  return { status: res.status, data };
};
const paso = (t) => console.log("  ✓ " + t);
const suf = Math.random().toString(36).slice(2, 7);
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

console.log("Usuarios");
let r = await call("POST", "/api/auth/register", { body: { nick: "ab", pin: "1234" } }); assert.equal(r.data.error, "apodo_invalido");
r = await call("POST", "/api/auth/register", { body: { nick: "Pepe " + suf, pin: "12" } }); assert.equal(r.data.error, "pin_invalido");
r = await call("POST", "/api/auth/register", { body: { nick: "Pepe " + suf, pin: "1234" } }); assert.equal(r.status, 201);
const pepe = r.data; assert.match(pepe.token, /^[0-9a-f]{64}$/); paso("registro");
r = await call("POST", "/api/auth/register", { body: { nick: "PÉPE " + suf, pin: "9999" } }); assert.equal(r.status, 409); paso("apodo duplicado (sin mayúsculas ni acentos) rechazado");
r = await call("POST", "/api/auth/login", { body: { nick: "pepe " + suf, pin: "0000" } }); assert.equal(r.status, 401); assert.equal(r.data.intentos_restantes, 4);
r = await call("POST", "/api/auth/login", { body: { nick: "pepe " + suf, pin: "1234" } }); assert.equal(r.status, 200); const pepe2 = r.data.token; paso("login desde otro dispositivo");
r = await call("GET", "/api/me"); assert.equal(r.status, 401);
r = await call("GET", "/api/me", { token: "f".repeat(64) }); assert.equal(r.status, 401); paso("sin sesión -> 401");
r = await call("POST", "/api/auth/register", { body: { nick: "Lola " + suf, pin: "4321" } }); const lola = r.data;

console.log("Panel: salida, picadas, pérdidas y capturas");
r = await call("POST", "/api/trips", { token: pepe.token, body: { place: "Embalse de Iznájar" } }); assert.equal(r.status, 201);
assert.equal(r.data.salida.place, "Embalse de Iznájar"); assert.equal(r.data.stats.salidas, 1); paso("salida empezada");
r = await call("POST", "/api/bites", { token: pepe.token }); assert.equal(r.data.stats.picadas, 1); assert.ok(r.data.pendiente); assert.equal(r.data.stats.perdidas, 0); paso("picada 1 pendiente");
r = await call("POST", "/api/bites", { token: pepe.token }); assert.equal(r.data.stats.picadas, 2); assert.equal(r.data.stats.perdidas, 1); paso("picada 2: la 1 pasa a pérdida");
r = await call("POST", "/api/catches", { token: pepe.token, body: { species: "black-bass", quantity: 1, date: "2026-10-07", photos: [PNG], owner_id: "u-pepe", owner_token: "tok-pepe" } });
assert.equal(r.status, 201); const cap = r.data.catch; assert.equal(cap.author, "Pepe " + suf); assert.equal(cap.photos.length, 1); paso("captura con foto y autor");
r = await call("GET", "/api/me", { token: pepe.token });
assert.deepEqual([r.data.stats.picadas, r.data.stats.capturas, r.data.stats.perdidas, r.data.stats.pendientes], [2, 1, 1, 0]); assert.equal(r.data.pendiente, null);
assert.equal(r.data.stats.efectividad, 50); paso("la captura resuelve la picada 2 · efectividad 50 %");
r = await call("POST", "/api/catches", { token: pepe.token, body: { species: "lucio", quantity: 3, date: "2026-10-07" } }); const cap2 = r.data.catch;
r = await call("GET", "/api/me", { token: pepe.token });
assert.deepEqual([r.data.stats.picadas, r.data.stats.capturas, r.data.stats.perdidas, r.data.stats.peces, r.data.stats.especies], [3, 2, 1, 4, 2]); paso("captura sin picada previa crea su picada (nunca más capturas que picadas)");
r = await call("POST", "/api/bites", { token: pepe.token }); r = await call("POST", "/api/bites/lost", { token: pepe.token });
assert.deepEqual([r.data.stats.picadas, r.data.stats.perdidas], [4, 2]); assert.equal(r.data.pendiente, null); paso("«se escapó» suma pérdida");
r = await call("POST", "/api/bites", { token: pepe.token }); assert.equal(r.data.puede_deshacer, true);
r = await call("DELETE", "/api/bites/last", { token: pepe.token }); assert.equal(r.data.deshecho, true); assert.equal(r.data.stats.picadas, 4); paso("deshacer picada");
r = await call("POST", "/api/bites", { token: pepe.token });
r = await call("POST", "/api/trips/end", { token: pepe.token }); assert.equal(r.data.salida, null); assert.deepEqual([r.data.stats.picadas, r.data.stats.perdidas], [5, 3]); paso("terminar salida: la picada pendiente pasa a pérdida");

console.log("Autoría de las capturas");
r = await call("GET", "/api/photos/" + cap.photos[0].split("/").pop()); assert.equal(r.status, 200); paso("foto servida desde R2");
r = await call("DELETE", "/api/catches/" + cap._id, { token: lola.token }); assert.equal(r.status, 403);
r = await call("PUT", "/api/catches/" + cap._id, { token: lola.token, body: { species: "siluro", quantity: 9, date: "2026-10-07" } }); assert.equal(r.status, 403); paso("otro usuario no puede editar ni borrar");
r = await call("DELETE", "/api/catches/" + cap._id); assert.equal(r.status, 403); paso("anónimo tampoco");
r = await call("PUT", "/api/catches/" + cap._id, { token: pepe2, body: { species: "black-bass", quantity: 2, date: "2026-10-06", location: "Cola del embalse" } });
assert.equal(r.status, 200); assert.equal(r.data.catch.quantity, 2); assert.equal(r.data.catch.author, "Pepe " + suf); paso("el autor edita desde otro dispositivo (por sesión)");
r = await call("DELETE", "/api/catches/" + cap2._id, { headers: { "X-Owner-Token": "nope" } }); assert.equal(r.status, 403);
r = await call("DELETE", "/api/catches/" + cap._id, { headers: { "X-Owner-Token": "tok-pepe" } }); assert.equal(r.status, 200); paso("el autor borra con el token del navegador");
r = await call("GET", "/api/me", { token: pepe.token }); assert.deepEqual([r.data.stats.picadas, r.data.stats.capturas], [4, 1]); paso("borrar la captura quita su picada del ranking");
r = await call("POST", "/api/catches", { body: { species: "barbo", quantity: 1, date: "2026-10-07", owner_id: "u-anon", owner_token: "tok-anon" } }); assert.equal(r.data.catch.author, null); const anon = r.data.catch;
r = await call("DELETE", "/api/catches/" + anon._id, { headers: { "X-Owner-Token": "tok-anon" } }); assert.equal(r.status, 200); paso("captura anónima como hasta ahora");
r = await call("POST", "/api/catches", { body: { species: "barbo", quantity: 1, date: "2026-10-07", photos: ["data:text/html;base64,PGI+"] } }); assert.equal(r.data.catch.photos.length, 0);
await call("DELETE", "/api/catches/" + r.data.catch._id); paso("un adjunto que no es imagen se descarta");

console.log("Ranking");
r = await call("GET", "/api/leaderboard"); const yo = r.data.usuarios.find((u) => u.nick === "Pepe " + suf);
assert.deepEqual([yo.salidas, yo.picadas, yo.capturas, yo.perdidas, yo.efectividad], [1, 4, 1, 3, 25]);
assert.ok(r.data.usuarios.find((u) => u.nick === "Lola " + suf)); assert.ok(!("pin_hash" in yo)); paso("clasificación con todos los contadores");
r = await call("GET", "/api/leaderboard?periodo=mes"); assert.equal(r.data.usuarios.find((u) => u.nick === "Pepe " + suf).picadas, 4); paso("filtro por mes");

console.log("Embalses y ríos (SAIH simulado con páginas reales)");
r = await call("GET", "/api/hydro/catalogo"); assert.ok(r.data.items.length > 100); paso(`catálogo: ${r.data.items.length} embalses y ríos`);
r = await call("GET", "/api/hydro/sitio?tipo=embalse&id=E48"); assert.equal(r.data.nombre, "Iznájar"); assert.equal(r.data.suelta.estado, "soltando"); assert.equal(r.data.desactualizado, false); paso("embalse de Iznájar");
r = await call("GET", "/api/hydro/sitio?tipo=rio&id=genil"); assert.ok(r.data.puntos.length >= 8); assert.ok(r.data.embalses.some((e) => e.id === "E48" && e.suelta)); paso("río Genil con embalses que influyen");
r = await call("GET", "/api/hydro/sitio?tipo=rio&id=nilo"); assert.equal(r.status, 404);
r = await call("GET", "/api/hydro/sitio?cuenca=ebro&tipo=rio&id=ebro"); assert.equal(r.data.error, "cuenca_no_integrada"); paso("cuenca no integrada -> aviso claro");

console.log("Tiempo (AEMET simulado)");
r = await call("GET", "/api/tiempo?lat=37.2745&lon=-4.3847"); assert.equal(r.status, 200, JSON.stringify(r.data)); assert.equal(r.data.codigo, "14058");
r = await call("GET", "/api/tiempo?lat=37.2745&lon=-4.3847&muni=" + encodeURIComponent("Iznájar")); assert.equal(r.status, 200, JSON.stringify(r.data));
assert.equal(r.data.municipio, "Iznájar"); assert.equal(r.data.dias.length, 7); assert.ok(r.data.horas.length > 10); assert.equal(r.data.sol[0].orto, "08:21");
assert.equal(r.data.dias[0].cielo.texto, "Despejado"); assert.equal(r.data.dias[1].racha, 45); paso("predicción de 7 días + horas, con acentos bien decodificados");
r = await call("GET", "/api/tiempo?lat=48.85&lon=2.35"); assert.equal(r.data.error, "coordenadas_invalidas"); paso("coordenadas fuera de España rechazadas");

console.log("\nTodo correcto.");
