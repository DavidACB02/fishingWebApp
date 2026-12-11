/* Arranque de la app y navegación entre las cuatro secciones. */

import { $, $$, esc, sesion, on, store } from "./nucleo.js";
import { ICONS } from "./iconos.js";
import { initInicio, alMostrarInicio, sitioActual, nombreSitio } from "./inicio.js";
import { initBitacora, initStore, irAPestana, setLugarSugerido } from "./bitacora.js";
import { initRanking, cargarRanking } from "./ranking.js";
import { initPanel, cargarPanel, setLugarPorDefecto, estadoPanel } from "./panel.js";
import { initAdmin, cargarAdmin } from "./admin.js";

const VISTAS = ["inicio", "bitacora", "ranking", "panel", "admin"];
let actual = "inicio";
let rankingViejo = true;      // hay que recargar el ranking la próxima vez que se abra

function ir(vista, { historial = true } = {}) {
  if (!VISTAS.includes(vista)) vista = "inicio";
  if (vista === "admin" && !(sesion() && sesion().user.admin)) vista = "panel";
  actual = vista;
  $$(".view").forEach((v) => v.classList.toggle("active", v.id === "view-" + vista));
  const enNav = vista === "admin" ? "panel" : vista; // administración cuelga del panel
  $$(".nav-btn").forEach((b) => { if (b.dataset.ir === enNav) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current"); });
  document.body.classList.toggle("con-subnav", vista === "inicio");
  if (historial && location.hash !== "#" + vista) history.pushState(null, "", "#" + vista);
  window.scrollTo(0, 0);
  if (vista === "inicio") alMostrarInicio();
  if (vista === "ranking" && rankingViejo) { rankingViejo = false; cargarRanking(); }
  if (vista === "panel") cargarPanel();
  if (vista === "admin") cargarAdmin();
  if (vista === "bitacora") irAPestana("log");
}

function pintarUsuario() {
  const s = sesion();
  const chip = $("#user-chip");
  chip.className = "user-chip" + (s ? " on" : "");
  chip.innerHTML = ICONS.user + `<span>${s ? esc(s.user.nick) : "Entrar"}</span>`;
}

// Lugar por defecto: las capturas heredan el de la salida en curso (si la hay); al empezar
// una salida se propone el sitio elegido en Inicio, a la vista y editable.
function sincronizarLugar() {
  const e = estadoPanel();
  setLugarSugerido((e && e.salida && e.salida.place) || "");
  setLugarPorDefecto(nombreSitio(sitioActual()));
}

// navegación: cualquier elemento con data-ir="vista"
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-ir]");
  if (b) { e.preventDefault(); ir(b.dataset.ir); }
});
window.addEventListener("popstate", () => ir(location.hash.slice(1) || "inicio", { historial: false }));

on("sesion", () => { pintarUsuario(); rankingViejo = true; if (actual === "ranking") { rankingViejo = false; cargarRanking(); } });
on("datos", () => { rankingViejo = true; if (actual === "ranking") { rankingViejo = false; cargarRanking(); } });
on("sitio", sincronizarLugar);
on("panel", sincronizarLugar);

pintarUsuario();
initBitacora();
initRanking();
initPanel();
initAdmin();
initInicio();
sincronizarLugar();
ir(location.hash.slice(1) || "inicio", { historial: false });

// Al volver a la app (móvil desbloqueado, pestaña recuperada) se refresca lo que se esté viendo
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible") return;
  if (actual === "panel") cargarPanel();
  if (actual === "inicio") alMostrarInicio();
  if (actual === "bitacora") initStore();
  if (actual === "ranking") cargarRanking();
});

// Instalable como app; el service worker solo sirve de respaldo sin conexión
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => { navigator.serviceWorker.register("/sw.js").catch(() => {}); });
}
