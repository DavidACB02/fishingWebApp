#!/usr/bin/env python3
"""
Construye src/cuencas/guadalquivir-geo.js a partir de los datos públicos de la
Confederación Hidrográfica del Guadalquivir (servicio WFS de su IDE):

  https://idechg.chguadalquivir.es/geoserver/ggiscloud_root/ows
    · rios_con_nombre   -> cauces (tools/datos-chg/rios.json, simplificados a ~40 m)
    · embalses          -> contornos de los embalses (tools/datos-chg/embalses.json)
    · explotacion_saih  -> puntos de control del SAIH (tools/datos-chg/puntos_saih.json)

Para cada río del catálogo calcula, en cada vértice, la distancia en km hasta su
desembocadura (siguiendo el cauce). Con eso la app sabe qué está río arriba y qué río abajo
de cualquier punto: qué estación es la más cercana y qué embalses influyen.

Uso:  python3 tools/construir-geo.py
"""
import json, math, re, unicodedata, heapq, os, sys

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
D = os.path.join(RAIZ, "tools", "datos-chg")

def plano(t):
    return unicodedata.normalize("NFD", t or "").encode("ascii", "ignore").decode().lower().strip()

def km(a, b):  # (lon, lat)
    k = math.cos(math.radians((a[1] + b[1]) / 2))
    return math.hypot((a[0] - b[0]) * k, a[1] - b[1]) * 111.2

def dist_seg(p, a, b):
    """distancia (km) de p al segmento ab y fracción t de la proyección"""
    k = math.cos(math.radians(p[1]))
    ax, ay, bx, by, px, py = a[0] * k, a[1], b[0] * k, b[1], p[0] * k, p[1]
    dx, dy = bx - ax, by - ay
    L = dx * dx + dy * dy
    t = 0 if L == 0 else max(0, min(1, ((px - ax) * dx + (py - ay) * dy) / L))
    return math.hypot(px - (ax + t * dx), py - (ay + t * dy)) * 111.2, t

# ------------------------------------------------------------------ catálogo
cat_src = open(os.path.join(RAIZ, "src", "cuencas", "guadalquivir-catalogo.js"), encoding="utf-8").read()
def bloque(nombre):
    m = re.search(r"export const " + nombre + r" = (\[.*?\]);", cat_src, re.S)
    txt = re.sub(r"//[^\n]*", "", m.group(1))
    return json.loads(re.sub(r",\s*\]", "]", txt))
EMBALSES = bloque("EMBALSES")
RIOS = bloque("RIOS")
RIO = {r["id"]: r for r in RIOS}

