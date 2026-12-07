// Tabs on the right edge of the page, like flags stuck into a notebook: the
// planner (a checkbox), the household (a house), what waits (an hourglass)
// and the archive (a box). The archive always stays the lowest.

import { ArchiveIcon, BoxIcon, HourglassIcon } from './ink';
import { ui, useNow, useStore, useUi } from './state';
import { waitingTooLong } from '../lib/logic';
import { HouseIcon } from './Household';
import { DumbbellIcon } from './Training';

export function PageTabs() {
  const state = useUi();
  const view = state.view.kind;
  // something has waited too long on someone: the tab says so (a little dot, it lifts once)
  const snap = useStore();
  const now = useNow();
  const chase = waitingTooLong(snap, Math.max(now, Date.now())).length;
  return (
    <nav class="page-tabs" aria-label="Seiten">
      <button
        type="button"
        class={`page-tab tab-planner ${view === 'week' ? 'on' : ''}`}
        aria-current={view === 'week' ? 'page' : undefined}
        aria-label="Planer"
        title="Planer"
        // on the planner already: back to this week
        onClick={() => ui.set(view === 'week' ? { weekOffset: 0 } : { view: { kind: 'week' } })}
      >
        <BoxIcon />
      </button>
      <button
        type="button"
        class={`page-tab tab-household ${view === 'household' ? 'on' : ''}`}
        aria-current={view === 'household' ? 'page' : undefined}
        aria-label="Haushalt: was wie oft zu tun ist"
        title="Haushalt"
        onClick={() => ui.set({ view: { kind: 'household' } })}
      >
        <HouseIcon />
      </button>
      <button
        type="button"
        class={`page-tab tab-waiting ${view === 'waiting' ? 'on' : ''} ${chase ? 'calls' : ''}`}
        aria-current={view === 'waiting' ? 'page' : undefined}
        aria-label={chase ? `Wartet: ${chase === 1 ? 'eins wartet' : `${chase} warten`} schon lange` : 'Wartet: was gerade bei anderen liegt'}
        title="Wartet"
        onClick={() => ui.set({ view: { kind: 'waiting' } })}
      >
        <HourglassIcon />
      </button>
      <button
        type="button"
        class={`page-tab tab-training ${(view === 'training' || view === 'exercise') ? 'on' : ''}`}
        aria-current={(view === 'training' || view === 'exercise') ? 'page' : undefined}
        aria-label="Training: Geräte, Gewichte, Wiederholungen"
        title="Training"
        onClick={() => ui.set({ view: { kind: 'training' } })}
      >
        <DumbbellIcon />
      </button>
      <button
        type="button"
        class={`page-tab tab-archive ${view === 'archive' ? 'on' : ''}`}
        aria-current={view === 'archive' ? 'page' : undefined}
        aria-label="Archiv: alle erledigten Aufgaben, mit Suche"
        title="Archiv"
        onClick={() => ui.set({ view: { kind: 'archive' } })}
      >
        <ArchiveIcon />
      </button>
    </nav>
  );
}
