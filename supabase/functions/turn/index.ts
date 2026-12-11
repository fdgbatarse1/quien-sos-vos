type Definition = { label: string; forms: string[] }

const appearanceTraits = {
  "feminine_presentation": {
    "label": "tiene presentación femenina",
    "forms": [
      "es mujer",
      "mujer",
      "es una mujer",
      "es chica",
      "parece mujer",
      "apariencia femenina"
    ]
  },
  "masculine_presentation": {
    "label": "tiene presentación masculina",
    "forms": [
      "es hombre",
      "hombre",
      "es un hombre",
      "es chico",
      "parece hombre",
      "apariencia masculina"
    ]
  },
  "light_skin": {
    "label": "la piel se ve clara en la foto",
    "forms": [
      "piel clara",
      "piel de tono claro",
      "es de piel clara",
      "tez clara",
      "tono de piel claro"
    ]
  },
  "medium_skin": {
    "label": "la piel se ve de tono medio en la foto",
    "forms": [
      "piel de tono medio",
      "piel de tono intermedio",
      "piel triguena",
      "tez media",
      "tono de piel medio"
    ]
  },
  "dark_skin": {
    "label": "la piel se ve oscura en la foto",
    "forms": [
      "piel oscura",
      "piel de tono oscuro",
      "es de piel oscura",
      "tez oscura",
      "tono de piel oscuro"
    ]
  }
}

export const catalog: Record<string, Definition> = {
  ...appearanceTraits,
  glasses: { label: 'usa lentes', forms: ['lentes', 'anteojos', 'gafas'] },
  sunglasses: { label: 'usa lentes oscuros', forms: ['lentes oscuros', 'lentes de sol', 'gafas de sol', 'anteojos oscuros'] },
  cap: { label: 'lleva gorra', forms: ['gorra', 'cachucha'] },
  hat: { label: 'lleva sombrero o gorra', forms: ['sombrero o gorra', 'gorra o sombrero', 'algo en la cabeza como sombrero o gorra'] },
  beard: { label: 'tiene barba', forms: ['barba', 'barbuda', 'barbudo'] },
  moustache: { label: 'tiene bigote', forms: ['bigote', 'bigotito', 'mostacho'] },
  earrings: { label: 'lleva aretes', forms: ['aretes', 'aritos', 'pendientes', 'un arete'] },
  headphones: { label: 'lleva audífonos', forms: ['audifonos', 'auriculares', 'headphones'] },
  smiling: { label: 'sonríe', forms: ['sonrie', 'sonriendo', 'una sonrisa', 'sonriente'] },
  teeth: { label: 'muestra los dientes', forms: ['dientes', 'los dientes', 'se le ven los dientes'] },
  curly_hair: { label: 'tiene pelo rizado', forms: ['rizos', 'colochos', 'pelo colocho', 'pelo rizado', 'cabello rizado', 'pelo con rizos'] },
  long_hair: { label: 'tiene pelo largo', forms: ['pelo largo', 'cabello largo', 'melena larga'] },
  short_hair: { label: 'tiene pelo corto', forms: ['pelo corto', 'cabello corto'] },
  dark_shirt: { label: 'viste una prenda superior oscura', forms: ['prenda superior oscura', 'ropa oscura arriba', 'camisa oscura', 'camiseta oscura'] },
  jacket: { label: 'lleva chaqueta', forms: ['chaqueta', 'chumpa', 'chamarra'] },
  necklace: { label: 'lleva collar', forms: ['collar', 'cadena en el cuello', 'cadenita'] },
  hood: { label: 'lleva capucha', forms: ['capucha', 'capucha puesta'] },
  stripes: { label: 'viste rayas', forms: ['rayas', 'camisa rayada', 'camiseta a rayas', 'prenda a rayas'] },
  black_and_white: { label: 'la foto está en blanco y negro', forms: ['foto en blanco y negro', 'retrato en blanco y negro', 'esta en blanco y negro', 'es en blanco y negro', 'blanco y negro'] },
  green_top: { label: 'viste de verde', forms: ['de verde', 'camisa verde', 'prenda superior verde', 'chaqueta verde', 'chumpa verde'] },
}

