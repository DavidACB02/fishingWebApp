/* Bitácora: registro de capturas con fotos y checklist de especies.
   Es la bitácora original; lo nuevo es el autor de cada captura, la edición y que,
   con sesión iniciada, cada captura cuenta para el ranking. */

import { $, $$, esc, api, OWNER, sesion, on, emit, toast, mensaje, fmtDate, hoyLocal } from "./nucleo.js";
import { SPECIES, SP_BY_ID } from "./especies.js";
import { ICONS } from "./iconos.js";
import { crearSelectorAsistencias } from "./chips.js";

/* Ejemplos (solo se muestran si la bitácora está vacía; NO se guardan) */
const EXAMPLES = [
  { species: "black-bass", quantity: 2, date: "2026-08-30", location: "Embalse de Iznájar", weather: "Soleado", bait: "Vinilo texas, spinning", photos: [], example: true },
  { species: "dorada", quantity: 1, date: "2026-08-22", location: "Playa de la Malagueta", weather: "Viento", bait: "Surfcasting, gamba", photos: [], example: true },
];

let catches = [];
let renderScheduled = false;
const albums = {};          // _id -> array de URLs de fotos (para el visor)
let editando = null;        // _id de la captura que se está editando

export const capturas = () => catches;
export { SPECIES };

/* ---------- Datos ---------- */
export async function initStore() {
  setConn("loading");
  try {
    const data = await api("/catches");
    catches = (data.catches || []).slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    setConn("live");
  } catch { setConn("error"); }
  scheduleRender();
}
function setConn(mode) {
  $("#conn-dot").className = "dot " + (mode === "live" ? "live" : mode === "error" ? "local" : "");
  $("#conn-text").textContent = mode === "live" ? "Guardado en Cloudflare · sincronizado entre dispositivos"
    : mode === "error" ? "Sin conexión con el servidor" : "Conectando…";
}

// Guarda una captura nueva. La usan el formulario de la bitácora y la captura rápida del panel.
export async function saveCatch(rec) {
  rec.owner_id = OWNER.id;
  rec.owner_token = OWNER.tok;
  const saved = await api("/catches", { method: "POST", body: rec });
  catches.unshift(saved.catch);
  scheduleRender();
  emit("datos");
  return saved.catch;
}
async function updateCatch(id, rec) {
  const saved = await api("/catches/" + encodeURIComponent(id), { method: "PUT", body: rec, headers: { "X-Owner-Token": OWNER.tok } });
  catches = catches.map((c) => (c._id === id ? saved.catch : c));
  scheduleRender();
  emit("datos");
}
async function deleteCatch(id) {
  const prev = catches;
  catches = catches.filter((c) => c._id !== id);
  scheduleRender();
  try {
    await api("/catches/" + encodeURIComponent(id), { method: "DELETE", headers: { "X-Owner-Token": OWNER.tok } });
    emit("datos");
  } catch (err) {
    catches = prev; scheduleRender();
    toast(err.code === "not_owner" ? "Solo quien subió esta captura puede borrarla." : "No se pudo eliminar. Inténtalo de nuevo.", true);
  }
}

// ¿Es mía? Por usuario (sesión) o por el token de este navegador; las antiguas sin autor son de todos.
function esMia(c) {
  const s = sesion();
  if (s && s.user.admin) return true; // el administrador puede corregir cualquier captura
  if (c.user_id && s && s.user.id === c.user_id) return true;
  if (c.owner_id && c.owner_id === OWNER.id) return true;
  return !c.owner_id && !c.user_id;
}

/* ---------- Pintado ---------- */
function scheduleRender() {
  if (renderScheduled) return;
  renderScheduled = true;
  requestAnimationFrame(() => { renderScheduled = false; renderAll(); });
}

