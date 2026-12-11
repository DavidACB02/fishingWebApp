// POST /api/identify  -> identifica la especie de una foto con Workers AI
// Body: { photo: "data:image/...;base64,...", species: [{id, n, s}, ...] }
// Respuesta: { id, name, raw }
//
// Binding esperado: AI (Workers AI)

const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });

function decodeDataUrl(dataUrl) {
  const m = /^data:([^;]+);base64,(.*)$/s.exec(dataUrl || "");
  if (!m) return null;
  const bin = atob(m[2]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

export async function onRequestPost({ request, env }) {
  if (!env.AI) return json({ error: "ai_not_bound" }, 500);

  let body;
  try { body = await request.json(); } catch { return json({ error: "invalid_json" }, 400); }

  const bytes = decodeDataUrl(body.photo);
  if (!bytes) return json({ error: "no_image" }, 400);

  const species = Array.isArray(body.species) ? body.species : [];
  if (!species.length) return json({ error: "no_species_list" }, 400);

  const nombres = species.map((s) => s.n).join(", ");

  const prompt =
    "Eres un experto en identificación de peces y mariscos de aguas de España. " +
    "Observa la foto e identifica el animal principal. " +
    "Elige de la siguiente lista el nombre que MEJOR encaje y responde en una sola línea con ese nombre " +
    "(tal cual aparece en la lista) seguido de su nombre científico entre paréntesis si lo conoces. " +
    "Da tu mejor estimación aunque no estés totalmente seguro; evita responder 'desconocido' salvo que en la foto no haya ningún pez ni marisco.\n\n" +
    "Lista de especies posibles: " + nombres;

  const imageArr = [...bytes];
  const attempts = [
    { model: "@cf/meta/llama-3.2-11b-vision-instruct", input: { prompt, image: imageArr, max_tokens: 40 } },
    { model: "@cf/llava-hf/llava-1.5-7b-hf",            input: { prompt, image: imageArr, max_tokens: 60 } },
    { model: "@cf/unum/uform-gen2-qwen-500m",           input: { prompt, image: imageArr, max_tokens: 60 } },
  ];

  let raw = "", usedModel = null;
  const errors = [];
  for (const a of attempts) {
    try {
      const result = await env.AI.run(a.model, a.input);
      raw = (result && (result.response || result.description || result.text) || "").toString();
      usedModel = a.model;
      break;
    } catch (err) {
      errors.push(a.model.split("/").pop() + ": " + String(err && err.message || err));
    }
  }

  if (usedModel === null) {
    return json({ error: "ai_failed", detail: errors.join(" | ").slice(0, 300) }, 502);
  }

  // Normaliza: minúsculas y sin acentos
  const norm = (t) => (t || "").toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const low = norm(raw);

  // Puntúa cada especie por coincidencias de palabras (nombre común y científico)
  const STOP = new Set(["comun","rio","roca","fango","norte","del","de","la","el","pez"]);
  let best = null, bestScore = 0;
  for (const s of species) {
    let score = 0;
    if (low.includes(norm(s.id))) score += 3;
    const nameWords = norm(s.n).split(/[\s/()]+/).filter((w) => w.length > 3 && !STOP.has(w));
    for (const w of nameWords) if (low.includes(w)) score += 2;
    const sciWords = norm(s.s).split(/\s+/).filter((w) => w.length > 3);
    for (const w of sciWords) if (low.includes(w)) score += 2; // género o especie latina
    if (score > bestScore) { bestScore = score; best = s; }
  }
  const match = bestScore > 0 ? best : null;

  return json({
    id: match ? match.id : null,
    name: match ? match.n : null,
    raw: raw.trim().slice(0, 140),
    model: usedModel,
  });
}
