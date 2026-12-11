/* Iconos SVG compartidos (trazo, heredan el color del texto). */
const s = (inner, w = 1.8) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;

export const ICONS = {
  loc: s('<path d="M12 21s-7-5.2-7-11a7 7 0 0 1 14 0c0 5.8-7 11-7 11Z"/><circle cx="12" cy="10" r="2.5"/>'),
  weather: s('<path d="M17.5 19a4.5 4.5 0 0 0 0-9 6 6 0 0 0-11.6 2.1A3.5 3.5 0 0 0 6.5 19Z"/>'),
  bait: s('<path d="M4 8c4-3 9-3 13 0M12 5v14M9 19a3 3 0 0 0 6 0"/>'),
  fish: s('<path d="M3 12c3-4 7-6 11-6 5 0 8 3 9 6-1 3-4 6-9 6-4 0-8-2-11-6Z"/><path d="M14 6l4-3v6"/>', 1.4),
  check: s('<path d="M5 12l5 5L20 6"/>', 3),
  trash: s('<path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13"/>', 1.9),
  edit: s('<path d="M4 20h4L19 9l-4-4L4 16v4Z"/><path d="M13.5 6.5l4 4"/>', 1.9),
  album: s('<rect x="7" y="3" width="14" height="14" rx="2"/><path d="M3 7v12a2 2 0 0 0 2 2h12"/>', 2),
  warn: s('<path d="M12 3 2 20h20L12 3Z"/><path d="M12 9v5M12 17.5v.5"/>', 2),
  dulce: s('<path d="M4 15c2-2 4-2 6 0s4 2 6 0 4-2 4 0M4 10c2-2 4-2 6 0s4 2 6 0 4-2 4 0"/>'),
  mar: s('<path d="M3 18c1.5-1.5 3-1.5 4.5 0S10.5 19.5 12 18s3-1.5 4.5 0 3 1.5 4.5 0M12 3v9M8 6l4-3 4 3"/>'),
  cefa: s('<path d="M8 13a4 4 0 0 1 8 0v1H8v-1Z"/><path d="M8 14c-.5 3-2 4-3 5M10 14c-.3 3-.5 4.5-1 6M14 14c.3 3 .5 4.5 1 6M16 14c.5 3 2 4 3 5"/><circle cx="10.5" cy="11" r=".6" fill="currentColor" stroke="none"/><circle cx="13.5" cy="11" r=".6" fill="currentColor" stroke="none"/>'),
  user: s('<circle cx="12" cy="8" r="4"/><path d="M4 21c1.2-4 4.3-6 8-6s6.8 2 8 6"/>'),
  search: s('<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>', 2),
  embalse: s('<path d="M4 4v16M20 4v16"/><path d="M4 11c2.5-2 5.5 2 8 0s5.5-2 8 0"/><path d="M4 16c2.5-2 5.5 2 8 0s5.5-2 8 0"/>'),
  rio: s('<path d="M7 3c-3 4 3 5 0 9s3 5 0 9"/><path d="M15 3c-3 4 3 5 0 9s3 5 0 9"/>'),
  suelta: s('<path d="M3 5h7v6H3z"/><path d="M10 8h4c3 0 4 2 4 5v2"/><path d="M15 18c1.2-1 2.2-1 3 0s1.8 1 3 0"/><path d="M15 21c1.2-1 2.2-1 3 0s1.8 1 3 0"/>'),
  cerrado: s('<path d="M3 5h7v14H3z"/><path d="M10 12h4"/><path d="M17 9l4 6M21 9l-4 6"/>'),
  aim: s('<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>'),
  sunrise: s('<path d="M3 18h18M6.3 18a5.7 5.7 0 0 1 11.4 0"/><path d="M12 5v5M9 8l3-3 3 3"/>'),
  sunset: s('<path d="M3 18h18M6.3 18a5.7 5.7 0 0 1 11.4 0"/><path d="M12 10V5M9 7l3 3 3-3"/>'),
  hook: s('<path d="M12 3v11a4 4 0 1 1-8 0v-1"/><path d="M4 13l-1.5 2M4 13l2 1.5"/><circle cx="12" cy="3" r="1" fill="currentColor"/>', 2),
  camera: s('<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h3l2-3h8l2 3h3a2 2 0 0 1 2 2Z"/><circle cx="12" cy="13" r="3.6"/>'),
  boat: s('<path d="M3 16l1.5 4h15L21 16H3Z"/><path d="M12 3v13M12 5l6 8h-6"/>'),
  spark: s('<path d="M12 3l1.6 4.4L18 9l-4.4 1.6L12 15l-1.6-4.4L6 9l4.4-1.6L12 3Z"/><path d="M19 14l.7 1.9L21.5 16.6 19.7 17.3 19 19l-.7-1.7-1.8-.7 1.8-.7Z"/>', 1.9),
  info: s('<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>', 2),
};

/* Estado del cielo */
const sol = '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>';
const nube = '<path d="M17.5 19a4.5 4.5 0 0 0 0-9 6 6 0 0 0-11.6 2.1A3.5 3.5 0 0 0 6.5 19Z"/>';
const nubeAlta = '<path d="M17.5 15a4 4 0 0 0 0-8 5.5 5.5 0 0 0-10.6 1.9A3.2 3.2 0 0 0 7 15Z"/>';
const solPeq = '<circle cx="8" cy="8" r="3"/><path d="M8 2v1.5M2 8h1.5M3.8 3.8l1 1M12.2 3.8l-1 1"/>';
const lunaP = '<path d="M20 14.5A8 8 0 0 1 9.5 4a7 7 0 1 0 10.5 10.5Z"/>';
const lunaPeq = '<path d="M11 6.5A4.5 4.5 0 0 1 6 2.2a4 4 0 1 0 5 4.3Z"/>';
const nubeBaja = '<path d="M18 20a4 4 0 0 0 0-8 5.3 5.3 0 0 0-10.2 1.8A3.1 3.1 0 0 0 8 20Z"/>';
export const WX = {
  sol: s(sol),
  luna: s(lunaP),
  "sol-nubes": s(solPeq + nubeBaja),
  "luna-nubes": s(lunaPeq + nubeBaja),
  nubes: s(nube),
  lluvia: s(nubeAlta + '<path d="M8 18l-1 3M12 18l-1 3M16 18l-1 3"/>'),
  tormenta: s(nubeAlta + '<path d="M13 16l-3 4h4l-2 3"/>'),
  nieve: s(nubeAlta + '<path d="M8 19h.01M12 19h.01M16 19h.01M10 22h.01M14 22h.01"/>', 2.2),
  niebla: s('<path d="M4 9h16M3 13h18M5 17h14M8 5h8"/>'),
};
