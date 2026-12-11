import { createClient } from '@supabase/supabase-js'
import { matchPanel } from './match'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
const client = url && key ? createClient(url, key) : null
const notice = document.querySelector('#notice')
const roomView = document.querySelector('#room')
const lobby = document.querySelector('#lobby')
const buttons = lobby.querySelectorAll('button')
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

async function enter(code, restoring = false) {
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
    lobby.hidden = true
    roomView.hidden = false
    roomView.innerHTML = `
      <div class="room-bar">
        <h1>Sala <strong class="room-code"></strong></h1>
        <button class="quiet copy">Copiar código</button>
        <button class="quiet leave">Volver al inicio</button>
      </div>
      <div class="waiting">
        <div class="waiting-title"><p class="tag">Sala de espera</p><h2 id="players">Conectando…</h2></div>
        <button class="primary start" hidden>Empezar partida</button>
      </div>`
    roomView.querySelector('.room-code').textContent = room
    const copy = roomView.querySelector('.copy')
    copy.onclick = async () => {
      try {
        await navigator.clipboard.writeText(room)
        copy.textContent = 'Código copiado'
      } catch {
        notice.textContent = 'Tu código de sala es ' + room + '.'
      }
    }
    roomView.querySelector('.leave').onclick = () => {
      localStorage.removeItem('lastRoom')
      location.reload()
    }
    const start = roomView.querySelector('.start')
    start.onclick = async () => {
      start.disabled = true
      try {
        const result = await client.rpc('start_match', { room_code: room })
        if (result.error) notice.textContent = result.error.message
        else {
          notice.textContent = ''
          await refresh()
        }
      } finally { start.disabled = false }
    }
    const match = matchPanel(client, room, refresh)
    match.panel.hidden = true
    roomView.append(match.panel)
    notice.textContent = ''
    let lastSeen = -1
    let syncWarning = ''
    async function refresh() {
      const result = await client.from('game_rooms').select('guest, revision').eq('code', room).single()
      if (result.error) {
        syncWarning = 'No pude actualizar la sala. Voy a reintentar.'
        notice.textContent = syncWarning
        return
      }
      if (result.data.revision < lastSeen) return
      if (syncWarning && notice.textContent === syncWarning) notice.textContent = ''
      if (!result.data.guest) {
        document.querySelector('#players').textContent = 'Compartí el código con tu rival.'
        return
      }
      const snapshot = await client.rpc('match_view', { room_code: room })
      if (snapshot.error) {
        syncWarning = snapshot.error.message
        notice.textContent = syncWarning
        return
      }
      const revision = snapshot.data?.revision ?? result.data.revision
      if (revision < lastSeen) return
      lastSeen = revision
      document.querySelector('#players').textContent = 'Ya están los dos en la sala.'
      start.hidden = Boolean(snapshot.data)
      roomView.querySelector('.waiting').hidden = Boolean(snapshot.data)
      match.panel.hidden = !snapshot.data
      if (snapshot.data && !document.body.classList.contains('playing')) {
        const controls = document.querySelector('#match-controls')
        const roomBar = roomView.querySelector('.room-bar')
        controls.append(roomBar)
        roomBar.insertBefore(match.turnBadges, roomBar.querySelector('.leave'))
        roomBar.insertBefore(match.voiceControl, roomBar.querySelector('.leave'))
        controls.hidden = false
        document.body.classList.add('playing')
      }
      match.update(snapshot.data)
    }
    channel = client.channel('room-' + room)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'game_rooms', filter: 'code=eq.' + room }, refresh)
      .subscribe(status => { if (status === 'SUBSCRIBED') refresh() })
    refreshTimer = setInterval(refresh, 8000)
    await refresh()
  } catch (error) {
    if (restoring) localStorage.removeItem('lastRoom')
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
if (saved) enter(saved, true)
window.addEventListener('pagehide', event => {
  if (event.persisted) return
  clearInterval(refreshTimer)
  if (channel) client.removeChannel(channel)
})