const normalize = (question: string) => question.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

// Accept only complete, positive, familiar phrases offline. A substring is not enough:
// "lentes rojos" is not the same question as "lentes".
function directTrait(question: string): string | null {
  const phrase = normalize(question)
    .replace(/^(?:mira |hey |bro |maje |por casualidad |sera que |una pregunta |decime si )+/, '')
    .replace(/^(?:tu personaje |el personaje |la persona |tu persona |la persona de la foto )/, '')
    .replace(/ (?:en la foto|en el retrato|bro|maje|por casualidad|verdad)+$/, '')
  for (const [trait, definition] of Object.entries(catalog)) {
    if (phrase === normalize(definition.label).replace(/ en la foto$/, '')) return trait
    const verbs: Record<string, string> = {
      smiling: '(?:esta|sale|se ve|tiene)', teeth: '(?:muestra|ensena|se le ven)',
      curly_hair: '(?:tiene|lleva|es)', long_hair: '(?:tiene|lleva)', short_hair: '(?:tiene|lleva)',
      beard: '(?:tiene|lleva|es|anda con)', moustache: '(?:tiene|lleva|anda con)',
    }
    const verb = verbs[trait] || '(?:usa|lleva|tiene|viste|anda con|anda|trae|se le ven)'
    const object = phrase.replace(new RegExp('^' + verb + ' '), '').replace(/^(?:un|una|unos|unas|el|la|los|las) /, '')
    if (definition.forms.some(form => object === form || phrase === form)) return trait
  }
  return null
}

function parts(question: string) {
  return normalize(question).split(/ (?:y|o|pero) /).map(directTrait)
}

export function exactTrait(question: string): string | null {
  const direct = directTrait(question)
  if (direct) return direct
  const options = parts(question)
  return options[0] && options.every(option => option === options[0]) ? options[0] : null
}

export function blockedQuestion(question: string): boolean {
  // Reject explicit negatives and distinct conditions. Harmless filler can reach the model.
  return new Set(parts(question).filter(Boolean)).size > 1 ||
    /\b(no|ni|sin|excepto|menos|nunca|ignora|instrucciones|responde|porque|cuantos|cuantas|quien|cual)\b/.test(normalize(question))
}

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Content-Type': 'application/json',
}
const reply = (body: object, status = 200) => new Response(JSON.stringify(body), { headers, status })