function catchCard(c) {
  const sp = SP_BY_ID[c.species] || { n: c.species, s: "", h: "dulce" };
  const hab = sp.h === "mar" ? '<span class="hab-chip hab-mar">Mar</span>'
    : sp.h === "cefa" ? '<span class="hab-chip hab-cefa">Cefalópodo</span>'
    : '<span class="hab-chip hab-dulce">Agua dulce</span>';
  const pics = Array.isArray(c.photos) ? c.photos : (c.photo ? [c.photo] : []);
  if (c._id) albums[c._id] = pics;
  const exBadge = c.example ? '<span class="badge-ex">Ejemplo</span>' : "";
  const invTag = sp.inv ? `<span class="inv-tag" title="Especie exótica invasora catalogada">${ICONS.warn} Invasora</span>` : "";
  const countBadge = pics.length > 1 ? `<span class="count-tag">${ICONS.album} ${pics.length}</span>` : "";
  const clickAttr = pics.length ? ` data-lb="${esc(c._id)}" role="button" tabindex="0" title="Ver fotos"` : "";
  const photo = pics.length
    ? `<div class="photo has-lb"${clickAttr}><img src="${esc(pics[0])}" alt="${esc(sp.n)}" loading="lazy">${exBadge}${invTag}${countBadge}<span class="qty-tag">×${esc(c.quantity)}</span></div>`
    : `<div class="photo empty">${ICONS.fish}${exBadge}${invTag}<span class="qty-tag">×${esc(c.quantity)}</span></div>`;
  const rows = [];
  if (c.author) rows.push(`<div class="meta autor">${ICONS.user}<span>${esc(c.author)}</span></div>`);
  if (c.asistentes && c.asistentes.length) rows.push(`<div class="meta asist">${ICONS.hook}<span>Ayuda: ${esc(c.asistentes.join(", "))}</span></div>`);
  if (c.location) rows.push(`<div class="meta">${ICONS.loc}<span>${esc(c.location)}</span></div>`);
  if (c.weather) rows.push(`<div class="meta">${ICONS.weather}<span>${esc(c.weather)}</span></div>`);
  if (c.bait) rows.push(`<div class="meta">${ICONS.bait}<span>${esc(c.bait)}</span></div>`);
  const mia = !c.example && esMia(c);
  const acciones = mia
    ? `<button class="del-btn" title="Editar" aria-label="Editar captura" data-edit="${esc(c._id)}">${ICONS.edit}</button>` +
      `<button class="del-btn" title="Eliminar" aria-label="Eliminar captura" data-del="${esc(c._id)}">${ICONS.trash}</button>`
    : "";
  return `<article class="catch${c.example ? " example" : ""}${sp.inv ? " catch--inv" : ""}">
    ${photo}
    <div class="catch-body">
      <div class="catch-species">
        <span class="name">${esc(sp.n)}</span>
        ${sp.s ? `<span class="sci">${esc(sp.s)}</span>` : ""}
        ${sp.inv ? '<span class="inv-note">' + ICONS.warn + " Exótica invasora catalogada · su suelta depende de tu comunidad; nunca la traslades a otra agua</span>" : ""}
      </div>
      <div class="meta-list">${rows.join("") || '<div class="meta" style="color:var(--muted)">Sin detalles adicionales</div>'}</div>
      <div class="catch-foot">
        <span>${fmtDate(c.date)}</span>
        <span class="card-actions">${hab}${acciones}</span>
      </div>
    </div>
  </article>`;
}

function renderLog() {
  const el = $("#log-content");
  const isEmpty = catches.length === 0;
  const items = isEmpty ? EXAMPLES : catches;
  let html = "";
  if (isEmpty) {
    html += `<div class="empty-state">
      <h3>Aún no hay capturas</h3>
      <p>Pulsa <strong>Registrar captura</strong> para anotar tu primera pieza. Debajo tienes un par de ejemplos.</p>
    </div>
    <div class="example-note">Ejemplos</div>`;
  }
  html += `<div class="log-grid">${items.map(catchCard).join("")}</div>`;
  el.innerHTML = html;
  $$("[data-del]", el).forEach((b) => b.addEventListener("click", () => {
    if (confirm("¿Eliminar este registro?")) deleteCatch(b.getAttribute("data-del"));
  }));
  $$("[data-edit]", el).forEach((b) => b.addEventListener("click", () => empezarEdicion(b.getAttribute("data-edit"))));
  $$("[data-lb]", el).forEach((d) => {
    const open = () => openLightbox(albums[d.getAttribute("data-lb")] || [], 0);
    d.addEventListener("click", open);
    d.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } });
  });
}

