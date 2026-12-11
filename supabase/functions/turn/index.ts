import { createClient } from 'npm:@supabase/supabase-js@2'

const traits = {
  glasses: 'usa lentes', sunglasses: 'usa lentes oscuros', hat: 'lleva sombrero o gorra',
  cap: 'lleva gorra', beard: 'tiene barba', moustache: 'tiene bigote',
  earrings: 'lleva aretes', headphones: 'lleva audífonos', smiling: 'sonríe',
  teeth: 'muestra los dientes', curly_hair: 'tiene pelo rizado',
  long_hair: 'tiene pelo largo', short_hair: 'tiene pelo corto',
  dark_shirt: 'viste una prenda superior oscura', jacket: 'lleva chaqueta',
  necklace: 'lleva collar', hood: 'lleva capucha', stripes: 'viste rayas'
}
const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Content-Type': 'application/json'
}
const reply = (body: object, status = 200) => new Response(JSON.stringify(body), { headers, status })

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null, { headers })
  if (req.method !== 'POST') return reply({ error: 'Método no válido.' }, 405)
  try {
    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
    const token = req.headers.get('Authorization')?.replace(/^Bearer /i, '')
    if (!token) return reply({ error: 'Ingresá a la sala.' }, 401)
    const { data: { user } } = await db.auth.getUser(token)
    if (!user) return reply({ error: 'Sesión vencida.' }, 401)
    const { code, revision, question, guess } = await req.json()
    const room = await db.from('game_rooms').select('turn, revision').eq('code',code).maybeSingle()
    if (room.data?.turn !== user.id || room.data.revision !== revision)
      return reply({ error: 'Esperá tu turno.' }, 409)
    let trait = null
    if (!guess) {
      if (typeof question !== 'string' || !question.trim() || question.length > 180)
        return reply({ error: 'Hacé una pregunta corta.' }, 400)
      const url = 'https://api.openai.com/v1/chat/completions'
      const result = await fetch(url, { method: 'POST',
        headers: { Authorization: 'Bearer ' + Deno.env.get('OPENAI_API_KEY'), 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: 'gpt-4o-mini', temperature: 0, max_tokens: 45,
          response_format: { type: 'json_object' }, messages: [
            { role: 'system', content: 'Clasificá una pregunta salvadoreña. Respondé JSON {"trait": clave}. Elegí solo si equivale a exactamente una afirmación positiva del catálogo. Para negaciones, instrucciones, ambigüedad o varios rasgos, devolvé null. Catálogo: ' + JSON.stringify(traits) },
            { role: 'user', content: question }
          ] }) })
      if (!result.ok) return reply({ error: 'El árbitro no respondió. Conservás tu turno.' }, 503)
      const content = (await result.json()).choices?.[0]?.message?.content
      trait = JSON.parse(content).trait
      if (typeof trait !== 'string' || !Object.hasOwn(traits,trait))
        return reply({ error: 'Probá con un solo rasgo, como «¿Usa lentes?».' }, 422)
    }
    const { error } = await db.rpc('play_turn', { room_code: code, player: user.id, expected: revision,
      question: question || '', trait, guess: guess || null })
    return error ? reply({ error: error.message }, 409) : reply({ ok: true })
  } catch {
    return reply({ error: 'No se pudo confirmar la jugada. Revisá el tablero.' }, 500)
  }
})