# nombre(s) del río en la capa "rios_con_nombre" de la CHG
NOMBRES_CHG = {
    "guadalquivir": ["Río Guadalquivir"], "genil": ["Río Genil"], "guadiana-menor": ["Río Guadiana Menor"],
    "guadalimar": ["Río Guadalimar"], "guadalbullon": ["Río Guadalbullón"], "guadajoz": ["Río Guadajoz"],
    "jandula": ["Río Jándula"], "rumblar": ["Río Rumblar"], "yeguas": ["Río de las Yeguas", "Río de las Yeguas - SEVILLA"],
    "arenoso": ["Río Arenoso", "Arroyo Arenoso - CORDOBA"], "martin-gonzalo": ["Arroyo de Martín Gonzalo - CORDOBA"],
    "guadalmellato": ["Río Guadalmellato"], "guadiato": ["Río Guadiato"], "bembezar": ["Río Bembézar"],
    "retortillo": ["Río Retortillo"], "guadalbacar": ["Arroyo de Guadalbacar"], "corbones": ["Río Corbones"],
    "rivera-huesna": ["Rivera de Huesna"], "viar": ["Río Viar"], "rivera-huelva": ["Rivera de Huelva"],
    "guadiamar": ["Río Guadiamar"], "guadaira": ["Río Guadaira"], "aguascebas": ["Arroyo de Aguascebas Grande"],
    "salado-moron": ["Arroyo Salado de Morón"], "guadiel": ["Río de Guadiel"], "guardal": ["Río Guardal"],
    "castril": ["Río Castril"], "guadalentin": ["Río Guadalentín"], "fardes": ["Río Fardes"],
    "guadahortuna": ["Río Guadahortuna"], "guadalmena": ["Río Guadalmena"], "guadalen": ["Río Guadalén"],
    "danador": ["Río Dañador"], "guarrizas": ["Río Guarrizas"], "quiebrajano": ["Río Quiebrajano"],
    "viboras": ["Río Víboras"], "fresneda": ["Río Fresneda"], "montoro": ["Río Montoro"],
    "guadanuno": ["Río Guadanuño"], "aguas-blancas": ["Río de Aguas Blancas"], "cubillas": ["Río Cubillas"],
    "colomera": ["Río Colomera"], "cacin": ["Río Cacín"], "rivera-cala": ["Rivera de Cala"],
    "guadix": ["Río Guadix"], "jandulilla": ["Río Jandulilla"], "dilar": ["Río Dilar"], "monachil": ["Río Monachil"],
    "darro": ["Río Darro"], "riofrio": ["Río Frío"], "anzur": ["Río Anzur"], "cabra": ["Río de Cabra"],
    "blanco": ["Río Blanco"], "frailes": ["Río Frailes"], "ojailen": ["Río Ojailén"], "cazorla": ["Río de Cazorla"],
    "cambil": ["Río de Cambil"], "eliche": ["Río Eliche"], "san-juan": ["Río de San Juan"], "grande": ["Río Grande"],
    "beas": ["Río de Beas", "Río Beas"],
}
# cómo aparece el río en los nombres de las estaciones del SAIH ("A15 Río Genil en Loja")
NOMBRE_EN_SAIH = {
    "riofrio": ["rio riofrio", "rio rio frio"], "rivera-huesna": ["rio rivera de huesna"], "rivera-huelva": ["rio rivera de huelva"],
    "rivera-cala": ["rio rivera de cala"], "aguascebas": ["arroyo de aguascebas grande"], "martin-gonzalo": ["arroyo martin gonzalo"],
    "yeguas": ["rio de las yeguas"], "beas": ["rio de beas"], "aguas-blancas": ["rio de aguas blancas"],
    "san-juan": ["rio san juan"], "guadiel": ["rio guadiel"],
}
DESEMBOCADURA_GUADALQUIVIR = (-6.36, 36.79)   # Sanlúcar de Barrameda

rios_chg = json.load(open(os.path.join(D, "rios.json"), encoding="utf-8"))
puntos = json.load(open(os.path.join(D, "puntos_saih.json"), encoding="utf-8"))
emb_chg = json.load(open(os.path.join(D, "embalses.json"), encoding="utf-8"))
PUNTO = {p[0]: p for p in puntos}

# ------------------------------------------------------------------ estaciones por río (por su nombre)
def rio_de_estacion(nombre):
    n = plano(re.sub(r"^[A-Z]\d{2}\s+", "", nombre))
    n = re.sub(r"\s+en\s+.*$", "", n).strip()
    mejor = None
    for r in RIOS:
        claves = NOMBRE_EN_SAIH.get(r["id"], []) + ["rio " + plano(r["nombre"]), "arroyo " + plano(r["nombre"])]
        for c in claves:
            if n == c and (mejor is None or len(c) > mejor[1]):
                mejor = (r["id"], len(c))
    return mejor[0] if mejor else None

ESTACIONES = {}   # codigo -> (rio, lon, lat, nombre)
for cod, nombre, tipo, lat, lon, muni, prov in puntos:
    if tipo not in ("Aforo", "Marco de control"):
        continue
    r = rio_de_estacion(nombre)
    if r:
        ESTACIONES[cod] = {"rio": r, "p": (lon, lat), "nombre": nombre}
# centrales fluyentes sobre ríos del catálogo (el nombre no dice el río)
CENTRALES = {"H03": "guadalquivir", "H04": "guadalquivir", "H05": "guadalquivir", "H06": "guadalquivir",
             "H07": "guadalquivir", "H08": "guadalquivir", "H09": "guadalquivir", "H26": "guadalquivir",
             "H10": "genil", "H01": "viar"}
for cod, r in CENTRALES.items():
    if cod in PUNTO:
        ESTACIONES[cod] = {"rio": r, "p": (PUNTO[cod][4], PUNTO[cod][3]), "nombre": PUNTO[cod][1]}

# el resto de centrales fluyentes: se asignan al cauce del catálogo que pasa por ellas
CENTRALES_AUTO = [p for p in puntos if p[2] == "Central Hid. Fluyente" and p[0] not in CENTRALES]

PRESAS = {}
for e in EMBALSES:
    p = PUNTO.get(e["id"])
    PRESAS[e["id"]] = (p[4], p[3]) if p else (e["lon"], e["lat"])

