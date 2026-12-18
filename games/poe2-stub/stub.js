// The popup and the card stay empty; only the settings window shows something.
const tauri = window.__TAURI_INTERNALS__;
if (tauri.metadata.currentWindow.label === 'main') document.documentElement.classList.add('settings');
document.querySelector('button').onclick = () => tauri.invoke('select_settings_game', { game: 'poe1' });
