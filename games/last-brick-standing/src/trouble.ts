// If the game can't start, it says so and offers to try again. Imported first, so that it also hears about the rest.
const load = document.getElementById('load')!;
function sorry(): void {
  // Once the game has started, this line is gone from the page
  if (!load.isConnected || load.querySelector('button')) return;
  const again = document.createElement('button');
  again.textContent = 'Try again';
  again.onclick = () => location.reload();
  load.replaceChildren("The game couldn't load. Check your connection.", again);
}
addEventListener('error', sorry);
addEventListener('unhandledrejection', sorry);
