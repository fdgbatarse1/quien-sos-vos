export function matchPanel(client, room, refresh) {
  const panel = document.createElement('section')
  panel.className = 'match'
  panel.innerHTML = `
    <div class="playfield">
      <div class="board-heading">
        <div><p class="tag">Tu tablero</p><h2>¿Quién queda?</h2></div>
        <p class="count"></p>
      </div>
      <div class="board" aria-label="Cartas de la partida"></div>
      <p class="tip">Para adivinar, elegí una carta en pie. Si fallás, gana tu rival.</p>
    </div>
    <aside class="chat">
      <div class="chat-head"><h2>Chat de la partida</h2>
        <label class="voice-label"><input type="checkbox" class="voice"> Narración</label></div>
      <details class="secret"><summary>Ver mi carta secreta</summary><p></p></details>
      <ol class="history" aria-label="Preguntas y respuestas"></ol>
      <p class="state" role="status"></p>
      <p class="private-notice" role="alert"></p>
      <form class="ask">
        <label for="question">Tu pregunta</label>
        <div class="input-row">
          <input id="question" maxlength="180" required autocomplete="off" placeholder="¿Usa lentes?">
          <button class="send" aria-label="Preguntar" title="Preguntar">➤</button>
        </div>
      </form>
      <button class="primary replay" hidden>Jugar otra vez</button>
    </aside>
    <dialog class="confirm">
      <form method="dialog">
        <p class="tag">Adivinar personaje</p><h2></h2><p>Si fallás, gana tu rival.</p>
        <div class="dialog-actions"><button class="secondary" value="cancel" autofocus>Volver</button><button class="primary" value="guess">Adivinar</button></div>
      </form>
    </dialog>`
  const board = panel.querySelector('.board')
  const form = panel.querySelector('.ask')
  const input = form.querySelector('input')
  const history = panel.querySelector('.history')
  const notice = panel.querySelector('.private-notice')
  const speechToggle = panel.querySelector('.voice')
  const stateText = panel.querySelector('.state')
  const dialog = panel.querySelector('.confirm')
  let current
  let busy = false
  let selected
  let renderedEvents = 0
  const speech = window.speechSynthesis
  speechToggle.disabled = !speech
  speechToggle.checked = Boolean(speech) && localStorage.getItem('narrate') === 'on'

  function narrate(text) {
    if (!speech || !speechToggle.checked || !text) return
    speech.cancel()
    const message = new SpeechSynthesisUtterance(text)
    message.lang = 'es-SV'
    speech.speak(message)
  }
  speechToggle.onchange = () => {
    localStorage.setItem('narrate', speechToggle.checked ? 'on' : 'off')
    if (speechToggle.checked) narrate(stateText.textContent)
    else speech?.cancel()
  }
  panel.querySelector('.replay').onclick = () => {
    localStorage.removeItem('lastRoom')
    location.reload()
  }

  function enableMoves() {
    const canMove = current?.myTurn && !current.winner && !busy
    for (const control of form.elements) control.disabled = !canMove
    for (const card of board.children) card.disabled = !canMove || card.classList.contains('down')
    input.placeholder = canMove ? '¿Usa lentes?' : 'Esperá tu turno…'
    if (current?.winner) input.placeholder = 'Partida terminada'
  }
  async function move(action) {
    if (busy || !current?.myTurn || current.winner) return
    busy = true
    enableMoves()
    notice.textContent = ''
    stateText.textContent = 'Confirmando la jugada…'
    try {
      const { error } = await client.functions.invoke('turn', {
        body: { code: room, revision: current.revision, ...action }
      })
      if (error) {
        const body = await error.context?.json?.().catch(() => null)
        throw new Error(body?.error || error.message)
      }
      form.reset()
    } catch (error) {
      notice.textContent = error.message
      narrate(error.message)
    } finally {
      try { await refresh() } finally {
        busy = false
        enableMoves()
        stateText.textContent = turnLabel(current)
      }
    }
  }
  form.onsubmit = event => {
    event.preventDefault()
    if (input.value.trim()) move({ question: input.value.trim() })
  }
  dialog.onclose = () => {
    if (dialog.returnValue === 'guess' && selected) move({ guess: selected.id })
    selected = null
  }

  function addCard(card) {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'card'
    button.dataset.id = card.id
    const img = document.createElement('img')
    // Keep the reviewed portrait visible if the Storage object is unavailable.
    img.addEventListener('error', () => {
      img.src = '/portraits/' + encodeURIComponent(card.photo)
    }, { once: true })
    img.src = client.storage.from('portraits').getPublicUrl(card.photo).data.publicUrl
    img.alt = ''
    img.draggable = false
    const name = document.createElement('span')
    name.className = 'card-name'
    name.textContent = card.name
    button.append(img, name)
    button.onclick = () => {
      selected = card
      dialog.returnValue = ''
      dialog.querySelector('h2').textContent = '¿Es ' + card.name + '?'
      dialog.showModal()
    }
    board.append(button)
  }

  function addMessage(author, text, role) {
    const item = document.createElement('li')
    item.className = 'message ' + role
    const who = document.createElement('strong')
    who.textContent = author
    const bubble = document.createElement('p')
    bubble.textContent = text
    item.append(who, bubble)
    history.append(item)
  }

  function turnLabel(state) {
    if (state.winner) return state.won ? '¡Ganaste, crack!' : 'Ganó tu rival.'
    return state.myTurn ? 'Te toca a vos.' : 'Le toca a tu rival.'
  }
  function update(state) {
    if (!state || (current && state.revision <= current.revision)) return
    if (!current) state.cards.forEach(addCard)
    current = state
    const secret = state.cards.find(card => card.id === state.secret)
    panel.querySelector('.secret p').textContent = secret.name
    panel.querySelector('.count').textContent = state.remaining.length + ' de ' + state.cards.length + ' en pie'
    for (const button of board.children) {
      const down = !state.remaining.includes(button.dataset.id)
      button.classList.toggle('down', down)
      button.setAttribute('aria-label', button.textContent + (down ? ', descartada' : ''))
    }
    let lastAnswer = ''
    for (let i = renderedEvents; i < state.history.length; i++) {
      const event = state.history[i]
      if (typeof event.answer !== 'boolean') {
        addMessage('Árbitro', event.message, 'referee')
        continue
      }
      const mine = (state.history.length - i) % 2 === 0 ? state.myTurn : !state.myTurn
      addMessage(mine ? 'Vos' : 'Tu rival', event.message, mine ? 'mine' : 'theirs')
      lastAnswer = (event.answer ? 'Sí. ' : 'No. ') + 'Bajé ' + event.removed + (event.removed === 1 ? ' carta.' : ' cartas.')
      addMessage('Árbitro IA', lastAnswer, 'referee')
    }
    if (renderedEvents !== state.history.length) {
      renderedEvents = state.history.length
      history.scrollTop = history.scrollHeight
    }
    stateText.textContent = turnLabel(state)
    panel.querySelector('.replay').hidden = !state.winner
    if (state.winner) form.hidden = true
    enableMoves()
    narrate([lastAnswer, stateText.textContent].filter(Boolean).join(' '))
  }
  return { panel, update }
}
