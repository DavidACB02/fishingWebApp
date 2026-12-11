/* Fase de la Luna calculada en el propio dispositivo (no necesita conexión).
   Posiciones de baja precisión del Sol y la Luna (Astronomical Almanac): error de unos
   0,3° de elongación, es decir, menos de una hora en el instante de cada fase. */

const RAD = Math.PI / 180;
const norm = (x) => ((x % 360) + 360) % 360;

// Elongación Luna-Sol en grados: 0 = nueva, 90 = cuarto creciente, 180 = llena, 270 = cuarto menguante
export function elongacion(date) {
  const T = (date.getTime() / 86400000 + 2440587.5 - 2451545.0) / 36525;
  const s = (a, b) => Math.sin((a + b * T) * RAD);
  const luna = 218.32 + 481267.881 * T
    + 6.29 * s(135.0, 477198.87) - 1.27 * s(259.3, -413335.36) + 0.66 * s(235.7, 890534.22)
    + 0.21 * s(269.9, 954397.74) - 0.19 * s(357.5, 35999.05) - 0.11 * s(186.5, 966404.03);
  const g = 357.528 + 35999.05 * T;
  const sol = 280.46 + 36000.771 * T + 1.915 * Math.sin(g * RAD) + 0.02 * Math.sin(2 * g * RAD);
  return norm(luna - sol);
}

function nombreFase(e) {
  if (e < 6 || e > 354) return "Luna nueva";
  if (e < 84) return "Creciente";
  if (e <= 96) return "Cuarto creciente";
  if (e < 174) return "Gibosa creciente";
  if (e <= 186) return "Luna llena";
  if (e < 264) return "Gibosa menguante";
  if (e <= 276) return "Cuarto menguante";
  return "Menguante";
}

// Próximo instante en que la elongación alcanza "objetivo" (0 = nueva, 180 = llena)
export function proxima(objetivo, desde = new Date()) {
  const falta = (d) => norm(objetivo - elongacion(d)); // grados que quedan
  let t = desde.getTime();
  // la Luna gana ~12,19° al día: se avanza y se afina por bisección
  let a = t, b = t + (falta(desde) / 12.19) * 86400000 + 2 * 86400000;
  for (let i = 0; i < 40; i++) {
    const m = (a + b) / 2;
    // antes del instante "falta" es pequeño y positivo; justo después salta a ~360
    if (falta(new Date(m)) < 180 && m < b && falta(new Date(m)) <= falta(new Date(a))) a = m; else b = m;
  }
  return new Date((a + b) / 2);
}

export function luna(date = new Date()) {
  const e = elongacion(date);
  return {
    elongacion: e,
    iluminacion: (1 - Math.cos(e * RAD)) / 2,
    creciente: e < 180,
    nombre: nombreFase(e),
    edad_dias: (e / 360) * 29.530588853,
    proxima_llena: proxima(180, date),
    proxima_nueva: proxima(0, date),
  };
}

// Dibujo del disco: parte iluminada a la derecha si crece (hemisferio norte)
export function svgLuna(e, size = 84) {
  const R = 40, cx = 50, cy = 50;
  const rx = Math.abs(Math.cos(e * RAD)) * R;
  const crece = e < 180;
  const gibosa = e > 90 && e < 270;
  // semicírculo del lado iluminado + terminador elíptico
  const lado = crece ? 1 : 0;
  const term = crece ? (gibosa ? 1 : 0) : (gibosa ? 0 : 1);
  const d = `M ${cx} ${cy - R} A ${R} ${R} 0 0 ${lado} ${cx} ${cy + R} A ${rx.toFixed(2)} ${R} 0 0 ${term} ${cx} ${cy - R} Z`;
  return `<svg class="disco" viewBox="0 0 100 100" width="${size}" height="${size}" role="img" aria-label="Fase de la Luna">
    <circle cx="50" cy="50" r="40" fill="#27363d"/>
    <path d="${d}" fill="#f2ecd9"/>
    <circle cx="50" cy="50" r="40" fill="none" stroke="rgba(120,140,150,.5)" stroke-width="1"/>
  </svg>`;
}
