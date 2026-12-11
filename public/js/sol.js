/* Salida y puesta del Sol calculadas en el dispositivo (ecuación del amanecer con las
   correcciones habituales de anomalía y ecuación del centro; error de 1-2 minutos). */

const RAD = Math.PI / 180;
const DIA = 86400000, J1970 = 2440588, J2000 = 2451545;
const OBLICUIDAD = RAD * 23.4397;

const aJuliano = (d) => d.valueOf() / DIA - 0.5 + J1970;
const deJuliano = (j) => new Date((j + 0.5 - J1970) * DIA);

function horas(fecha, lat, lon) {
  const lw = RAD * -lon, phi = RAD * lat;
  const d = aJuliano(fecha) - J2000;
  const n = Math.round(d - 0.0009 - lw / (2 * Math.PI));
  const ds = 0.0009 + lw / (2 * Math.PI) + n;
  const M = RAD * (357.5291 + 0.98560028 * ds);
  const C = RAD * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M));
  const L = M + C + RAD * 102.9372 + Math.PI;
  const dec = Math.asin(Math.sin(OBLICUIDAD) * Math.sin(L));
  const mediodia = J2000 + ds + 0.0053 * Math.sin(M) - 0.0069 * Math.sin(2 * L);
  const momento = (alturaGrados) => {
    const h = RAD * alturaGrados;
    const cosw = (Math.sin(h) - Math.sin(phi) * Math.sin(dec)) / (Math.cos(phi) * Math.cos(dec));
    if (cosw < -1 || cosw > 1) return [null, null];
    const w = Math.acos(cosw);
    const a = 0.0009 + (w + lw) / (2 * Math.PI) + n;
    const puesta = J2000 + a + 0.0053 * Math.sin(M) - 0.0069 * Math.sin(2 * L);
    return [deJuliano(mediodia - (puesta - mediodia)), deJuliano(puesta)];
  };
  const [sale, pone] = momento(-0.833);       // borde del disco con refracción
  const [primeraLuz, ultimaLuz] = momento(-6); // crepúsculo civil
  return { mediodia: deJuliano(mediodia), sale, pone, primeraLuz, ultimaLuz };
}

// Horas del Sol para el día de "fecha" (se calcula a las 12:00 locales)
export function sol(fecha, lat, lon) {
  const f = new Date(fecha); f.setHours(12, 0, 0, 0);
  return horas(f, lat, lon);
}