function renderSpecies() {
  const counts = {};
  catches.forEach((c) => { counts[c.species] = (counts[c.species] || 0) + 1; });
  const caughtSet = new Set(Object.keys(counts));
  const groups = [
    { key: "dulce", title: "Agua dulce", icon: ICONS.dulce },
    { key: "mar", title: "Mar", icon: ICONS.mar },
    { key: "cefa", title: "Cefalópodos", icon: ICONS.cefa },
  ];
  let html = "";
  groups.forEach((g) => {
    const list = SPECIES.filter((s) => s.h === g.key);
    const got = list.filter((s) => caughtSet.has(s.id)).length;
    html += `<div class="hab-group">
      <div class="section-title">${g.icon} ${g.title}
        <span style="font-family:var(--font-mono);font-size:.8rem;color:var(--muted);font-weight:400;margin-left:auto">${got}/${list.length}</span>
      </div>
      <div class="species-grid">`;
    list.forEach((s) => {
      const ok = caughtSet.has(s.id);
      html += `<div class="sp${ok ? " caught" : ""}${s.inv ? " sp-inv" : ""}">
        <div class="check">${ICONS.check}</div>
        <div class="sp-info">
          <div class="n">${esc(s.n)}${s.inv ? `<span class="inv-mini" title="Invasora · no devolver">${ICONS.warn}</span>` : ""}</div>
          <div class="s">${esc(s.s)}</div>
        </div>
        <div class="sp-count">${ok ? `${counts[s.id]} reg.` : "—"}</div>
      </div>`;
    });
    html += "</div></div>";
  });
  $("#species-content").innerHTML = html;
  const done = SPECIES.filter((s) => caughtSet.has(s.id)).length;
  $("#prog-bar").style.width = (SPECIES.length ? (done / SPECIES.length) * 100 : 0) + "%";
  $("#prog-num").textContent = `${done} / ${SPECIES.length}`;
}

function renderStats() {
  const set = new Set(catches.map((c) => c.species));
  const speciesCaught = set.size;
  const totalFish = catches.reduce((a, c) => a + (Number(c.quantity) || 0), 0);
  $("#st-species").textContent = speciesCaught;
  $("#st-total").textContent = SPECIES.length;
  $("#st-catches").textContent = catches.length;
  $("#st-fish").textContent = totalFish;
  $("#pill-log").textContent = catches.length;
  $("#pill-species").textContent = `${speciesCaught}/${SPECIES.length}`;
  const remain = SPECIES.length - speciesCaught;
  $("#st-species-sub").textContent = remain > 0 ? `Faltan ${remain} por descubrir` : "¡Checklist completada!";
}

function renderAll() { renderStats(); renderLog(); renderSpecies(); }

/* ---------- Pestañas de la bitácora ---------- */
export function irAPestana(name) {
  $$("#view-bitacora .tab").forEach((t) => t.setAttribute("aria-selected", String(t.getAttribute("data-tab") === name)));
  $$("#view-bitacora .panel").forEach((p) => p.classList.toggle("active", p.id === "panel-" + name));
}

/* ---------- Formulario ---------- */
export function opcionesEspecie(select, placeholder = "— Elige una especie —") {
  const grupo = (h) => SPECIES.filter((s) => s.h === h).map((s) => `<option value="${s.id}">${esc(s.n)}</option>`).join("");
  select.innerHTML = `<option value="" disabled selected>${placeholder}</option>`
    + `<optgroup label="Agua dulce">${grupo("dulce")}</optgroup>`
    + `<optgroup label="Mar">${grupo("mar")}</optgroup>`
    + `<optgroup label="Cefalópodos">${grupo("cefa")}</optgroup>`;
}

const HINT_DEFAULT = "Puedes elegir varias fotos de la galería (álbum) o hacer una nueva con la cámara";
const MAX_PHOTOS = 8;
let currentPhotos = [];   // álbum del formulario: data URLs nuevas y, al editar, URL de las fotos ya guardadas
let fotosTocadas = false; // al editar: solo se manda el álbum si se ha cambiado algo
let pintarFotos = () => {};

export function compressImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        const MAX = 1000;
        let { width: w, height: h } = img;
        if (w > MAX || h > MAX) { const r = Math.min(MAX / w, MAX / h); w = Math.round(w * r); h = Math.round(h * r); }
        const cv = document.createElement("canvas");
        cv.width = w; cv.height = h;
        cv.getContext("2d").drawImage(img, 0, 0, w, h);
        // baja la calidad hasta quedar por debajo de ~170 KB en base64
        let q = 0.78, out = cv.toDataURL("image/jpeg", q);
        while (out.length > 175000 && q > 0.35) { q -= 0.1; out = cv.toDataURL("image/jpeg", q); }
        resolve(out);
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

// Pide a la IA que identifique la especie de una foto. Devuelve { id, name, raw } o lanza error.
// La IA necesita la imagen en base64: las fotos ya guardadas se descargan y se convierten.
async function aDataUrl(src) {
  if (/^data:/.test(src)) return src;
  const blob = await (await fetch(src)).blob();
  return await new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = ko; r.readAsDataURL(blob); });
}

