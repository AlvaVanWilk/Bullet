// What the native app (iPhone, iPad) asks of the page: see src/native.ts.

import { inApp, offerToApp } from '../native';
import { store } from '../store/store';
import { currentDay, ui } from './state';

/** A reminder or a widget was tapped: today is shown, with the note of the task beside its line. */
function open(taskId: string | null) {
  ui.set({ view: { kind: 'week' }, weekOffset: 0, postIt: null, settingsOpen: false });
  if (!taskId || !store.task(taskId)) return;
  requestAnimationFrame(() => {
    const line = document.querySelector<HTMLElement>(`.day.today [data-item="${CSS.escape(taskId)}"] .dtask-text`);
    line?.scrollIntoView({ block: 'center' });
    const rect = line?.getBoundingClientRect() ?? new DOMRect(innerWidth / 2 - 100, innerHeight / 3, 200, 28);
    ui.set({ postIt: { kind: 'task', id: taskId, day: currentDay(), rect } });
  });
}

offerToApp({ open });
if (inApp) document.documentElement.classList.add('in-app');
