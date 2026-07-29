// Preload kept minimal — renderer stays a normal web app with localStorage.
window.addEventListener('DOMContentLoaded', () => {
  document.documentElement.classList.add('is-electron')
})