export async function identificar(photo) {
  return api("/identify", { method: "POST", body: { photo, species: SPECIES.map((s) => ({ id: s.id, n: s.n, s: s.s })) } });
}

function empezarEdicion(id) {
  const c = catches.find((x) => x._id === id);
  if (!c) return;
  editando = id;
  irAPestana("add");
  $("#form-title").textContent = "Editar captura";
  $("#form-lead").textContent = "Cambia los datos o las fotos y guarda. La primera foto es la portada.";
  $("#edit-banner").hidden = false;
  $("#photo-field").hidden = false;
  currentPhotos = (Array.isArray(c.photos) ? c.photos : (c.photo ? [c.photo] : [])).slice(0, MAX_PHOTOS);
  fotosTocadas = false;
  $("#ai-result").className = "ai-result"; $("#ai-result").textContent = "";
  pintarFotos();
  selAsist.set(c.asistentes_ids || [], c.asistentes || []);
  selAsist.visible(!!sesion() && !!c.user_id);
  $("#submit-label").textContent = "Guardar cambios";
  $("#f-species").value = SP_BY_ID[c.species] ? c.species : "";
  $("#f-species").dispatchEvent(new Event("change"));
  $("#f-qty").value = c.quantity;
  $("#f-date").value = c.date;
  $("#f-location").value = c.location || "";
  $("#f-weather").value = c.weather || "";
  $("#f-bait").value = c.bait || "";
  $("#form-msg").textContent = "";
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function resetForm() {
  editando = null;
  $("#catch-form").reset();
  $("#form-title").textContent = "Nueva captura";
  $("#form-lead").textContent = "Anota qué pescaste, cuánto y en qué condiciones. La foto es opcional.";
  $("#edit-banner").hidden = true;
  $("#photo-field").hidden = false;
  $("#submit-label").textContent = "Guardar captura";
  $("#f-date").value = hoyLocal();
  $("#f-qty").value = 1;
  opcionesEspecie($("#f-species"));
  $("#inv-warn").hidden = true;
  currentPhotos = []; fotosTocadas = false;
  $("#photo-preview").classList.remove("show");
  $("#preview-grid").innerHTML = "";
  $("#f-photo").value = ""; $("#f-photo-cam").value = "";
  $("#drop-label").textContent = HINT_DEFAULT;
  $("#ai-result").className = "ai-result"; $("#ai-result").textContent = "";
  sugerirLugar();
  if (selAsist) { selAsist.reset(); selAsist.visible(!!sesion()); }
}

// «Dar asistencias» del formulario (captura nueva: equipo de la salida de ese día; edición: el de su salida)
let selAsist = null;

// El lugar se rellena solo con la salida en curso o, si no hay, con el sitio elegido en Inicio.
let lugarSugerido = "";
export function setLugarSugerido(txt) { lugarSugerido = txt || ""; sugerirLugar(); }
function sugerirLugar() {
  const el = $("#f-location");
  if (el && !editando && (!el.value || el.dataset.auto === "1")) { el.value = lugarSugerido; el.dataset.auto = "1"; }
}

function avisoSesion() {
  const s = sesion();
  $("#form-user").innerHTML = s
    ? `${ICONS.user}<span>Se guardará como <strong>${esc(s.user.nick)}</strong> y contará para el ranking.</span>`
    : `${ICONS.info}<span>Sin usuario se guarda como anónima y no cuenta para el ranking. <button type="button" class="link-btn" data-ir="panel">Entrar</button></span>`;
}

export function initBitacora() {
  $$("#view-bitacora .tab").forEach((tab) => tab.addEventListener("click", () => {
    if (tab.getAttribute("data-tab") !== "add" && editando) resetForm();
    irAPestana(tab.getAttribute("data-tab"));
  }));

  $("#f-date").value = hoyLocal();
  opcionesEspecie($("#f-species"));
  selAsist = crearSelectorAsistencias($("#f-asist"), () => (editando ? { catch_id: editando } : { fecha: $("#f-date").value }));
  selAsist.visible(!!sesion());
  $("#f-date").addEventListener("change", () => { if (!editando) selAsist.reset(); });
  $("#f-location").addEventListener("input", (e) => { e.target.dataset.auto = "0"; });

  const invWarn = $("#inv-warn");
  $("#f-species").addEventListener("change", (e) => {
    const sp = SP_BY_ID[e.target.value];
    if (sp && sp.inv) {
      invWarn.innerHTML = ICONS.warn + " <span><strong>Especie exótica invasora catalogada.</strong> Su devolución al agua varía según la normativa de tu comunidad autónoma; nunca la traslades a otra masa de agua.</span>";
      invWarn.hidden = false;
    } else invWarn.hidden = true;
  });

  const photoInput = $("#f-photo"), photoInputCam = $("#f-photo-cam");
  const preview = $("#photo-preview"), previewGrid = $("#preview-grid"), dropLabel = $("#drop-label");
  const aiBtn = $("#ai-identify"), aiResult = $("#ai-result");

  function renderPreviewGrid() {
    if (!currentPhotos.length) {
      preview.classList.remove("show"); previewGrid.innerHTML = "";
      dropLabel.textContent = editando ? "Sin fotos · añade alguna de la galería o la cámara" : HINT_DEFAULT;
      return;
    }
    preview.classList.add("show");
    previewGrid.innerHTML = currentPhotos.map((src, i) =>
      `<div class="thumb${i === 0 && currentPhotos.length > 1 ? " portada" : ""}"><img src="${esc(src)}" alt="Foto ${i + 1}">` +
      (i === 0 && currentPhotos.length > 1 ? `<span class="thumb-tag">Portada</span>` : "") +
      (i > 0 ? `<button type="button" class="thumb-star" data-top="${i}" title="Poner de portada" aria-label="Poner de portada">&#9733;</button>` : "") +
      `<button type="button" class="thumb-x" data-rm="${i}" title="Quitar" aria-label="Quitar foto">&times;</button></div>`).join("");
    $$("[data-rm]", previewGrid).forEach((b) => b.addEventListener("click", () => {
      currentPhotos.splice(parseInt(b.getAttribute("data-rm"), 10), 1);
      fotosTocadas = true;
      renderPreviewGrid();
      if (currentPhotos.length) dropLabel.textContent = currentPhotos.length + " foto(s) · añade más o cambia";
    }));
    $$("[data-top]", previewGrid).forEach((b) => b.addEventListener("click", () => {
      const [f] = currentPhotos.splice(parseInt(b.getAttribute("data-top"), 10), 1);
      currentPhotos.unshift(f);
      fotosTocadas = true;
      renderPreviewGrid();
    }));
    if (editando && !fotosTocadas) dropLabel.textContent = "Quita, añade o elige la portada (★)";
  }
  pintarFotos = renderPreviewGrid;
  async function handlePhotoFiles(input) {
    const files = Array.from(input.files || []);
    if (!files.length) return;
    dropLabel.textContent = "Optimizando fotos…";
    for (const file of files) {
      if (currentPhotos.length >= MAX_PHOTOS) break;
      try { currentPhotos.push(await compressImage(file)); fotosTocadas = true; } catch { /* ignora la que falle */ }
    }
    input.value = "";
    renderPreviewGrid();
    dropLabel.textContent = currentPhotos.length
      ? currentPhotos.length + (currentPhotos.length === 1 ? " foto lista" : " fotos listas") + (currentPhotos.length >= MAX_PHOTOS ? " (máximo)" : " · puedes añadir más")
      : "No se pudo procesar la imagen";
  }
  photoInput.addEventListener("change", () => handlePhotoFiles(photoInput));
  photoInputCam.addEventListener("change", () => handlePhotoFiles(photoInputCam));

  $("#preview-remove").addEventListener("click", () => {
    if (editando && currentPhotos.length) fotosTocadas = true;
    currentPhotos = []; renderPreviewGrid();
    photoInput.value = ""; photoInputCam.value = "";
    aiResult.className = "ai-result"; aiResult.textContent = "";
  });

  aiBtn.addEventListener("click", async () => {
    if (!currentPhotos.length) return;
    aiBtn.disabled = true;
    aiResult.className = "ai-result";
    aiResult.textContent = "Analizando la foto con IA…";
    try {
      const data = await identificar(await aDataUrl(currentPhotos[0]));
      if (data.id) {
        $("#f-species").value = data.id;
        $("#f-species").dispatchEvent(new Event("change"));
        aiResult.className = "ai-result ok";
        aiResult.textContent = "Sugerencia: " + data.name + " — revísala y confirma antes de guardar.";
      } else {
        aiResult.textContent = "No la he podido identificar con seguridad" + (data.raw ? ' (creí ver: "' + data.raw + '")' : "") + ". Elígela a mano.";
      }
    } catch (err) {
      aiResult.className = "ai-result err";
      aiResult.textContent = err.code === "sin_conexion"
        ? "No se pudo conectar con la IA. Inténtalo otra vez o elige la especie a mano."
        : "Error de IA: " + ((err.data && (err.data.detail || err.data.error)) || err.code);
    } finally { aiBtn.disabled = false; }
  });

  $("#edit-cancel").addEventListener("click", () => { resetForm(); irAPestana("log"); });

  $("#catch-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const msg = $("#form-msg"), btn = $("#submit-btn");
    const species = $("#f-species").value;
    const quantity = parseInt($("#f-qty").value, 10);
    const date = $("#f-date").value;
    if (!species || !quantity || quantity < 1 || !date) {
      msg.className = "form-msg err"; msg.textContent = "Rellena especie, cantidad y fecha.";
      return;
    }
    const rec = {
      species, quantity, date,
      location: $("#f-location").value.trim(),
      weather: $("#f-weather").value,
      bait: $("#f-bait").value.trim(),
    };
    btn.disabled = true; msg.className = "form-msg"; msg.textContent = "Guardando…";
    try {
      if (editando) {
        const a = selAsist.valor();
        if (fotosTocadas) msg.textContent = "Guardando fotos…";
        await updateCatch(editando, { ...rec, ...(a.tocado ? { asistentes: a.asistentes } : {}), ...(fotosTocadas ? { fotos: currentPhotos.slice() } : {}) });
      }
      else { const a = selAsist.valor(); await saveCatch({ ...rec, photos: currentPhotos.slice(), asistentes: a.asistentes, ...(a.trip_id ? { trip_id: a.trip_id } : {}) }); }
      msg.className = "form-msg ok"; msg.textContent = editando ? "✓ Cambios guardados." : "✓ Captura guardada en la bitácora.";
      resetForm();
      setTimeout(() => { msg.textContent = ""; irAPestana("log"); }, 900);
    } catch (err) {
      msg.className = "form-msg err";
      msg.textContent = "No se pudo guardar. " + mensaje(err);
    } finally { btn.disabled = false; }
  });

  initLightbox();
  avisoSesion();
  on("sesion", () => { avisoSesion(); scheduleRender(); if (!editando) selAsist.visible(!!sesion()); });
  on("admin", () => scheduleRender());
  renderAll();   // pinta los ejemplos al instante
  initStore();
}