# ------------------------------------------------------------------ geometría de cada río
def componentes(lineas, tol=0.6):
    """agrupa las líneas que se tocan (extremos a menos de tol km)"""
    n = len(lineas); padre = list(range(n))
    def f(i):
        while padre[i] != i:
            padre[i] = padre[padre[i]]; i = padre[i]
        return i
    ext = [(l[0], l[-1]) for l in lineas]
    for i in range(n):
        for j in range(i + 1, n):
            if any(km(a, b) < tol for a in ext[i] for b in ext[j]) or any(km(a, b) < tol for a in (lineas[j][0], lineas[j][-1]) for b in lineas[i][::max(1, len(lineas[i]) // 50)]):
                padre[f(i)] = f(j)
    g = {}
    for i in range(n):
        g.setdefault(f(i), []).append(lineas[i])
    return list(g.values())

def dist_a_lineas(p, lineas):
    best = 1e9
    for l in lineas:
        for a, b in zip(l, l[1:]):
            d, _ = dist_seg(p, a, b)
            if d < best: best = d
    return best

GEO = {}
avisos = []
for r in RIOS:
    rid = r["id"]
    lineas = []
    for nom in NOMBRES_CHG.get(rid, []):
        lineas += [[tuple(p) for p in l] for l in rios_chg.get(nom, []) if len(l) >= 2]
    if not lineas:
        avisos.append(f"{rid}: sin cauce en la CHG"); continue
    anclas = [v["p"] for v in ESTACIONES.values() if v["rio"] == rid] + [PRESAS[e["id"]] for e in EMBALSES if e["rio"] == rid]
    comps = componentes(lineas)
    if anclas:
        # solo los tramos que pasan cerca de sus estaciones o presas (hay ríos homónimos en otras zonas)
        buenos = [c for c in comps if min(dist_a_lineas(a, c) for a in anclas) < 2.5]
        if not buenos:
            avisos.append(f"{rid}: ningún tramo pasa cerca de sus estaciones/presas"); continue
        comps = buenos
    elif len(comps) > 1:
        avisos.append(f"{rid}: {len(comps)} ríos con ese nombre y nada para elegir; se descarta"); continue
    GEO[rid] = [l for c in comps for l in c]

# ------------------------------------------------------------------ distancia a la desembocadura (Dijkstra)
def grafo(lineas, tol=0.35):
    nodos = []; ady = {}; indice = {}
    def nodo(p):
        k = (round(p[0], 5), round(p[1], 5))
        if k not in indice:
            indice[k] = len(nodos); nodos.append(p)
        return indice[k]
    ids = []
    for l in lineas:
        il = [nodo(p) for p in l]; ids.append(il)
        for a, b in zip(il, il[1:]):
            d = km(nodos[a], nodos[b])
            ady.setdefault(a, []).append((b, d)); ady.setdefault(b, []).append((a, d))
    # une extremos sueltos cercanos (huecos de la simplificación o del dibujo)
    extremos = {i for il in ids for i in (il[0], il[-1])}
    for a in extremos:
        for b in range(len(nodos)):
            if abs(nodos[a][1] - nodos[b][1]) > 0.004: continue
            if a != b and km(nodos[a], nodos[b]) < tol:
                d = km(nodos[a], nodos[b])
                ady.setdefault(a, []).append((b, d)); ady.setdefault(b, []).append((a, d))
    return nodos, ady, ids

def dijkstra(nodos, ady, origen):
    dist = {origen: 0.0}; h = [(0.0, origen)]
    while h:
        d, u = heapq.heappop(h)
        if d > dist.get(u, 1e18): continue
        for v, w in ady.get(u, []):
            nd = d + w
            if nd < dist.get(v, 1e18):
                dist[v] = nd; heapq.heappush(h, (nd, v))
    return dist

def conectar_todo(nodos, ady, origen):
    """si quedan trozos sin conexión, se unen por el par de puntos más cercano"""
    while True:
        alc = dijkstra(nodos, ady, origen)
        fuera = [i for i in range(len(nodos)) if i not in alc]
        if not fuera: return alc
        best = None
        sa = list(alc.keys())[::max(1, len(alc) // 400)] + [i for i in alc if len(ady.get(i, [])) == 1]
        for i in fuera:
            for j in sa:
                d = km(nodos[i], nodos[j])
                if best is None or d < best[0]: best = (d, i, j)
        d, i, j = best
        ady.setdefault(i, []).append((j, d)); ady.setdefault(j, []).append((i, d))

def proyectar(p, geo):
    """(distancia km al cauce, km a la desembocadura del punto proyectado)"""
    best = (1e9, None)
    for l in geo:
        for a, b in zip(l, l[1:]):
            d, t = dist_seg(p, a, b)
            if d < best[0]:
                best = (d, a[2] + (b[2] - a[2]) * t)
    return best

# orden: primero el río principal y luego cada afluente después de su padre
orden = []
def visitar(rid):
    if rid in orden or rid not in RIO: return
    if RIO[rid]["padre"]: visitar(RIO[rid]["padre"])
    orden.append(rid)
for r in RIOS: visitar(r["id"])

GEO_DM = {}
CONFLUENCIA = {}   # rid -> km de la desembocadura en el río padre
for rid in orden:
    if rid not in GEO: continue
    lineas = GEO[rid]
    nodos, ady, ids = grafo(lineas)
    padre = RIO[rid]["padre"]
    if not padre:
        boca = min(range(len(nodos)), key=lambda i: km(nodos[i], DESEMBOCADURA_GUADALQUIVIR))
    elif padre in GEO_DM:
        # la desembocadura es el punto del río más cercano a su río padre
        cand = sorted({i for il in ids for i in (il[0], il[-1])})
        boca = min(cand, key=lambda i: proyectar(nodos[i], GEO_DM[padre])[0])
        dpad, dm = proyectar(nodos[boca], GEO_DM[padre])
        CONFLUENCIA[rid] = round(dm, 2)
        if dpad > 3: avisos.append(f"{rid}: su desembocadura queda a {dpad:.1f} km del {padre} (revisar)")
    else:
        # el padre no tiene cauce: se toma como boca el extremo más bajo... aproximado
        boca = min(range(len(nodos)), key=lambda i: nodos[i][1])
        avisos.append(f"{rid}: su río padre {padre} no tiene cauce; distancias relativas a un extremo")
    dist = conectar_todo(nodos, ady, boca)
    GEO_DM[rid] = [[(p[0], p[1], dist[i]) for p, i in zip(l, il)] for l, il in zip(lineas, ids)]

for cod, nombre, tipo, lat, lon, muni, prov in CENTRALES_AUTO:
    cerca = sorted((proyectar((lon, lat), GEO_DM[r])[0], r) for r in GEO_DM)
    if cerca and cerca[0][0] < 1.2:
        ESTACIONES[cod] = {"rio": cerca[0][1], "p": (lon, lat), "nombre": nombre}

# ------------------------------------------------------------------ comprobaciones del catálogo
for e in EMBALSES:
    if e["rio"] not in GEO_DM:
        continue
    d, dm = proyectar(PRESAS[e["id"]], GEO_DM[e["rio"]])
    if d > 1.5:
        avisos.append(f"{e['id']} {e['nombre']}: la presa queda a {d:.1f} km del cauce del {e['rio']}")
for cod, v in ESTACIONES.items():
    if v["rio"] in GEO_DM:
        d, _ = proyectar(v["p"], GEO_DM[v["rio"]])
        if d > 1.5: avisos.append(f"{cod} {v['nombre']}: a {d:.1f} km del cauce")

# ------------------------------------------------------------------ embalses: contornos
def norm_emb(n):
    n = plano(n)
    m = re.match(r"^(.*), (el|la|los|las)( \(.*\))?$", n)
    if m: n = m.group(2) + " " + m.group(1) + (m.group(3) or "")
    return n

def en_poligono(p, anillo):
    x, y = p; dentro = False
    for (x1, y1), (x2, y2) in zip(anillo, anillo[1:] + anillo[:1]):
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1: dentro = not dentro
    return dentro

def dist_poligono(p, anillos):
    if any(en_poligono(p, a) for a in anillos): return 0.0
    return min(dist_seg(p, a, b)[0] for an in anillos for a, b in zip(an, an[1:] + an[:1]))

def simplificar(pts, eps):
    if len(pts) < 3: return pts
    (x1, y1), (x2, y2) = pts[0][:2], pts[-1][:2]
    dx, dy = x2 - x1, y2 - y1; L = math.hypot(dx, dy)
    dmax, idx = 0, 0
    for i in range(1, len(pts) - 1):
        x, y = pts[i][:2]
        d = math.hypot(x - x1, y - y1) if L < 1e-12 else abs(dy * x - dx * y + x2 * y1 - y2 * x1) / L
        if d > dmax: dmax, idx = d, i
    if dmax > eps:
        return simplificar(pts[:idx + 1], eps)[:-1] + simplificar(pts[idx:], eps)
    return [pts[0], pts[-1]]

def simplificar_anillo(an, eps):
    m = len(an) // 2
    s = simplificar(an[:m + 1], eps)[:-1] + simplificar(an[m:] + [an[0]], eps)[:-1]
    return s if len(s) >= 4 else an

CONTORNOS = {}
usados = set()
for e in EMBALSES:
    presa = PRESAS[e["id"]]
    clave = norm_emb(e["nombre"])
    cands = []
    for i, c in enumerate(emb_chg):
        if i in usados: continue
        anillos = [[tuple(p) for p in r] for r in c["r"]]
        d = dist_poligono(presa, anillos)
        nombre_ok = plano(c["n"]).split(" (")[0] in clave or clave.split(" (")[0] in norm_emb(c["n"])
        if "(derivacion)" in plano(c["n"]) or "contraembalse" in plano(c["n"]) or "balsa" in plano(c["n"]):
            nombre_ok = nombre_ok and ("derivacion" in clave or "contraembalse" in clave)
        cands.append((0 if nombre_ok else 1, d, i, anillos, c["n"]))
    cands.sort(key=lambda x: (x[0], x[1]))
    ok, d, i, anillos, n = cands[0]
    if d > 2.5:
        avisos.append(f"{e['id']} {e['nombre']}: sin contorno cercano (mejor: {n} a {d:.1f} km)"); continue
    usados.add(i)
    # se guardan simplificados a ~50 m: suficiente para saber si estás en la orilla
    CONTORNOS[e["id"]] = [[[round(x, 4), round(y, 4)] for x, y in simplificar_anillo(an, 0.0005)] for an in anillos]
    print(f"  contorno {e['id']} {e['nombre']} <- {n} ({d:.2f} km de la presa)")

# ------------------------------------------------------------------ salida
def r5(v): return round(v, 5)
def lugar_de(nombre):
    n = re.sub(r"^[A-Z]\d{2}\s+", "", nombre)
    m = re.search(r"\sen\s+(.*)$", n)
    return m.group(1) if m else re.sub(r"^Central de\s+", "", n)
salida = {
    "rios": {rid: [[[round(x, 4), round(y, 4), round(dm, 1)] for x, y, dm in l] for l in ls] for rid, ls in GEO_DM.items()},
    "confluencias": CONFLUENCIA,
    "estaciones": {cod: {"rio": v["rio"], "lugar": lugar_de(v["nombre"]), "lon": r5(v["p"][0]), "lat": r5(v["p"][1]),
                         "km": round(proyectar(v["p"], GEO_DM[v["rio"]])[1], 2) if v["rio"] in GEO_DM else None}
                   for cod, v in sorted(ESTACIONES.items())},
    "presas": {eid: {"lon": r5(p[0]), "lat": r5(p[1]),
                     "km": round(proyectar(p, GEO_DM[next(e["rio"] for e in EMBALSES if e["id"] == eid)])[1], 2)
                     if next(e["rio"] for e in EMBALSES if e["id"] == eid) in GEO_DM else None}
               for eid, p in PRESAS.items()},
    "contornos": CONTORNOS,
}
cab = ("// GENERADO por tools/construir-geo.py — no editar a mano.\n"
       "// Fuente: IDE de la Confederación Hidrográfica del Guadalquivir (cauces, embalses y puntos SAIH).\n"
       "// rios[id] = tramos [[lon, lat, km hasta la desembocadura], ...]\n")
with open(os.path.join(RAIZ, "src", "cuencas", "guadalquivir-geo.js"), "w", encoding="utf-8") as f:
    f.write(cab + "export const GEO = " + json.dumps(salida, ensure_ascii=False, separators=(",", ":")) + ";\n")

print(f"ríos con cauce: {len(GEO_DM)}/{len(RIOS)} · estaciones: {len(ESTACIONES)} · contornos: {len(CONTORNOS)}/{len(EMBALSES)}")
print("vértices:", sum(len(l) for ls in GEO_DM.values() for l in ls))
print("Guadalquivir: longitud hasta la boca desde su punto más alto:", round(max(p[2] for l in GEO_DM["guadalquivir"] for p in l), 1), "km")
for a in avisos: print("AVISO:", a)
