import { createClient } from '@supabase/supabase-js'
import { matchPanel } from './match'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
const client = url && key ? createClient(url, key) : null
const notice = document.querySelector('#notice')
const roomView = document.querySelector('#room')
const buttons = document.querySelectorAll('#lobby button')
let channel
let refreshTimer

async function signIn() {
  const { data, error } = await client.auth.getSession()
  if (error) throw error
  if (!data.session) {
    const login = await client.auth.signInAnonymously()
    if (login.error) throw login.error
  }
}

async function enter(code) {
  buttons.forEach(button => { button.disabled = true })
  notice.textContent = 'Conectando…'
  try {
    if (!client) throw new Error('Falta configurar la URL y la clave pública de Supabase.')
    await signIn()
    const { data: room, error } = code
      ? await client.rpc('join_game_room', { room_code: code })
      : await client.rpc('open_game_room')
    if (error) throw error
    localStorage.setItem('lastRoom', room)
    document.querySelector('#lobby').hidden = true
    roomView.hidden = false
    roomView.innerHTML = '<h1>Sala <i></i></h1><p id="players"></p><button id="leave">Volver al inicio</button>'
    roomView.querySelector('i').textContent = room
    document.querySelector('#leave').onclick = () => {
      localStorage.removeItem('lastRoom')
      location.reload()
    }
    const start = document.createElement('button')
    start.textContent = 'Empezar partida'
    start.hidden = true
    start.onclick = async () => {
      const result = await client.rpc('start_match', { room_code: room })
      if (result.error) notice.textContent = result.error.message
      else await refresh()
    }
    const match = matchPanel(client, room, refresh, message => { notice.textContent = message })
    match.panel.hidden = true
    roomView.append(start,match.panel)
    notice.textContent = ''
    async function refresh() {
      const result = await client.from('game_rooms').select('guest').eq('code', room).single()
      if (result.error) {
        notice.textContent = 'No pude actualizar la sala. Voy a reintentar.'
        return
      }
      document.querySelector('#players').textContent = result.data.guest
        ? 'Ya están los dos en la sala.'
        : 'Compartí el código con tu rival.'
      if (!result.data.guest) return
      const snapshot = await client.rpc('match_view', { room_code: room })
      if (snapshot.error) { notice.textContent = snapshot.error.message; return }
      start.hidden = Boolean(snapshot.data)
      match.panel.hidden = !snapshot.data
      match.update(snapshot.data)
    }
    channel = client.channel('room-' + room)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'game_rooms', filter: 'code=eq.' + room }, refresh)
      .subscribe(status => { if (status === 'SUBSCRIBED') refresh() })
    refreshTimer = setInterval(refresh, 8000)
    await refresh()
  } catch (error) {
    notice.textContent = error.message
  } finally {
    buttons.forEach(button => { button.disabled = false })
  }
}

document.querySelector('#create').onclick = () => enter()
document.querySelector('#join').onsubmit = event => {
  event.preventDefault()
  enter(document.querySelector('#code').value.trim().toUpperCase())
}
const saved = localStorage.getItem('lastRoom')
if (saved) enter(saved)
window.addEventListener('pagehide', () => {
  clearInterval(refreshTimer)
  if (channel) client.removeChannel(channel)
})
