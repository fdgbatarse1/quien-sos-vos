export function matchPanel(client, room, refresh, report) {
  const panel = document.createElement('section')
  panel.innerHTML = '<p class="state"></p><label><input type="checkbox" class="voice"> Narración</label><div class="board"></div><h2>Chat de la partida</h2><ol></ol><form><label>Tu pregunta <input maxlength="180" required placeholder="¿Usa lentes?"></label><button>Preguntar</button></form>'
  const board = panel.querySelector('.board')
  const form = panel.querySelector('form')
  let current, busy = false
  async function move(input) {
    if (busy || !current?.myTurn || current.winner) return
    busy = true
    try {
      const { error } = await client.functions.invoke('turn', { body: { code: room, revision: current.revision, ...input } })
      if (error) {
        const body = await error.context?.json?.().catch(() => null)
        report(body?.error || error.message)
      } else {
        form.reset()
        report('')
      }
      await refresh()
    } finally { busy = false }
  }
  form.onsubmit = event => { event.preventDefault(); move({ question: form.querySelector('input').value }) }
  function update(state) {
    if (!state || (current && state.revision <= current.revision)) return
    current = state
    const secret = state.cards.find(card => card.id === state.secret)
    const status = state.winner ? (state.won ? '¡Ganaste!' : 'Ganó tu rival.')
      : (state.myTurn ? 'Te toca a vos.' : 'Le toca a tu rival.')
    panel.querySelector('.state').textContent = status + ' Tu carta secreta: ' + secret.name + '. En pie: ' + state.remaining.length + '.'
    for (const card of state.cards) {
      let button = board.querySelector('[data-id="' + card.id + '"]')
      if (!button) {
        button = document.createElement('button')
        button.dataset.id = card.id
        button.className = 'card'
        const img = document.createElement('img')
        img.src = client.storage.from('portraits').getPublicUrl(card.photo).data.publicUrl
        img.alt = ''
        button.append(img,document.createTextNode(card.name))
        button.onclick = () => {
          if (confirm('¿Adivinás que es ' + card.name + '? Si fallás, gana tu rival.')) move({ guess: card.id })
        }
        board.append(button)
      }
      const down = !state.remaining.includes(card.id)
      button.classList.toggle('down',down)
      button.disabled = down || !state.myTurn || Boolean(state.winner)
    }
    const history = panel.querySelector('ol')
    history.replaceChildren()
    for (const event of state.history) {
      const li = document.createElement('li')
      li.textContent = event.message + (event.answer == null ? '' : ' ' + (event.answer ? 'Sí' : 'No') + '. Bajaron ' + event.removed + '.')
      history.append(li)
    }
    for (const control of form.elements) control.disabled = !state.myTurn || Boolean(state.winner)
    if (panel.querySelector('.voice').checked && window.speechSynthesis) {
      const speech = new SpeechSynthesisUtterance((history.lastChild?.textContent || '') + ' ' + status)
      speech.lang = 'es-SV'
      window.speechSynthesis.speak(speech)
    }
  }
  return { panel, update }
}
