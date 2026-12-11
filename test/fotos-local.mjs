// Cambiar las fotos de una captura ya guardada (necesita la app en local).
//   node test/fotos-local.mjs [http://127.0.0.1:8788]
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
const estado = async (url) => (await fetch(B + url)).status;
const paso = (t) => console.log("  ✓ " + t);
const suf = Math.random().toString(36).slice(2, 7);
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const PNG2 = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const base = { species: "black-bass", quantity: 1, date: "2026-10-27" };

let r = await call("POST", "/api/auth/register", { body: { nick: "Foto " + suf, pin: "1234" } }); const yo = r.data.token;
r = await call("POST", "/api/auth/register", { body: { nick: "Otro " + suf, pin: "1234" } }); const otro = r.data.token;
r = await call("POST", "/api/catches", { token: yo, body: { ...base, photos: [PNG, PNG2] } });
const c = r.data.catch; assert.equal(c.photos.length, 2);
const [f1, f2] = c.photos;

r = await call("PUT", "/api/catches/" + c._id, { token: yo, body: { ...base, location: "Iznájar" } });
assert.deepEqual(r.data.catch.photos, [f1, f2]); paso("editar sin «fotos» no toca el álbum");

r = await call("PUT", "/api/catches/" + c._id, { token: yo, body: { ...base, fotos: [f2, PNG] } });
assert.equal(r.status, 200); const nuevas = r.data.catch.photos;
assert.equal(nuevas.length, 2); assert.equal(nuevas[0], f2); assert.notEqual(nuevas[1], f1);
assert.equal(await estado(f1), 404); assert.equal(await estado(nuevas[1]), 200);
paso("portada cambiada, foto quitada (borrada) y foto nueva subida");

r = await call("GET", "/api/catches"); assert.deepEqual(r.data.catches.find((x) => x._id === c._id).photos, nuevas); paso("la lista devuelve el álbum nuevo");

r = await call("PUT", "/api/catches/" + c._id, { token: yo, body: { ...base, fotos: ["/api/photos/de-otra-captura", "javascript:alert(1)", f1] } });
assert.deepEqual(r.data.catch.photos, []); assert.equal(await estado(f2), 404); paso("URLs ajenas o inválidas se ignoran; quitar todas deja la captura sin fotos");

r = await call("PUT", "/api/catches/" + c._id, { token: otro, body: { ...base, fotos: [PNG] } });
assert.equal(r.status, 403); paso("otro usuario no puede cambiar las fotos");

r = await call("PUT", "/api/catches/" + c._id, { token: yo, body: { ...base, fotos: [PNG, PNG2] } });
assert.equal(r.data.catch.photos.length, 2); paso("se pueden volver a poner fotos");
r = await call("DELETE", "/api/catches/" + c._id, { token: yo }); assert.equal(r.status, 200);
console.log("Todo correcto (fotos).");