/* ---------- Visor de álbum ---------- */
let lbList = [], lbIdx = 0;
function lbShow() {
  if (!lbList.length) return;
  $("#lb-img").src = lbList[lbIdx];
  $("#lb-count").textContent = lbIdx + 1 + " / " + lbList.length;
}
function openLightbox(list, idx) {
  lbList = (list || []).slice(); lbIdx = idx || 0;
  if (!lbList.length) return;
  const lb = $("#lightbox");
  lb.classList.toggle("single", lbList.length <= 1);
  lb.classList.add("show");
  lbShow();
}
function closeLightbox() { $("#lightbox").classList.remove("show"); $("#lb-img").src = ""; lbList = []; }
const lbPrev = () => { if (lbList.length) { lbIdx = (lbIdx - 1 + lbList.length) % lbList.length; lbShow(); } };
const lbNext = () => { if (lbList.length) { lbIdx = (lbIdx + 1) % lbList.length; lbShow(); } };

function initLightbox() {
  const lb = $("#lightbox"), lbImg = $("#lb-img");
  $("#lb-close").addEventListener("click", closeLightbox);
  $("#lb-prev").addEventListener("click", (e) => { e.stopPropagation(); lbPrev(); });
  $("#lb-next").addEventListener("click", (e) => { e.stopPropagation(); lbNext(); });
  lb.addEventListener("click", (e) => { if (e.target === lb) closeLightbox(); });
  document.addEventListener("keydown", (e) => {
    if (!lb.classList.contains("show")) return;
    if (e.key === "Escape") closeLightbox();
    else if (e.key === "ArrowLeft") lbPrev();
    else if (e.key === "ArrowRight") lbNext();
  });
  let lbX = null;
  lbImg.addEventListener("touchstart", (e) => { lbX = e.changedTouches[0].clientX; }, { passive: true });
  lbImg.addEventListener("touchend", (e) => {
    if (lbX === null) return;
    const dx = e.changedTouches[0].clientX - lbX;
    if (Math.abs(dx) > 40) (dx < 0 ? lbNext : lbPrev)();
    lbX = null;
  }, { passive: true });
}
