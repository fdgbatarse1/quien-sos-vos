const notice = document.querySelector('#notice')
function setupNotice(event) {
  event.preventDefault()
  notice.textContent = 'La sala todavía no está habilitada en este despliegue.'
}
document.querySelector('#create').onclick = setupNotice
document.querySelector('#join').onsubmit = setupNotice
