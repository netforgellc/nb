// If the game can't start, it says so and offers to try again. Imported first, so that it also hears about the rest.
const button = document.getElementById('go') as HTMLButtonElement;
function sorry(): void {
  // Once the game has started, the button is its own.
  if (document.getElementById('card')!.dataset.ready) return;
  document.getElementById('opening')!.hidden = true;
  document.body.classList.remove('opening');
  document.getElementById('info')!.textContent = "The game couldn't load. Check your connection and try again.";
  button.textContent = 'Try again';
  button.disabled = false;
  button.onclick = () => location.reload();
}
addEventListener('error', sorry);
addEventListener('unhandledrejection', sorry);