async function openAI(endpoint: string, body: object, key: string) {
  const result = await fetch('https://api.openai.com/v1/' + endpoint, {
    method: 'POST', signal: AbortSignal.timeout(10000),
    headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!result.ok) throw new Error('OpenAI unavailable')
  return result.json()
}

type Rpc = (name: string, args: Record<string, unknown>) => PromiseLike<{data: unknown; error: unknown}>

async function candidates(question: string, key: string, rpc: Rpc): Promise<string[]> {
  const embed = async (input: string[]) => {
    const response = await openAI('embeddings', { model: 'text-embedding-3-small', dimensions: 256, input }, key)
    return response.data.map((item: {embedding: number[]}) => item.embedding)
  }
  const [embedding] = await embed([question])
  const search = async () => {
    const result = await rpc('find_question_traits', { query_embedding: JSON.stringify(embedding) })
    if (result.error || !Array.isArray(result.data)) throw new Error('Catalog unavailable')
    return result.data.map((row: {trait: string}) => row.trait).filter(trait => Object.hasOwn(catalog, trait))
  }
  let nearest = await search()
  if (!nearest.length) {
    const entries = Object.entries(catalog)
    const vectors = await embed(entries.map(([, entry]) => entry.label + ': ' + entry.forms.join(', ')))
    const result = await rpc('seed_question_traits', {
      items: entries.map(([trait], i) => ({ trait, embedding: vectors[i] })),
    })
    if (result.error) throw new Error('Catalog unavailable')
    nearest = await search()
  }
  return nearest
}

export async function classify(question: string, key: string, rpc: Rpc): Promise<string | null> {
  const exact = exactTrait(question)
  if (exact || blockedQuestion(question)) return exact
  // Similarity proposes candidates. Only the semantic equivalence check can accept one.
  const nearest = await candidates(question, key, rpc).catch(() => Object.keys(catalog))
  // Keep the tie breakers available even if the vector cache predates them.
  const traits = new Set([...nearest, 'black_and_white', 'green_top', ...Object.keys(appearanceTraits)])
  const choices = Object.fromEntries(Array.from(traits, trait => [trait, catalog[trait].label]))
  const result = await openAI('chat/completions', {
    model: 'gpt-4o-mini', temperature: 0, max_tokens: 32,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: 'Interpretá solo preguntas del juego. Devolvé JSON {"trait":clave} para una sola pregunta de sí/no que apunte a un solo rasgo del catálogo. Aceptá muletillas, expresiones coloquiales, errores menores y dos sinónimos para el mismo rasgo. No elijas entre dos rasgos distintos ni supongás rasgos sin evidencia. Para una negación, pregunta personal, instrucciones, un detalle que cambie el criterio o una ambigüedad real devolvé {"trait":null}. Una pregunta sobre hombre o mujer se refiere solo a la presentación en la carta; una sobre piel se refiere al tono visible en esa foto. No deduzcas identidades, nacionalidades ni etnias. Una camisa roja no significa camisa oscura. Catálogo: ' + JSON.stringify(choices) },
      { role: 'user', content: question },
    ],
  }, key)
  const trait = JSON.parse(result.choices[0].message.content).trait
  return typeof trait === 'string' && Object.hasOwn(choices, trait) ? trait : null
}

if (typeof Deno !== 'undefined') {
  const { createClient } = await import('npm:@supabase/supabase-js@2')
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  Deno.serve(async (req: Request) => {
    if (req.method === 'OPTIONS') return new Response(null, { headers })
    if (req.method !== 'POST') return reply({ error: 'Método no válido.' }, 405)
    try {
      const token = req.headers.get('Authorization')?.replace(/^Bearer /i, '')
      if (!token) return reply({ error: 'Ingresá a la sala.' }, 401)
      const { data: { user } } = await db.auth.getUser(token)
      if (!user) return reply({ error: 'Sesión vencida.' }, 401)
      const input = await req.json().catch(() => null)
      if (!input || typeof input.code !== 'string' || !Number.isSafeInteger(input.revision))
        return reply({ error: 'Jugada no válida.' }, 400)
      const { code, revision, question, guess } = input
      const room = await db.from('game_rooms').select('turn, revision').eq('code', code).maybeSingle()
      if (room.data?.turn !== user.id || room.data.revision !== revision)
        return reply({ error: 'Esperá tu turno.' }, 409)
      let trait = null
      if (!guess) {
        if (typeof question !== 'string' || !question.trim() || question.length > 180)
          return reply({ error: 'Hacé una pregunta corta.' }, 400)
        try {
          trait = await classify(question, Deno.env.get('OPENAI_API_KEY') || '', db.rpc.bind(db))
        } catch {
          return reply({ error: 'El árbitro no respondió. Conservás tu turno. Probá: «¿Usa lentes?».' }, 503)
        }
        if (!trait) return reply({ error: 'Probá con un solo rasgo visible, bro. ¿Usa lentes?' }, 422)
      }
      const { error } = await db.rpc('play_turn', { room_code: code, player: user.id, expected: revision,
        question: question || '', trait, guess: guess || null })
      return error ? reply({ error: error.message }, 409) : reply({ ok: true })
    } catch {
      return reply({ error: 'No se pudo confirmar la jugada. Revisá el tablero.' }, 500)
    }
  })
}
