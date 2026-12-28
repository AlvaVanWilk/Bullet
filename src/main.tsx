import { render } from 'preact';
import '@fontsource/patrick-hand/latin-400.css';
import '@fontsource/patrick-hand/latin-ext-400.css';
import '@fontsource/kalam/latin-400.css';
import '@fontsource/kalam/latin-ext-400.css';
import '@fontsource/gaegu/latin-400.css';
import '@fontsource/handlee/latin-400.css';
import '@fontsource/neucha/latin-400.css';
import '@fontsource/schoolbell/latin-400.css';
import '@fontsource/indie-flower/latin-400.css';
import '@fontsource/shadows-into-light-two/latin-400.css';
import '@fontsource/annie-use-your-telescope/latin-400.css';
import '@fontsource/sue-ellen-francisco/latin-400.css';
import '@fontsource/covered-by-your-grace/latin-400.css';
import '@fontsource/delicious-handrawn/latin-400.css';
import './styles/base.css';
import './styles/paper.css';
import './styles/sidebar.css';
import './styles/week.css';
import './styles/notes.css';
import './styles/deco.css';
import './styles/household.css';
import './styles/ideas.css';
import './styles/specials.css';
import './styles/screens.css';
import { seedDemo } from './demo';
import { googleStatus } from './google/calendar';
import { syncDeadlines } from './google/deadlines';
import { connect, onServerState, onSynced, serverState } from './server';
import { STAGE } from './stage';
import { store } from './store/store';
import { App } from './ui/App';
import { applyKnownCover } from './ui/cover';
import './ui/fromApp';
import { currentDay } from './ui/state';

applyKnownCover();

// The window itself never scrolls (only the pages inside it do). iPadOS sometimes
// pushes it up to show a line being written and leaves it there once the keyboard
// is gone: put it back.
function settleWindow() {
  if (scrollX || scrollY) scrollTo(0, 0);
}
addEventListener('focusout', () => setTimeout(settleWindow, 60));
window.visualViewport?.addEventListener('resize', () => {
  const el = document.activeElement;
  if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) settleWindow();
});

async function start() {
  await store.load();
  // only while developing (vite dev): a handle for checking things by hand in the browser
  if (import.meta.env.DEV) Object.assign(window, { __bullet: { store, device: (await import('./ui/state')).device } });
  render(<App />, document.getElementById('app')!);

  onServerState(() => {
    if (serverState().mode === 'local') seedDemo(currentDay());
  });
  // After each sync, bring the calendar "Bullet" in line with the deadlines.
  onSynced(() => {
    // once, with everything from the server there: follow-ups written before
    // they belonged to the appointment of their mother
    store.adoptFollowUps();
    if (googleStatus() !== 'reconnect') void syncDeadlines();
  });

  await connect();

  const mode = serverState().mode;
  if (mode !== 'local' && STAGE !== 'dev' && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js')
      .then(() => navigator.serviceWorker.ready)
      .then((helper) => helper.active?.postMessage('started'))
      .catch(() => { /* works without */ });
  }
}

void start();
